/* Servidor da app Contas. Só usa o que vem com o Node: não há nada para instalar.
   Dados em /data: contas.db (SQLite), files/ (faturas) e backups/ (uma cópia por dia, 30 dias). */
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const Core = require('./public/core.js'), { lerBluecoins } = require('./bluecoins.js');

const DATA = process.env.DATA_DIR || '/data', PORT = +(process.env.PORT || 8080), PUB = path.join(__dirname, 'public');
const FILES = path.join(DATA, 'files'), BACK = path.join(DATA, 'backups');
const VERSAO = process.env.VERSAO || 'local';
/* O contentor arranca como root só para acertar o dono da pasta de dados. Depois passa a 99:100 (nobody:users no Unraid). */
try {
  if (process.getuid?.() === 0) {
    const U = +(process.env.PUID || 99), G = +(process.env.PGID || 100);
    if (!fs.existsSync(DATA)) throw new Error('a pasta não existe');
    if (fs.statSync(DATA).uid !== U) { fs.chownSync(DATA, U, G); for (const f of fs.readdirSync(DATA, { recursive: true })) fs.lchownSync(path.join(DATA, f), U, G); }
    process.setgroups([]); process.setgid(G); process.setuid(U);
  }
  for (const d of [DATA, FILES, BACK]) fs.mkdirSync(d, { recursive: true });
  fs.accessSync(DATA, fs.constants.W_OK);
} catch (e) { console.error(`Não consigo usar a pasta de dados ${DATA}: ${e.message}. No Unraid, liga ${DATA} a /mnt/user/appdata/contas/data.`); process.exit(1); }
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ || 'Europe/Lisbon' }).format(new Date());

const sql = new DatabaseSync(path.join(DATA, 'contas.db'));
sql.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS linhas(t TEXT NOT NULL, id INTEGER NOT NULL, j TEXT NOT NULL, PRIMARY KEY(t,id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(h TEXT PRIMARY KEY, user INTEGER NOT NULL, exp INTEGER NOT NULL);`);
const q = { ins: sql.prepare('INSERT INTO linhas(t,id,j) VALUES(?,?,?) ON CONFLICT(t,id) DO UPDATE SET j=excluded.j'), del: sql.prepare('DELETE FROM linhas WHERE t=? AND id=?'),
  users: sql.prepare('SELECT id,name FROM users ORDER BY id'), user: sql.prepare('SELECT * FROM users WHERE name=?'), uid: sql.prepare('SELECT * FROM users WHERE id=?'),
  ses: sql.prepare('SELECT s.h,s.exp,u.id,u.name FROM sessions s JOIN users u ON u.id=s.user WHERE s.h=?') };

const gravar = mud => {
  sql.exec('BEGIN IMMEDIATE');
  try { for (const { t, id, row } of mud) row ? q.ins.run(t, id, JSON.stringify(row)) : q.del.run(t, id); sql.exec('COMMIT'); }
  catch (e) { sql.exec('ROLLBACK'); throw e; }
};
const dados = {};
for (const r of sql.prepare('SELECT t,j FROM linhas ORDER BY t,id').all()) (dados[r.t] ||= []).push(JSON.parse(r.j));
let db = new Core.Repo(dados), versao = Date.now();
/* A app começa vazia: as entidades criam-se no ecrã. */
if (process.env.DEMO === '1' && !db.all('entities').length) {
  const base = Core.demo(hoje());
  gravar(Object.entries(base).flatMap(([t, rs]) => rs.map(row => ({ t, id: row.id, row })))); db = new Core.Repo(base);
}

/* Versão nova da app: guarda uma cópia dos dados antes de fazer mais alguma coisa. Ficam as 10 últimas. */
const FV = path.join(DATA, 'versao.txt'), antes = fs.existsSync(FV) ? fs.readFileSync(FV, 'utf8').trim() : null;
if (antes !== VERSAO) {
  if (sql.prepare('SELECT 1 FROM users').get()) {
    sql.prepare('VACUUM INTO ?').run(path.join(BACK, `antes-de-atualizar-${Date.now()}.db`));
    for (const f of fs.readdirSync(BACK).filter(f => f.startsWith('antes-de-atualizar-')).sort().slice(0, -10)) fs.unlinkSync(path.join(BACK, f));
    console.log(`Versão ${antes || 'anterior'} -> ${VERSAO}. Guardei uma cópia dos dados.`);
  }
  fs.writeFileSync(FV, VERSAO);
}
/* Dados de um formato anterior: guarda uma cópia e só depois acrescenta o que falta. */
if (Core.precisaMigrar(db)) {
  sql.prepare('VACUUM INTO ?').run(path.join(BACK, 'antes-da-atualizacao-' + Date.now() + '.db'));
  db.transacao(() => Core.migrar(db), gravar); console.log('Dados atualizados para a nova versão.');
}

/* Palavras-passe e sessões */
const scrypt = (p, s) => new Promise((ok, ko) => crypto.scrypt(p, s, 32, { N: 32768, r: 8, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? ko(e) : ok(k)));
const cifrar = async p => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s)).toString('hex'); };
const confere = async (p, h) => { const [s, k] = h.split(':'); return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex')), Buffer.from(k, 'hex')); };
const FALSO = '00'.repeat(16) + ':' + '00'.repeat(32), sha = s => crypto.createHash('sha256').update(s).digest('hex'), DIAS = 60;
const codigo = q.users.all().length ? null : crypto.randomBytes(4).toString('hex').toUpperCase();
if (codigo) console.log('\n  Primeira utilização. Código de instalação: ' + codigo + '\n');
const falhas = new Map();
const bloqueado = ip => { const f = falhas.get(ip); if (f && Date.now() - f.t > 9e5) falhas.delete(ip); return (falhas.get(ip)?.n || 0) >= 8; };
const falhou = ip => { const f = falhas.get(ip) || { n: 0 }; falhas.set(ip, { n: f.n + 1, t: Date.now() }); if (falhas.size > 5000) falhas.delete(falhas.keys().next().value); };
const senha = p => typeof p === 'string' && p.length >= 10 && p.length <= 200 ? p : erro(400, 'A palavra-passe precisa de pelo menos 10 caracteres.');
const nome = n => String(n ?? '').trim().slice(0, 40) || erro(400, 'Falta o nome.');
class Http extends Error { constructor(c, m) { super(m); this.c = c; } }
const erro = (c, m) => { throw new Http(c, m); };

const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const TIPO = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
const estaticos = new Map(fs.readdirSync(PUB).filter(f => TIPO[path.extname(f)]).map(f => { const b = fs.readFileSync(path.join(PUB, f)); return ['/' + f, { b, t: TIPO[path.extname(f)], e: '"' + sha(b).slice(0, 20) + '"' }]; }));
estaticos.set('/', estaticos.get('/index.html'));

const corpo = (req, max) => new Promise((ok, ko) => {
  let n = 0; const p = [];
  req.on('data', c => { n += c.length; if (n > max) { ko(new Http(413, 'Ficheiro demasiado grande.')); req.pause(); } else p.push(c); });
  req.on('end', () => ok(Buffer.concat(p))); req.on('error', ko);
});
const json = async (req, max = 1e6) => { try { return JSON.parse((await corpo(req, max)).toString('utf8')) || {}; } catch (e) { if (e instanceof Http) throw e; erro(400, 'Pedido inválido.'); } };
const EXT = b => b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'jpg' : b.subarray(0, 4).equals(Buffer.from([137, 80, 78, 71])) ? 'png' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : b.toString('latin1', 0, 5) === '%PDF-' ? 'pdf' : null;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };

async function tratar(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, https = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  const H = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': CSP };
  const envia = (c, o, h = {}) => { res.writeHead(c, { ...H, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET' && estaticos.has(p)) {
    const f = estaticos.get(p); if (req.headers['if-none-match'] === f.e) { res.writeHead(304, H); return res.end(); }
    res.writeHead(200, { ...H, 'Content-Type': f.t, ETag: f.e, 'Cache-Control': 'no-cache' }); return res.end(f.b);
  }
  if (p === '/saude') return envia(200, { ok: true });
  if (!p.startsWith('/api/')) erro(404, 'Não existe.');
  /* Outro site não consegue enviar este cabeçalho sem autorização do browser: impede pedidos forjados. */
  if (req.method !== 'GET' && req.headers['x-contas'] !== '1') erro(403, 'Pedido recusado.');
  const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
  const cookie = (v, s) => ({ 'Set-Cookie': `contas=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${s}${https ? '; Secure' : ''}` });
  const entrar = u => { const t = crypto.randomBytes(32).toString('base64url'); sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), u, Date.now() + DIAS * 864e5); return cookie(t, DIAS * 86400); };
  const semUsers = !q.users.all().length, rota = req.method + ' ' + p;

  if (rota === 'POST /api/instalar') {
    if (!semUsers) erro(403, 'A app já está instalada.'); if (bloqueado(ip)) erro(429, 'Demasiadas tentativas. Espera 15 minutos.');
    const a = await json(req); if (String(a.codigo || '').trim().toUpperCase() !== codigo) { falhou(ip); erro(403, 'Código errado. Está no registo (Logs) do contentor.'); }
    const h = await cifrar(senha(a.senha)); if (q.users.all().length) erro(403, 'A app já está instalada.');
    return envia(200, { ok: true }, entrar(Number(sql.prepare('INSERT INTO users(name,hash) VALUES(?,?)').run(nome(a.nome), h).lastInsertRowid)));
  }
  if (rota === 'POST /api/entrar') {
    if (bloqueado(ip)) erro(429, 'Demasiadas tentativas. Espera 15 minutos.');
    const a = await json(req), u = q.user.get(String(a.nome ?? '').trim()); falhou(ip); /* conta antes de verificar, para pedidos em paralelo */
    if (!await confere(String(a.senha ?? '').slice(0, 200), u?.hash || FALSO) || !u) erro(401, 'Nome ou palavra-passe errados.');
    falhas.delete(ip); sql.prepare('DELETE FROM sessions WHERE exp<?').run(Date.now()); return envia(200, { ok: true }, entrar(u.id));
  }
  const tok = (req.headers.cookie || '').match(/(?:^|;\s*)contas=([\w-]+)/)?.[1], eu = tok && q.ses.get(sha(tok));
  if (!eu || eu.exp < Date.now()) return envia(401, { erro: 'Entra primeiro.', instalar: semUsers });
  switch (rota) {
    case 'GET /api/dados': return envia(200, { dados: db.dump(), versao, app: VERSAO, eu: eu.name, users: q.users.all(), copia: fs.readdirSync(BACK).filter(f => /^\d{4}-/.test(f) && f.endsWith('.db')).sort().pop()?.slice(0, 10) || null });
    case 'GET /api/versao': return envia(200, { versao });
    case 'POST /api/bluecoins': return envia(200, lerBluecoins(await corpo(req, 60e6), DATA));
    case 'POST /api/op': { const a = await json(req, 60e6);
      if (a.op === 'bluecoins') sql.prepare('VACUUM INTO ?').run(path.join(BACK, `antes-do-bluecoins-${Date.now()}.db`));
      if (a.op === 'apagarTudo' && a.args?.confirma === 'APAGAR') sql.prepare('VACUUM INTO ?').run(path.join(BACK, `antes-de-apagar-tudo-${Date.now()}.db`));
      const r = Core.executar(db, a.op, a.args, gravar); versao++; return envia(200, { ...r, versao }); }
    case 'POST /api/sair': sql.prepare('DELETE FROM sessions WHERE h=?').run(eu.h); return envia(200, { ok: true }, cookie('', 0));
    case 'POST /api/ficheiro': {
      const b = await corpo(req, 15e6), x = EXT(b) || erro(400, 'Só aceita fotografias (JPG, PNG, WebP) e PDF.'), n = crypto.randomBytes(12).toString('hex') + '.' + x;
      fs.writeFileSync(path.join(FILES, n), b); return envia(200, { file: n });
    }
    case 'POST /api/users': { const a = await json(req), n = nome(a.nome), h = await cifrar(senha(a.senha)); if (q.user.get(n)) erro(400, 'Já existe esse utilizador.');
      sql.prepare('INSERT INTO users(name,hash) VALUES(?,?)').run(n, h); return envia(200, { users: q.users.all() }); }
    case 'POST /api/users/apagar': { const a = await json(req); if (a.id === eu.id) erro(400, 'Não podes apagar o teu próprio acesso.');
      sql.prepare('DELETE FROM sessions WHERE user=?').run(+a.id); sql.prepare('DELETE FROM users WHERE id=?').run(+a.id); return envia(200, { users: q.users.all() }); }
    case 'POST /api/senha': { if (bloqueado(ip)) erro(429, 'Demasiadas tentativas. Espera 15 minutos.');
      const a = await json(req); if (!await confere(String(a.atual ?? '').slice(0, 200), q.uid.get(eu.id).hash)) { falhou(ip); erro(400, 'A palavra-passe atual está errada.'); }
      sql.prepare('UPDATE users SET hash=? WHERE id=?').run(await cifrar(senha(a.nova)), eu.id); sql.prepare('DELETE FROM sessions WHERE user=? AND h<>?').run(eu.id, eu.h); return envia(200, { ok: true }); }
  }
  const f = p.match(/^\/api\/ficheiro\/([0-9a-f]{24})\.(jpg|png|webp|pdf)$/);
  if (f && req.method === 'GET') {
    const c = path.join(FILES, f[1] + '.' + f[2]); if (!fs.existsSync(c)) erro(404, 'Ficheiro não encontrado.');
    res.writeHead(200, { ...H, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Content-Type': MIME[f[2]], 'Cache-Control': 'private, max-age=86400' }); return fs.createReadStream(c).pipe(res);
  }
  erro(404, 'Não existe.');
}

const srv = http.createServer((req, res) => tratar(req, res).catch(e => {
  const c = e.c || (e instanceof Core.Erro ? 400 : 500); if (c === 500) console.error(e);
  if (res.headersSent) return res.destroy();
  res.writeHead(c, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(c === 413 ? { Connection: 'close' } : {}) }); res.end(JSON.stringify({ erro: c === 500 ? 'Erro no servidor. Vê o registo do contentor.' : e.message }));
}));

function copia() {
  try {
    const f = path.join(BACK, hoje() + '.db'); if (fs.existsSync(f)) return;
    sql.prepare('VACUUM INTO ?').run(f + '.tmp'); fs.renameSync(f + '.tmp', f);
    for (const v of fs.readdirSync(BACK).filter(x => /^\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -30)) fs.unlinkSync(path.join(BACK, v));
  } catch (e) { console.error('Falhou a cópia de segurança:', e.message); try { fs.unlinkSync(path.join(BACK, hoje() + '.db.tmp')); } catch {} }
}
copia(); setInterval(copia, 36e5).unref();
srv.listen(PORT, () => console.log(`Contas ${VERSAO} a funcionar na porta ${PORT}`));
const fim = () => { srv.close(); srv.closeAllConnections?.(); try { sql.close(); } catch {} process.exit(0); };
process.on('SIGTERM', fim); process.on('SIGINT', fim);
