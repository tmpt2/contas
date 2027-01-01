const test = require('node:test'), ok = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const K = require('../app/public/config.js'), C = require('../app/public/core.js'), PUB = path.join(__dirname, '../app/public'), le = f => fs.readFileSync(path.join(PUB, f), 'utf8');

test('as definições batem certo umas com as outras', () => {
  ok.deepEqual(Object.keys(K.CLASSES), [...'12345678']);
  for (const [t, x] of Object.entries(K.TIPOS_CONTA)) { ok.ok(K.CLASSES[x.classe], t); ok.ok(x.nome && (t === 'divida' || x.painel || K.CLASSES[x.classe].lanca), t); }
  for (const [t, m] of Object.entries(K.MOVIMENTOS)) if (m.classe) { ok.ok(m.conta, t); ok.equal(K.TIPOS_CONTA[m.tipo].classe, m.classe, t); }
  for (const t of [...K.TIPOS_CSV, ...K.TIPOS_BLUECOINS].map(x => x[1])) ok.ok(K.TIPOS_CONTA[t] || K.MOVIMENTOS[t]?.classe, t);
  for (const [n, p] of Object.entries(K.PLANOS)) {
    const P = p.contas.split('|').map(l => l.split(' ')[0]), tem = (c, q) => ok.ok(P.includes(String(c)), `${n}: ${q} ${c}`), folha = (c, q) => { tem(c, q); ok.ok(!P.some(x => x !== String(c) && x.startsWith(c)), `${n}: ${q} ${c} tem subcontas`); };
    ok.equal(new Set(P).size, P.length); ok.deepEqual(P, [...P].sort()); for (const c of P) ok.ok(c.length > 1 && K.CLASSES[c[0]], c);
    for (const [k, c] of Object.entries(p.auto)) folha(c, k); for (const [t, c] of Object.entries(p.porClassificar)) { folha(c, t); ok.equal(String(c)[0], K.MOVIMENTOS[t].classe); }
    for (const c of p.essenciais) tem(c, 'essencial'); if (p.bensCsv) tem(p.bensCsv, 'bens do CSV'); const extra = p.pedido.split('|').map(l => l.split(' ')[0]);
    for (const [t, c] of Object.entries(p.bancos)) { ok.ok(P.includes(String(c)) || extra.includes(String(c)), `${n}: ${t}`); ok.equal(String(c)[0], K.TIPOS_CONTA[t === 'notas' ? 'dinheiro' : t].classe); }
  }
  ok.deepEqual(Object.keys(K.PLANOS.snc.auto).filter(k => !k.startsWith('bens:')).sort(), Object.keys(K.PLANOS.pessoal.auto).filter(k => !k.startsWith('bens:')).sort());
  ok.throws(() => { 'use strict'; K.CLASSES[1].nome = 'x'; }); ok.equal(K.CLASSES.constructor, undefined);
});
/* Foi assim que um ecrã ficou com uma lista antiga: tinha a sua própria cópia. */
test('os ecrãs e o motor não têm cópias das definições', () => {
  const nomes = [...Object.values(K.CLASSES), ...Object.values(K.TIPOS_CONTA)].map(x => x.nome).filter(n => n.includes(' ')).concat(Object.values(K.NATUREZAS).filter(n => n.includes(' ')), Object.values(K.MOVIMENTOS).flatMap(m => m.conta || []), Object.values(K.PLANOS).map(p => p.nome).filter(n => n.includes(' ')));
  for (const f of ['app.js', 'core.js']) { const s = le(f); for (const n of nomes) ok.ok(!s.includes(n), `${f} repete “${n}”`); ok.ok(!/\b23\.75\b/.test(s), f); ok.ok(!/(classe|code|code\[0\]|cl|k) === '[1-8]'/.test(s), f + ' compara com o número de uma classe'); }
  const a = le('app.js'); ok.equal(a.split('name="classe"').length, 2, 'há mais do que um seletor de categoria'); ok.equal(a.split('Object.entries(TIPOS_CONTA)').length, 2, 'há mais do que uma lista de tipos de conta');
  const i = le('index.html'); ok.ok(i.indexOf('config.js') > 0 && i.indexOf('config.js') < i.indexOf('core.js')); ok.ok(C.Config === K);
});
