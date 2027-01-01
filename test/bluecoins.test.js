/* Backup fictício, com o mesmo esquema do Bluecoins. Nunca pôr aqui um backup verdadeiro. */
const test = require('node:test'), ok = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const C = require('../app/public/core.js'), { lerBluecoins } = require('../app/bluecoins.js'), HOJE = '2026-12-30';
function backup(mais = []) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fy-')), 'x.fydb'), b = new DatabaseSync(f);
  b.exec(`CREATE TABLE ACCOUNTTYPETABLE(accountTypeTableID INTEGER, accountTypeName TEXT); INSERT INTO ACCOUNTTYPETABLE VALUES(3,'Banco'),(4,'Dinheiro'),(5,'Investimentos'),(6,'A Receber'),(7,'Propriedade');
  CREATE TABLE ACCOUNTSTABLE(accountsTableID INTEGER, accountName TEXT, accountTypeID INTEGER, accountHidden INTEGER); INSERT INTO ACCOUNTSTABLE VALUES(1637000000001,'Banco Azul',3,0),(1637000000002,'Caixa',4,0),(1637000000003,'Poupança',5,0),(1637000000004,'Casa nova',7,0),(1637000000005,'Primo',6,0),(1637000000006,'Empresa',6,0),(1637000000007,'Banco velho',3,1),(9,'Sem movimentos',3,0);
  CREATE TABLE PARENTCATEGORYTABLE(parentCategoryTableID INTEGER, parentCategoryName TEXT); INSERT INTO PARENTCATEGORYTABLE VALUES(1,'Carro'),(2,'(Sem categoria)'),(3,'Trabalho'),(4,'Transportes');
  CREATE TABLE CHILDCATEGORYTABLE(categoryTableID INTEGER, childCategoryName TEXT, parentCategoryID INTEGER); INSERT INTO CHILDCATEGORYTABLE VALUES(6,'Combustível',1),(5,'(Sem categoria)',2),(18,'Salário',3),(63,'Transportes',4);
  CREATE TABLE ITEMTABLE(itemTableID INTEGER, itemName TEXT); INSERT INTO ITEMTABLE VALUES(1,'Coisa');
  CREATE TABLE TRANSACTIONSTABLE(transactionsTableID INTEGER, itemID INTEGER, amount INTEGER, date TEXT, transactionTypeID INTEGER, categoryID INTEGER, accountID INTEGER, notes TEXT, uidPairID INTEGER, deletedTransaction INTEGER);`);
  const i = b.prepare('INSERT INTO TRANSACTIONSTABLE VALUES(?,1,?,?,?,?,?,?,?,?)'), A = n => 1637000000000 + n; let id = 100;
  const t = (d, tipo, v, conta, cat = 5, apagado = 6) => i.run(++id, Math.round(v * 1e6), d + ' 10:00:00', tipo, cat, A(conta), 'nota', null, apagado), tr = (d, v, de, pa) => { const a = ++id, c = ++id; i.run(a, -Math.round(v * 1e6), d, 5, 3, A(de), '', c, 6); i.run(c, Math.round(v * 1e6), d, 5, 3, A(pa), '', a, 6); };
  t('2024-01-01', 2, 1000, 1); t('2024-01-05', 4, 2000, 1, 18); t('2026-12-01', 3, -50.255, 1, 6); t('2026-12-02', 3, 5, 1, 6); t('2026-12-03', 3, -7, 2, 63); t('2026-12-04', 3, -999, 1, 6, 5); t('2999-01-01', 3, -1, 1, 6);
  tr('2024-02-01', 100, 1, 2); tr('2024-02-02', 300, 1, 3); tr('2024-02-03', 400, 1, 4); tr('2024-02-04', 60, 1, 5); tr('2024-02-05', 700, 1, 6); tr('2024-02-06', 20, 1, 7); tr('2024-02-07', 20, 7, 1);
  i.run(++id, 3e6, '2024-02-08', 5, 3, A(2), '', 777, 6); for (const [fn, ...a] of mais) ({ t, tr })[fn](...a);
  b.close(); return fs.readFileSync(f);
}
const novo = () => new C.Repo(C.exemplo(HOJE)), args = (db, j) => ({ entity: 2, contas: C.proporBlue(db, 2, j.contas, HOJE), cats: j.cats, movs: j.movs });
const equilibrado = db => { const s = {}; for (const x of C.lancamentos(db)) { const k = x.src + '/' + x.e; s[k] = (s[k] || 0) + x.v; } for (const k in s) ok.equal(s[k], 0, k); };

test('lê o backup: apagados, futuros, meias transferências e categorias', () => {
  const j = lerBluecoins(backup()); ok.equal(j.contas.length, 7); ok.equal(j.futuros, 1); ok.equal(j.movs.filter(m => m.t === 'T').length, 7); ok.equal(j.movs.filter(m => m.t === 'D').length, 2);
  ok.equal(j.contas[0].saldo, 100000 + 200000 - 5026 + 500 - 10000 - 30000 - 40000 - 6000 - 70000); ok.deepEqual([...new Set(j.cats.map(c => c.nome))].sort(), ['Carro: Combustível', 'Trabalho: Salário', 'Transportes']);
  ok.throws(() => lerBluecoins(Buffer.from('olá')), /não é um backup/); ok.equal(fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('bluecoins-')).length, 0);
});
test('importa com saldos iguais, tipos de conta e dívida entre entidades', () => {
  const db = novo(), j = lerBluecoins(backup()), a = args(db, j); ok.deepEqual(a.contas.map(c => c.dest), ['dinheiro', 'dinheiro', 'investimento', 'bens', 'pessoa', 'divida:1', 'dinheiro']); ok.deepEqual(a.contas.map(c => c.off), [false, false, false, false, false, false, true]);
  const r = C.executar(db, 'bluecoins', a).r; ok.equal(r.n, j.movs.length); equilibrado(db); const B = C.balanco(db, HOJE), s = n => j.contas.find(c => c.nome === n).saldo;
  for (const c of db.all('accounts')) if (c.blue && c.tipo !== 'divida') ok.equal(B[2].contas[c.id] || 0, j.contas.find(x => x.blue === c.blue).saldo, c.name);
  ok.equal(B[2].din, s('Banco Azul') + s('Caixa')); ok.equal(B[2].inv, 30000); ok.equal(B[2].bens, 40000); ok.equal(B[2].pessoas, 6000); ok.deepEqual(C.dividas(db, B), [{ de: 1, a: 2, valor: 70000 }]);
  ok.equal(B[2].total, j.contas.reduce((t, c) => t + c.saldo, 0)); ok.equal(B[1].total, -70000);
  const b = C.balancete(db, 2, '2024-01-01', '2024-12-31'); ok.equal(b.total.saldo, 0); ok.deepEqual(b.fora, []); ok.deepEqual(C.balancete(db, 1, '2024-01-01', '2024-12-31').fora, []);
  const conta = n => db.get('plano', db.all('moves').find(m => m.cat === n).conta).name; ok.equal(conta('Carro: Combustível'), 'Combustível'); ok.equal(conta('Trabalho: Salário'), 'Salário'); ok.equal(conta('Transportes'), 'Transportes'); const de = n => C.maeDe(db, 2, db.all('plano').find(c => c.entity === 2 && c.name === n).code).name; ok.equal(de('Combustível'), 'Carro'); ok.equal(de('Salário'), 'Trabalho'); ok.equal(de('Transportes'), 'Gastos'); ok.equal(db.all('categories').length, 0);
  const D = C.resultado(db, '2026-12-01', '2026-12-31', 2); ok.equal(D.exp, 5726); ok.equal(D.inc, 500);
});
test('numa app vazia, as contas ficam com o desenho do Bluecoins, mesmo com muitas categorias', () => { for (const plano of ['so', 'nada']) {
  const db = new C.Repo({}), ex = (o, a) => C.executar(db, o, a).r, e = ex('base', { t: 'entities', row: { name: 'Casa', tipo: 'pessoal', plano } }).id, cats = [], movs = []; let id = 0;
  for (let i = 1; i <= 60; i++) for (const filha of ['', 'Um', 'Dois', 'Três'].slice(0, i % 2 ? 1 : 4)) { const mae = 'Grupo ' + i; cats.push({ id: ++id, type: i % 5 ? 'D' : 'R', nome: filha ? mae + ': ' + filha : mae, mae, filha, ultimo: HOJE }); movs.push({ id, t: i % 5 ? 'D' : 'R', d: '2026-05-01', v: 100 + id, conta: 1, desc: 'x', cat: id }); }
  const a = { entity: e, contas: [{ blue: 1, nome: 'Banco', tipo: 'Banco', dest: 'dinheiro', ini: 0, primeiro: '2026-01-01' }], cats, movs }; ok.equal(ex('bluecoins', a).n, movs.length); equilibrado(db); ok.equal(ex('bluecoins', a).n, 0);
  const F = new Set(C.folhasDe(C.planoDe(db, e)).map(c => c.id)); for (const m of db.all('moves')) { const k = cats[+m.imp.slice(5) - 1], c = db.get('plano', m.conta), mae = C.maeDe(db, e, c.code); ok.ok(F.has(c.id)); ok.equal(c.name, k.filha || k.mae); ok.equal(mae.name, +k.mae.slice(6) % 2 ? (k.type === 'D' ? 'Gastos' : 'Rendimentos') : k.mae); }
  ex('desfazerBluecoins'); ok.ok(!db.all('plano').some(c => /Grupo|Um/.test(c.name))); equilibrado(db);
} });
test('uma categoria de cima que ganha uma filha noutro backup mantém os movimentos', () => {
  const db = new C.Repo({}), ex = (o, a) => C.executar(db, o, a).r, e = ex('base', { t: 'entities', row: { name: 'Casa', tipo: 'pessoal' } }).id, c = { entity: e, contas: [{ blue: 1, nome: 'Banco', tipo: 'Banco', dest: 'dinheiro', ini: 0, primeiro: '2026-01-01' }] }, k1 = { id: 1, type: 'D', nome: 'Cão', mae: 'Cão' }, m = (id, cat) => ({ id, t: 'D', d: '2026-05-01', v: 100, conta: 1, desc: 'x', cat });
  ex('bluecoins', { ...c, cats: [k1], movs: [m(1, 1)] }); ex('bluecoins', { ...c, cats: [k1, { id: 2, type: 'D', nome: 'Cão: Ração', mae: 'Cão', filha: 'Ração' }], movs: [m(1, 1), m(2, 2), m(3, 1)] });
  const n = i => db.get('plano', db.all('moves').find(x => x.imp === 'blue:' + i).conta).name; ok.equal(n(1), 'Cão (geral)'); ok.equal(n(2), 'Ração'); ok.equal(n(3), 'Cão (geral)'); equilibrado(db);
});
test('repetir só traz o que é novo e respeita o que já se escolheu', () => {
  const db = novo(); C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))); const n = db.all('moves').length, c = db.all('accounts').find(x => x.name === 'Primo'); C.executar(db, 'base', { t: 'accounts', row: { ...c, name: 'O primo', tipo: 'investimento' } });
  const j = lerBluecoins(backup([['t', '2026-12-20', 3, -11, 1, 6]])), a = args(db, j); ok.ok(a.contas.every(x => x.existe)); const r = C.executar(db, 'bluecoins', a).r; ok.deepEqual(r, { n: 1, existiam: n }); ok.equal(db.get('accounts', c.id).name, 'O primo'); ok.equal(db.get('accounts', c.id).tipo, 'investimento'); equilibrado(db);
});
test('uma despesa importada que passou a bem não volta a entrar, e o bem sai ao desfazer', () => {
  const db = new C.Repo(C.exemplo(HOJE)), imp = () => C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))).r; imp();
  const m = db.all('moves').find(m => m.type === 'D' && String(m.imp).startsWith('blue:')); C.executar(db, 'tornarBem', { id: m.id, conta: db.all('plano').find(c => c.entity === 2 && c.code === '43').id, life: 3 }); equilibrado(db);
  C.executar(db, 'vender', { id: db.all('assets')[0].id, date: HOJE, amount: 0 }); ok.equal(imp().n, 0);
  C.executar(db, 'desfazerBluecoins'); ok.equal(db.all('assets').length, 0); ok.equal(db.all('moves').length, 0); equilibrado(db);
});
test('compra e venda importadas pela conta de bens: ligam ao bem, não se repetem e saem ao desfazer', () => {
  const db = novo(), a = args(db, lerBluecoins(backup([['tr', '2024-05-01', 150, 4, 1]]))), imp = () => C.executar(db, 'bluecoins', a).r; imp();
  const cb = db.all('accounts').find(c => c.tipo === 'bens').id, M = db.all('moves'), c = M.find(m => m.to === cb), v = M.find(m => m.account === cb);
  C.executar(db, 'tornarBem', { id: c.id, name: 'Casa' }); C.executar(db, 'tornarVenda', { id: v.id, asset: db.all('assets')[0].id }); equilibrado(db); ok.equal(C.balanco(db, HOJE)[2].contas[cb] || 0, 0);
  ok.equal(imp().n, 0); ok.equal(C.executar(db, 'desfazerBluecoins').r.n, M.length); ok.equal(db.all('assets').length, 0); ok.equal(db.all('moves').length, 0);
});
test('desfazer repõe tudo como estava, menos o que já se usou', () => {
  const db = novo(), vista = () => JSON.stringify(['accounts', 'categories', 'moves'].map(t => db.all(t))), antes = vista(); C.executar(db, 'bluecoins', args(db, lerBluecoins(backup())));
  const r = C.executar(db, 'desfazerBluecoins').r; ok.equal(r.ficaram, 0); ok.equal(vista(), antes); equilibrado(db); ok.deepEqual(C.balancete(db, 2, '2024-01-01', '2024-12-31').linhas, []);
  C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))); const b = db.all('accounts').find(c => c.name === 'Banco Azul'); C.executar(db, 'movimento', { type: 'D', date: HOJE, entity: 2, account: b.id, conta: db.all('plano').find(c => c.entity === 2 && c.code === '688').id, desc: 'x', amount: 100 }); ok.equal(C.executar(db, 'desfazerBluecoins').r.ficaram, 1); equilibrado(db);
});
test('uma importação com um erro no fim não deixa nada a meio', () => {
  const db = novo(), a = args(db, lerBluecoins(backup())), antes = JSON.stringify(db.dump()); a.movs.push({ id: 5, t: 'T', d: '2024-01-01', v: 5, conta: a.contas[0].blue, para: 42 }); ok.throws(() => C.executar(db, 'bluecoins', a), /desconhecida/); ok.equal(JSON.stringify(db.dump()), antes);
});
test('uma dívida de outra entidade salda-se com um reembolso normal', () => {
  const db = novo(); C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))); const b = db.all('accounts').find(c => c.name === 'Banco Azul'); C.executar(db, 'movimento', { type: 'T', date: HOJE, account: 1, to: b.id, nature: 'divida', amount: 70000 });
  ok.deepEqual(C.dividas(db, C.balanco(db, HOJE)), []); equilibrado(db); ok.throws(() => C.executar(db, 'base', { t: 'accounts', row: { name: 'x', entity: 2, tipo: 'divida', alvo: 2, opening_date: HOJE } }), /si própria/);
});
test('uma categoria do Bluecoins segue para a conta que se escolheu da última vez', () => {
  const db = novo(); C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))); const m = db.all('moves').find(m => m.cat === 'Transportes'), c = C.executar(db, 'conta', { entity: 2, name: 'Comboio', mae: db.all('plano').find(c => c.entity === 2 && c.code === '65').id }).r;
  C.executar(db, 'movimento', { ...m, conta: c.id }); C.executar(db, 'bluecoins', args(db, lerBluecoins(backup([['t', '2026-12-20', 3, -11, 1, 63]])))); ok.equal(db.all('moves').filter(m => m.cat === 'Transportes' && m.conta === c.id).length, 2); equilibrado(db);
});
test('dados da versão 4 já importados: as contas fechadas separam-se e repetir não duplica', () => {
  const V4 = require('./v4-dados.json'), db = new C.Repo(structuredClone(V4.dados)); db.transacao(() => C.migrar(db)); const n = db.all('moves').length; ok.equal(C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))).r.existiam, 0); const k = db.all('moves').length; ok.ok(k > n);
  ok.equal(C.executar(db, 'bluecoins', args(db, lerBluecoins(backup()))).r.n, 0); C.executar(db, 'desfazerBluecoins'); ok.equal(db.all('moves').length, n); ok.deepEqual(JSON.parse(JSON.stringify(C.balanco(db, V4.hoje))), V4.balanco); equilibrado(db);
});
test('uma conta do Bluecoins pode ir para qualquer uma das oito classes do SNC', () => {
  const j = lerBluecoins(backup()), { CLASSES, TIPOS_CONTA } = C.Config, d = Object.keys(TIPOS_CONTA).filter(t => t !== 'divida'); ok.deepEqual([...new Set(d.map(C.classeDe))].sort(), Object.keys(CLASSES));
  for (const tipo of ['pessoal', 'snc']) for (const plano of ['nada', 'base']) for (const t of d) {
    const db = new C.Repo({}), ex = (o, a) => C.executar(db, o, a).r, e = ex('base', { t: 'entities', row: { name: 'Casa', tipo, plano } }).id, contas = C.proporBlue(db, e, j.contas, HOJE), alvo = contas.find(c => c.nome === 'Casa nova'); alvo.dest = t; const saldo = alvo.saldo;
    const antes = C.planoDe(db, e).length; ex('bluecoins', { entity: e, contas, cats: j.cats, movs: j.movs }); equilibrado(db); const a = db.all('accounts').find(c => c.name === 'Casa nova'), p = () => db.get('plano', [...C.dinheiro(db)].find(x => x[1] === a.id)[0]), B = C.balanco(db, HOJE)[e];
    ok.equal(p().code[0], C.classeDe(t), t); ok.equal(C.folhasDe(C.planoDe(db, e)).some(c => c.id === p().id), true); ok.equal(B.contas[a.id], saldo);
    /* gastos e rendimentos contam no ano; capital não conta em lado nenhum; o resto é património */
    const R = C.resultado(db, '2024-01-01', '2024-12-31', e), R0 = { inc: 200300, exp: 0 }; ok.equal(R.exp, R0.exp + (t === 'gasto' ? saldo : 0)); ok.equal(R.inc, R0.inc - (t === 'rendimento' ? saldo : 0)); const total = j.contas.reduce((s, c) => s + c.saldo, 0); ok.equal(B.total, !TIPOS_CONTA[t].painel ? total - saldo : total);
    for (const ano of ['2024', '2026']) { const b = C.balancete(db, e, ano + '-01-01', ano + '-12-31'); ok.deepEqual(b.fora.filter(f => f.key !== 'transitados'), []); ok.equal(b.total.saldo, 0); }
    if (t === 'gasto' || t === 'rendimento') { const ty = t === 'gasto' ? 'D' : 'R'; ok.ok(C.contasPara(db, e, ty).some(c => c.id === p().id)); const id = p().id; ex('movimento', { type: ty, date: HOJE, entity: e, account: db.all('accounts')[0].id, conta: id, desc: 'x', amount: 100 }); ok.equal(p().id, id); ok.equal(db.all('moves').at(-1).conta, id); equilibrado(db); ex('apagar', { t: 'moves', id: db.all('moves').at(-1).id }); }
    /* mudar a categoria no plano, com o saldo igual, e desfazer */
    const id = p().id; for (const n of d) { ex('conta', { id, entity: e, name: 'Casa nova', din: { tipo: n, opening: a.opening, opening_date: a.opening_date } }); ok.equal(p().code[0], C.classeDe(n), t + ' > ' + n); ok.equal(p().id, id); ok.equal(C.balanco(db, HOJE)[e].contas[a.id], saldo); } equilibrado(db);
    ex('desfazerBluecoins'); ok.equal(db.all('accounts').length, 0); if (plano === 'base') ok.ok(C.planoDe(db, e).length >= antes); equilibrado(db);
  }
});
