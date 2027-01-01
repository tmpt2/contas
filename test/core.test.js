const test = require('node:test'), ok = require('node:assert/strict'), C = require('../app/public/core.js');
const novo = () => { const db = new C.Repo(C.exemplo('2026-12-30')); return { db, ex: (o, a) => C.executar(db, o, a).r }; };
const ct = (db, code, e = 1) => db.all('plano').find(c => c.entity === e && c.code === String(code))?.id;
const migrado = V => { const db = new C.Repo(structuredClone(V.dados)); db.transacao(() => C.migrar(db)); return { db, ex: (o, a) => C.executar(db, o, a).r }; };
const equilibrado = db => { const s = {}; for (const x of C.lancamentos(db)) { const k = x.src + '/' + x.e; s[k] = (s[k] || 0) + x.v; } for (const k in s) ok.equal(s[k], 0, k); };

test('PC da empresa pago por mim cria dívida de 1.200 e o reembolso salda-a', () => {
  const { db, ex } = novo();
  ex('compra', { kind: 'bem', desc: 'PC', conta: ct(db, 435), amount: 120000, entity: 1, account: 2, date: '2026-10-05', life: 0, place: 2 });
  let B = C.balanco(db, '2026-12-30');
  ok.deepEqual(C.dividas(db, B), [{ de: 1, a: 2, valor: 120000 }]);
  ok.equal(B[1].bens, 120000); ok.equal(B[1].total, 0); ok.equal(B[2].total, 0); ok.equal(B[2].din, -120000);
  const b = C.bem(db, db.all('assets')[0], '2026-12-30'); ok.equal(b.pagou, 2); ok.equal(b.dono, 1); ok.equal(b.local, 2);
  ex('movimento', { type: 'T', date: '2026-11-01', account: 1, to: 2, nature: 'divida', amount: 120000 });
  B = C.balanco(db, '2026-12-30'); ok.deepEqual(C.dividas(db, B), []); ok.equal(B[1].din, -120000); ok.equal(B[2].din, 0); equilibrado(db);
});
test('recibo: 1000 - 110 - 100 = 790, visto dos dois lados e no Estado', () => {
  const { db, ex } = novo();
  const s = ex('salario', { person: 1, entity: 1, month: '2026-11', gross: 100000, ss: 11000, irs: 10000, sse: 23750 });
  ok.equal(s.net, 79000); ok.equal(s.cost, 123750);
  let B = C.balanco(db, '2026-12-30'); ok.deepEqual(C.dividas(db, B), [{ de: 1, a: 2, valor: 79000 }]);
  ok.deepEqual(C.pendentes(db).map(p => [p.parte, p.amount]), [['liquido', 79000], ['irs', 10000], ['ss', 34750]]);
  ex('pagar', { t: 'payroll', id: s.id, parte: 'liquido', date: '2026-11-30', account: 1 }); ex('pagar', { t: 'payroll', id: s.id, parte: 'irs', date: '2026-12-18', account: 1 }); ex('pagar', { t: 'payroll', id: s.id, parte: 'ss', date: '2026-12-18', account: 1 });
  B = C.balanco(db, '2026-12-30'); ok.equal(B[1].din, -123750); ok.equal(B[2].din, 79000); ok.equal(B[1].estado, 0); ok.deepEqual(C.dividas(db, B), []);
  const R = e => C.resultado(db, '2026-01-01', '2026-12-31', e); ok.equal(R(1).exp, 123750); ok.equal(R(2).inc, 100000); ok.equal(R(2).cat['exp:irs'], 10000); ok.equal(R(2).saldo, 79000);
  ok.equal(R('*').exp, 44750); ok.equal(R('*').inc, 0); ok.deepEqual(C.impostos(db, 1, '2026', '2026-12-30').meses[0][1], { irs: 10000, ss: 11000, sse: 23750, ivaV: 0, ivaC: 0, sep: 0 }); equilibrado(db);
  ok.throws(() => ex('salario', { person: 1, entity: 1, month: '2026-10', gross: 1000, irs: 2000 }), /descontos/);
});
test('Estado: um só pagamento para várias pessoas, e o banco reconhece-o', () => {
  const { db, ex } = novo(), p2 = db.put('people', { name: 'B', entity: null }).id;
  for (const p of [1, p2]) ex('salario', { person: p, entity: 1, month: '2026-11', gross: 100000, ss: 11000, irs: 10000, sse: 23750 });
  const g = C.pendentes(db).find(p => p.parte === 'ss'); ok.equal(g.amount, 69500); ok.equal(g.ids.length, 2);
  const L = [{ date: '2026-12-18', desc: 'SEG SOCIAL', amount: -69500 }], R = C.propor(db, 1, L); ok.equal(R[0].estado, 'pagamento'); ex('importar', { account: 1, rows: R });
  ok.ok(!C.pendentes(db).some(p => p.parte === 'ss')); ok.equal(C.propor(db, 1, L)[0].estado, 'importado');
  ex('pagar', { ...C.pendentes(db).find(p => p.parte === 'irs'), date: '2026-12-19', account: 1 }); ok.equal(C.propor(db, 1, [{ date: '2026-12-19', desc: 'AT', amount: -20000 }])[0].estado, 'repetido'); equilibrado(db);
});
test('IVA separado do gasto, do rendimento e do bem', () => {
  const { db, ex } = novo();
  ex('movimento', { type: 'R', date: '2026-10-01', entity: 1, account: 1, conta: ct(db, 72), desc: 'F', amount: 123000, iva: 23000 });
  ex('compra', { kind: 'bem', desc: 'PC', conta: ct(db, 435), amount: 61500, iva: 11500, entity: 1, account: 2, date: '2026-10-05' });
  ex('compra', { kind: 'despesa', desc: 'x', amount: 12300, iva: 2300, entity: 2, account: 2, conta: ct(db, 688, 2), date: '2026-10-05' });
  let B = C.balanco(db, '2026-12-30'); ok.equal(B[1].bens, 50000); ok.equal(B[1].estado, -11500); ok.deepEqual(C.dividas(db, B), [{ de: 1, a: 2, valor: 61500 }]); ok.equal(C.resultado(db, '2026-01-01', '2026-12-31', 2).exp, 12300);
  ok.equal(C.impostos(db, 1, '2026', '2026-12-30').falta.iva, 11500); ex('movimento', { type: 'I', entity: 1, account: 1, date: '2026-11-25', amount: 11500 }); ok.equal(C.balanco(db, '2026-12-30')[1].estado, 0); equilibrado(db);
});
test('plano: importar o do contabilista mantém os movimentos, balancete e extrato batem certo', () => {
  const { db, ex } = novo(), m = ex('movimento', { type: 'D', date: '2026-10-01', entity: 1, account: 1, conta: ct(db, 6233), desc: 'Papel', amount: 5000 });
  let b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); const l = c => b.linhas.find(x => x.code === c);
  ok.equal(l('6233').deb, 5000); ok.equal(l('6').saldo, 5000); ok.equal(l('12').cre, 5000); ok.equal(b.total.saldo, 0); ok.equal(b.fora.length, 0);
  const csv = 'Código;Descrição;Tipo\n12;Depósitos à ordem;R\n1201;Banco X;M\n6233;Material de escritório;R\n62331;Papelaria;M\n6241;Eletricidade;M\n688;Outros;M\n';
  const P = C.lerPlano(C.tabela(csv)); ok.equal(P.length, 6); const r = ex('importarPlano', { entity: 1, contas: P, modo: 'substituir' }); ok.equal(r.n, 6); ok.ok(r.mudou > 0); ok.ok(r.ficou > 0);
  b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); ok.equal(l('62331').deb, 5000); ok.equal(l('1201').cre, 5000); ok.equal(b.total.saldo, 0);
  const x = C.extrato(db, 1, l('6233').id, '2026-10-01', '2026-10-31'); ok.equal(x.linhas[0].desc, 'Papel'); ok.equal(x.final, 5000);
  ok.throws(() => ex('ligar', { entity: 1, key: 'capital', conta: ct(db, 12) }), /subcontas/); ok.throws(() => ex('ligar', { entity: 1, key: 'capital', conta: ct(db, 51, 2) }), /outra entidade/); ok.throws(() => ex('ligar', { entity: 1, key: 'capital', conta: ct(db, 1201) }), /só recebe dinheiro/); ok.throws(() => ex('ligar', { entity: 1, key: 'din:1', conta: ct(db, 688) }), /desconhecido/);
  ex('movimento', { id: m.id, date: m.date, desc: 'Papel', amount: 5000, entity: 1, account: 1, conta: ct(db, 6241) }); b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); ok.equal(l('6241').deb, 5000);
  ex('conta', { entity: 1, code: '62411', name: 'Loja' }); b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); ok.ok(!l('62411')); ok.equal(l('62419').deb, 5000);
  b = C.balancete(db, 1, '2027-01-01', '2027-01-31'); ok.ok(!l('6')); ok.equal(b.total.saldo, 0);
  ok.deepEqual(C.lerPlano(C.tabela('6241 Eletricidade\n6242 - Combustíveis')).map(c => c.name), ['Eletricidade', 'Combustíveis']); ok.throws(() => ex('conta', { entity: 1, code: 'a b', name: 'x' }));
});
test('trocar o plano nunca deixa nada sem conta: o que não tem equivalente mantém a antiga', () => {
  const { db, ex } = novo(), H = '2026-12-30'; ex('compra', { kind: 'bem', desc: 'PC', conta: ct(db, 435), amount: 9000, entity: 1, account: 1, date: '2026-10-05', life: 3 }); ex('movimento', { type: 'D', date: H, entity: 1, account: 1, conta: ct(db, 6241), desc: 'Luz', amount: 700 });
  const B = JSON.stringify(C.balanco(db, H)); ex('importarPlano', { entity: 1, contas: [{ code: '12', name: 'B' }, { code: '6241', name: 'Luz' }, { code: '43511', name: 'Computadores' }], modo: 'substituir' });
  ok.equal(db.all('assets')[0].conta, ct(db, 43511)); ok.ok(ct(db, 438)); ok.ok(!ct(db, 6262)); ok.equal(db.get('plano', ct(db, 1201)).name, 'Banco da empresa'); ok.equal(JSON.stringify(C.balanco(db, H)), B);
  const b = C.balancete(db, 1, '2026-01-01', H); ok.deepEqual(b.fora, []); ok.equal(b.total.saldo, 0); for (const m of db.all('mapa')) ok.ok(db.get('plano', m.conta)); equilibrado(db);
});
test('balancete cobre tudo na demonstração, para as três entidades', () => {
  const db = new C.Repo(C.demo('2026-12-30')); for (const e of [1, 2, 3]) { const b = C.balancete(db, e, '2026-01-01', '2026-12-31'); ok.equal(b.total.saldo, 0); ok.deepEqual(b.fora, []); ok.equal(b.linhas.filter(l => l.nivel === 0).reduce((s, l) => s + l.saldo, 0), 0); }
});
test('calendário de horas', () => {
  const { db, ex } = novo(); ex('horas', { person: 1, date: '2026-12-01', hours: 3 }); ex('horas', { person: 1, date: '2026-12-01', hours: 2 });
  ex('dias', { person: 1, dias: [{ date: '2026-12-01', n: 8, x: 1.5, desc: 'A' }, { date: '2026-12-02', n: 7.5 }] }); ok.equal(db.all('hours').length, 3); ok.equal(db.all('hours').reduce((s, x) => s + x.hours, 0), 17);
  ex('dias', { person: 1, dias: [{ date: '2026-12-01' }] }); ok.equal(db.all('hours').length, 1); ok.throws(() => ex('dias', { person: 1, dias: [{ date: '2026-12-01', n: 20, x: 5 }] }), /24/);
});
test('lançamento manual: equilíbrio, banco, painel e balancete', () => {
  const { db, ex } = novo(), c = (n, e = 1) => db.all('plano').find(x => x.entity === e && x.code === n).id, L = (a, b, v = 10000) => [{ conta: c(a), deb: v }, { conta: c(b), cre: v }];
  const m = ex('manual', { entity: 1, date: '2026-10-05', desc: 'Juros', linhas: L('691', '1201') }); let B = C.balanco(db, '2026-12-30');
  ok.equal(B[1].din, -10000); ok.equal(B[1].contas[1], -10000); const R = C.resultado(db, '2026-01-01', '2026-12-31', 1); ok.equal(R.exp, 10000); ok.equal(C.nomeChave(db, Object.keys(R.cat)[0]), '691 Juros suportados');
  let b = C.balancete(db, 1, '2026-01-01', '2026-12-31'); ok.equal(b.linhas.find(x => x.code === '691').saldo, 10000); ok.equal(b.total.saldo, 0); equilibrado(db);
  ex('manual', { entity: 1, date: '2026-10-05', desc: 'Capital', linhas: [{ conta: c('1201'), deb: 500000 }, { conta: c('51'), cre: 500000 }] }); ex('manual', { entity: 1, date: '2026-10-05', desc: 'IVA', linhas: L('2432', '221', 2300) }); ex('manual', { entity: 1, date: '2026-10-05', desc: 'X', linhas: L('434', '278', 100) });
  B = C.balanco(db, '2026-12-30'); ok.equal(B[1].din, 490000); ok.equal(B[1].estado, 2300); ok.equal(B[1].pagar, -2300); ok.equal(B[1].bens, 100); ok.equal(B[1].outros, -100); ok.equal(B[1].total, 490000); ok.deepEqual(C.dividas(db, B), []);
  ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: [{ conta: c('691'), deb: 100 }, { conta: c('1201'), cre: 99 }] }), /0,01/); ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: L('62', '1201') }), /subcontas/); ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: [{ conta: c('11', 2), deb: 1 }, { conta: c('1201'), cre: 1 }] }), /Linha 1/); ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: [{ conta: c('691'), deb: 1, cre: 1 }, { conta: c('1201'), cre: 1 }] }), /só um/);
  ok.throws(() => ex('apagar', { t: 'accounts', id: 1 }), /em uso/); ok.throws(() => ex('apagar', { t: 'plano', id: c('691') }), /tem movimentos/); ok.equal(C.propor(db, 1, [{ date: '2026-10-05', desc: 'J', amount: -10000 }])[0].estado, 'repetido');
  ex('importarPlano', { entity: 1, modo: 'substituir', contas: [{ code: '12', name: 'DO' }, { code: '1201', name: 'B' }, { code: '51', name: 'Cap' }, { code: '6911', name: 'Juros' }] });
  b = C.balancete(db, 1, '2026-01-01', '2026-12-31'); ok.equal(b.total.saldo, 0); ok.deepEqual(b.fora, []); ok.equal(b.linhas.find(x => x.code === '6911').saldo, 10000); ok.equal(b.linhas.find(x => x.code === '1201').saldo, 490000); ok.equal(C.balanco(db, '2026-12-30')[1].din, 490000);
  ok.equal(C.balancete(db, 1, '2027-01-01', '2027-01-31').total.saldo, 0); ex('apagar', { t: 'manuais', id: m.id }); equilibrado(db);
});
test('documento da compra mostra contas, IVA e a outra entidade', () => {
  const { db, ex } = novo(), m = ex('compra', { kind: 'despesa', desc: 'Papel', amount: 12300, iva: 2300, entity: 1, account: 1, conta: ct(db, 6233), date: '2026-10-05' });
  const D = C.documentos(db, x => x.src === 'moves:' + m.id); ok.deepEqual(D[0].linhas.map(l => [l.code, l.v]), [['6233', 10000], ['2432', 2300], ['1201', -12300]]); ok.equal(D[0].total, 12300);
  const n = ex('compra', { kind: 'bem', desc: 'PC', conta: ct(db, 435), amount: 120000, entity: 1, account: 2, date: '2026-10-05', life: 3 }); const P = C.documentos(db, x => x.src === 'moves:' + n.id); ok.equal(P.length, 2); for (const d of P) ok.equal(d.linhas.reduce((t, l) => t + l.v, 0), 0);
});
test('criar contas: a app escolhe o código e um banco é uma conta como as outras', () => {
  const { db, ex } = novo(), H = '2026-12-30', din = { tipo: 'dinheiro', opening: 5000, opening_date: '2026-01-01' };
  const g = ex('conta', { entity: 2, name: 'Ginásio', mae: ct(db, 65, 2) }); ok.equal(g.code, '651'); ok.equal(g.geral, null);
  ex('movimento', { type: 'D', date: '2026-11-01', entity: 2, account: 2, conta: ct(db, 63, 2), desc: 'Gasóleo', amount: 4000 });
  const x = ex('conta', { entity: 2, name: 'Oficina', mae: ct(db, 63, 2) }); ok.equal(x.geral, 'Carro e transportes (geral)'); ok.equal(db.all('moves')[0].conta, ct(db, 639, 2));
  const b = ex('conta', { entity: 2, name: 'Banco novo', mae: ct(db, 11, 2), din }), a = db.all('accounts').find(c => c.name === 'Banco novo'); ok.equal(b.code, '1102'); ok.equal(C.dinheiro(db).get(b.id), a.id); ok.equal(C.balanco(db, H)[2].contas[a.id], 5000);
  ex('conta', { id: b.id, entity: 2, name: 'Banco azul', off: true, din: { ...din, opening: 6000 } }); ok.equal(db.get('accounts', a.id).name, 'Banco azul'); ok.equal(db.get('accounts', a.id).off, true); ok.equal(C.balanco(db, H)[2].contas[a.id], 6000);
  ok.throws(() => ex('movimento', { type: 'D', date: H, entity: 2, account: 2, conta: b.id, desc: 'x', amount: 1 }), /só recebe dinheiro/); ok.throws(() => ex('movimento', { type: 'D', date: H, entity: 2, account: 2, desc: 'x', amount: 1 }), /Falta escolher a conta/); ok.throws(() => ex('movimento', { type: 'D', date: H, entity: 2, account: 2, conta: ct(db, 688), desc: 'x', amount: 1 }), /outra entidade/);
  ex('apagar', { t: 'plano', id: b.id }); ok.ok(!db.get('accounts', a.id)); ok.throws(() => ex('apagar', { t: 'plano', id: ct(db, 1101, 2) }), /em uso/); ok.throws(() => ex('apagar', { t: 'plano', id: ct(db, 67, 2) }), /automáticos/);
  /* mudar de sítio muda o código e leva os movimentos */
  ex('conta', { id: ct(db, 639, 2), entity: 2, name: 'Combustível', mae: ct(db, 6, 2) }); ok.equal(db.get('plano', db.all('moves')[0].conta).name, 'Combustível'); ok.deepEqual(C.balancete(db, 2, '2026-01-01', H).fora, []); equilibrado(db);
});
test('uma conta com subcontas, um banco partilhado e uma dívida ficam sempre arrumados', () => {
  const { db, ex } = novo(), H = '2026-12-30', L = [{ conta: ct(db, 691), deb: 300 }, { conta: ct(db, 1201), cre: 300 }]; ex('manual', { entity: 1, date: '2026-10-05', desc: 'Juros', linhas: L });
  const B = JSON.stringify(C.balanco(db, H)); ex('conta', { entity: 1, code: '120101', name: 'Conta a prazo' }); ok.equal(db.get('plano', [...C.dinheiro(db)].find(([, d]) => d === 1)[0]).name, 'Banco da empresa'); ok.equal(JSON.stringify(C.balanco(db, H)), B);
  const p = ex('base', { t: 'accounts', row: { name: 'Primo', entity: 2, tipo: 'pessoa', opening: 100, opening_date: '2026-01-01' } }); ok.equal(db.all('plano').find(c => c.name === 'Primo').code, '2101'); ok.equal(ct(db, 2199, 2) && db.get('plano', ct(db, 2199, 2)).name, 'A receber (geral)');
  ex('base', { t: 'accounts', row: { ...p, tipo: 'divida', alvo: 3 } }); ok.ok(!db.all('mapa').some(m => m.key === 'din:' + p.id)); ok.deepEqual(C.dividas(db, C.balanco(db, H)), [{ de: 3, a: 2, valor: 100 }]);
  for (const e of [1, 2, 3]) ok.deepEqual(C.balancete(db, e, '2026-01-01', H).fora, []); equilibrado(db);
});
test('os números das contas aparecem só onde se quer', () => {
  const { db, ex } = novo(), n = e => C.rotulo(db, db.get('plano', ct(db, 688, e))); ok.deepEqual([1, 2, 3].map(n), ['688 Outros', 'Outros', 'Outros']);
  ex('base', { t: 'entities', row: { id: 2, name: 'Eu', numeros: true } }); ex('base', { t: 'entities', row: { id: 1, name: 'Empresa', iva: true, numeros: false } }); ok.deepEqual([1, 2, 3].map(n), ['Outros', '688 Outros', 'Outros']);
  const c = (e, t) => C.contasPara(db, e, t).map(x => x.code); ok.ok(c(3, 'D').every(x => x[0] === '6')); ok.ok(c(3, 'R').every(x => x[0] === '7')); ok.deepEqual(c(3, 'B'), ['41', '42', '43', '44', '48']); ok.ok(!c(1, 'B').includes('438')); ok.ok(!c(1, 'D').includes('62'));
});
test('gerente na 631 e 2311, empregado na 632 e 2312, e o painel mostra a dívida', () => {
  const { db, ex } = novo(), sal = { entity: 1, month: '2026-11', gross: 100000, ss: 11000, irs: 10000, sse: 23750 }, g = ex('base', { t: 'people', row: { name: 'G', entity: 3, cargo: 'gerente' } }).id;
  const a = ex('salario', { ...sal, person: 1 }), b = ex('salario', { ...sal, person: g }), cod = id => C.documentos(db, x => x.src === 'payroll:' + id && x.e === 1).map(d => d.linhas.map(l => l.code + ':' + l.v));
  ok.deepEqual(cod(a.id), [['632:100000', '635:23750', '2312:-79000', '242:-10000', '245:-34750']]); ok.deepEqual(cod(b.id), [['631:100000', '635:23750', '2311:-79000', '242:-10000', '245:-34750']]);
  ok.equal(C.dividas(db, C.balanco(db, '2026-12-30')).length, 2); ex('pagar', { t: 'payroll', id: b.id, parte: 'liquido', date: '2026-11-30', account: 1 });
  const B = C.balancete(db, 1, '2026-01-01', '2026-12-31'), l = c => B.linhas.find(x => x.code === c); ok.equal(l('2311').saldo, 0); ok.equal(l('2312').saldo, -79000); ok.ok(!l('278')); ok.deepEqual(B.fora, []); equilibrado(db);
});
test('planos já existentes ganham as contas de gerente sem mexer no resto', () => {
  const db = new C.Repo(structuredClone(require('./v4-dados.json').dados)); db.transacao(() => C.migrar(db)); for (const m of db.all('mapa')) if (/_g$/.test(m.key)) db.del('mapa', m.id); for (const e of db.all('entities')) { const x = { ...e }; delete x.v; db.t.entities.set(e.id, x); }
  const n = db.all('mapa').length, B = JSON.stringify(C.balanco(db, '2026-12-30')); ok.equal(C.precisaMigrar(db), true); db.transacao(() => C.migrar(db)); ok.equal(db.all('mapa').length, n + 6); ok.equal(JSON.stringify(C.balanco(db, '2026-12-30')), B); ok.deepEqual(C.balancete(db, 1, '2026-01-01', '2026-12-31').fora, []); ok.equal(C.migrar(db), false);
});
test('feriados: Páscoa, próprios e ligar ou desligar', () => {
  const { db, ex } = novo(); let F = C.feriados(db, '2027'); ok.equal(F['2027-03-28'], 'Páscoa'); ok.equal(F['2027-03-26'], 'Sexta-feira Santa'); ok.equal(F['2027-05-27'], 'Corpo de Deus'); ok.equal(F['2027-02-09'], undefined); ok.equal(Object.keys(F).length, 13);
  ok.equal(C.feriados(db, '2026')['2026-04-05'], 'Páscoa'); ex('feriado', { regra: 'p-47', off: false }); ex('feriado', { regra: '12-08', off: true }); F = C.feriados(db, '2027'); ok.equal(F['2027-02-09'], 'Carnaval'); ok.equal(F['2027-12-08'], undefined);
  const m = ex('feriado', { name: 'Municipal', date: '2026-06-24', anual: true }); ex('feriado', { name: 'Ponte', date: '2026-12-24', anual: false }); ok.equal(C.feriados(db, '2027')['2027-06-24'], 'Municipal'); ok.equal(C.feriados(db, '2027')['2027-12-24'], undefined); ok.equal(C.feriados(db, '2026')['2026-12-24'], 'Ponte');
  ok.throws(() => ex('feriado', { name: 'x', date: '2026-12-25' }), /Natal/); ex('apagar', { t: 'feriados', id: m.id }); ok.equal(C.feriados(db, '2027')['2027-06-24'], undefined);
});
test('férias: só dias úteis, saldo por ano, sem sobreposição', () => {
  const { db, ex } = novo(), f = ex('ferias', { person: 1, from: '2026-12-21', to: '2027-01-04' });
  ok.equal(C.diasFerias(db, f).length, 9); /* 21-24, 28-31 dez e 4 jan; 25 dez e 1 jan são feriados */
  ok.deepEqual(C.saldoFerias(db, 1, '2026', '2026-12-23'), { direito: 22, gozadas: 3, marcadas: 5, falta: 14 }); ok.equal(C.saldoFerias(db, 1, '2027', '2026-12-23').falta, 21);
  ok.throws(() => ex('ferias', { person: 1, from: '2027-01-04', to: '2027-01-05' }), /já tem férias/); ok.throws(() => ex('ferias', { person: 1, from: '2026-12-05', to: '2026-12-06' }), /fins de semana/); ok.throws(() => ex('ferias', { person: 1, from: '2026-12-10', to: '2026-12-09' }), /anterior/);
  ex('ferias', { person: 1, from: '2026-12-10', to: '2026-12-10', meio: true }); ex('direito', { person: 1, ano: '2026', dias: 25 }); ok.equal(C.saldoFerias(db, 1, '2026', '2026-12-23').falta, 16.5); ok.equal(C.saldoFerias(db, 1, '2027', '2026-12-23').direito, 22); ok.throws(() => ex('apagar', { t: 'people', id: 1 }), /em uso/);
});
test('dados da primeira versão continuam certos', () => {
  const V = require('./v1-dados.json'), db = new C.Repo(V.dados); db.transacao(() => C.migrar(db)); equilibrado(db); const B = C.balanco(db, '2026-12-30');
  for (const e of [1, 2, 3]) { ok.equal(B[e].total, V.balanco[e].total); ok.equal(B[e].din, V.balanco[e].din); ok.equal(B[e].estado, V.balanco[e].estado); ok.deepEqual(C.balancete(db, e, '2026-01-01', '2026-12-31').fora, []); }
  ok.deepEqual(C.dividas(db, B), V.dividas); const p = db.all('payroll').find(x => x.tax_paid); C.executar(db, 'salario', { ...p, ss: 24200, irs: 33800, sse: 52250 }); ok.equal(C.balanco(db, '2026-12-30')[1].estado, B[1].estado); equilibrado(db); ok.equal(C.migrar(db), false);
});
test('despesa pendente, pagamento por outra entidade e reabertura', () => {
  const { db, ex } = novo();
  const m = ex('movimento', { type: 'D', date: '2026-10-01', entity: 3, conta: ct(db, 611, 3), desc: 'Obra', amount: 50000, due: '2026-11-01' });
  ok.equal(C.balanco(db, '2026-10-15')[3].pagar, -50000);
  ex('pagar', { t: 'moves', id: m.id, date: '2026-11-03', account: 1 });
  const B = C.balanco(db, '2026-12-30'); ok.equal(B[3].pagar, 0); ok.deepEqual(C.dividas(db, B), [{ de: 3, a: 1, valor: 50000 }]);
  ex('reabrir', { t: 'moves', id: m.id }); ok.equal(C.pendentes(db)[0].due, '2026-11-01'); equilibrado(db);
});
test('amortização, mudança de dono e venda fecham a zero', () => {
  const { db, ex } = novo();
  ex('compra', { kind: 'bem', desc: 'Carro', conta: ct(db, 434), amount: 1000001, entity: 1, account: 1, date: '2025-01-15', life: 4 });
  const id = db.all('assets')[0].id; let b = C.bem(db, db.get('assets', id), '2025-12-31'); ok.equal(b.valor, 1000001 - Math.floor(1000001 / 4));
  ok.equal(C.balanco(db, '2025-12-31')[1].bens, b.valor);
  ex('mover', { id, date: '2026-01-31', owner: 2 }); let B = C.balanco(db, '2026-01-31');
  ok.equal(B[1].bens, 0); ok.equal(B[2].bens, C.bem(db, db.get('assets', id), '2026-01-31').valor); ok.equal(C.bem(db, db.get('assets', id), '2026-01-31').conta, ct(db, 48, 2)); ok.equal(C.bem(db, db.get('assets', id), '2026-01-30').conta, ct(db, 434));
  ex('bem', { ...db.get('assets', id), conta: ct(db, 42, 2) }); ok.equal(C.bem(db, db.get('assets', id), '2026-01-31').conta, ct(db, 42, 2)); ok.equal(db.get('assets', id).conta, ct(db, 434)); ok.deepEqual(C.balanco(db, '2026-01-31'), B);
  ex('vender', { id, date: '2026-06-30', amount: 700000, account: 3 }); B = C.balanco(db, '2026-12-30');
  ok.equal(B[2].bens, 0); ok.ok(C.dividas(db, B).some(d => d.de === 3 && d.a === 2 && d.valor === 700000)); equilibrado(db);
  ok.throws(() => ex('mover', { id, date: '2026-07-01', owner: 1 }), /vendido/);
});
test('consumíveis são despesas normais e os registos antigos ficam guardados', () => {
  const V = require('./v1-dados.json'), db = new C.Repo(V.dados), ex = (o, a) => C.executar(db, o, a).r; db.transacao(() => C.migrar(db));
  const velhos = () => JSON.stringify([db.all('items'), db.all('stock')]), antes = velhos(), g = C.resultado(db, '2026-01-01', '2026-12-31', 1).exp; ok.ok(db.all('stock').length);
  const m = ex('compra', { kind: 'consumivel', desc: 'Toner', qty: 5, amount: 10000, entity: 1, account: 1, conta: ct(db, 6233), date: '2026-10-05' });
  ok.equal(m.type, 'D'); ok.equal(C.resultado(db, '2026-01-01', '2026-12-31', 1).exp, g + 10000); ok.equal(velhos(), antes);
  ok.throws(() => ex('stock', { item: 1, kind: 'saida', qty: 1, place: 1, date: '2026-10-08' })); ok.throws(() => ex('apagar', { t: 'items', id: 1 }), /Não se pode/); ok.equal(velhos(), antes); equilibrado(db);
});
test('uma despesa pode passar a bem sem perder nada do movimento', () => {
  const { db, ex } = novo(), H = '2026-12-30', desp = { kind: 'despesa', amount: 123000, iva: 23000, entity: 1, conta: ct(db, 6233), date: '2026-10-05' };
  const m = ex('compra', { ...desp, desc: 'PC', account: 2, party: 'Loja', file: 'f1', note: 'nota' }); db.put('moves', { id: m.id, imp: 'banco:1' });
  const antes = db.get('moves', m.id), g = C.resultado(db, '2026-01-01', H, 1).exp, div = C.dividas(db, C.balanco(db, H));
  ex('tornarBem', { id: m.id, name: 'PC novo', conta: ct(db, 435), life: 0, place: 2, user: 1, warranty: '2029-10-05', serial: 'X1' });
  const a = db.all('assets')[0], B = C.balanco(db, H); ok.deepEqual(db.get('moves', m.id), { ...antes, type: 'B', asset: a.id, conta: null }); ok.equal(a.conta, ct(db, 435));
  ok.equal(a.name, 'PC novo'); ok.equal(a.owner, 1); ok.equal(a.date, '2026-10-05'); ok.equal(a.serial, 'X1'); ok.equal(C.bem(db, a, H).custo, 100000);
  ok.equal(g, 100000); ok.equal(C.resultado(db, '2026-01-01', H, 1).exp, 0); ok.equal(B[1].bens, 100000); ok.deepEqual(C.dividas(db, B), div); equilibrado(db);
  ok.throws(() => ex('tornarBem', { id: m.id }), /Só uma despesa/); ex('vender', { id: a.id, date: '2026-12-01', amount: 50000, account: 1 }); equilibrado(db);
  /* por pagar continua por pagar; valores errados não deixam nada a meio */
  const p = ex('compra', { ...desp, desc: 'Mesa', account: null, due: '2027-01-10' }), foto = JSON.stringify(db.dump()); ok.throws(() => ex('tornarBem', { id: p.id, conta: ct(db, 435), life: 101 }), /vida útil/); ok.equal(JSON.stringify(db.dump()), foto);
  ok.throws(() => ex('tornarBem', { id: p.id }), /Falta escolher/); ex('tornarBem', { id: p.id, conta: ct(db, 435), life: 5 }); ok.equal(C.pendentes(db).find(x => x.id === p.id).due, '2027-01-10'); ok.equal(C.bem(db, db.all('assets')[1], H).name, 'Mesa'); ok.ok(C.bem(db, db.all('assets')[1], H).amort > 0); equilibrado(db);
});
test('transferências com a conta de bens passam a compra e venda de um bem', () => {
  const { db, ex } = novo(), H = '2026-12-30', cb = ex('base', { t: 'accounts', row: { name: 'Ativos', entity: 2, tipo: 'bens', opening: 0, opening_date: '2026-01-01' } }).id;
  const tr = o => ex('movimento', { type: 'T', account: 2, to: cb, amount: 10000, ...o }), tot = () => { const b = C.balanco(db, H)[2]; return [b.din, b.bens, b.total]; }, res = () => { const r = C.resultado(db, '2026-01-01', H, 2); return r.inc - r.exp; };
  const c = tr({ date: '2026-03-01', desc: 'Tapete' }), v = tr({ account: cb, to: 2, date: '2026-10-21', desc: 'Venda tapete', amount: 4000 }), normal = tr({ to: 1, date: '2026-03-02', nature: 'divida' }), dada = tr({ account: 1, date: '2026-03-03', nature: 'apoio' });
  db.put('moves', { id: c.id, imp: 'blue:1' }); const antes = tot(), r0 = res(), div = C.dividas(db, C.balanco(db, H));
  ok.throws(() => ex('tornarBem', { id: v.id }), /Só uma/); ok.throws(() => ex('tornarBem', { id: normal.id }), /Só uma/); ok.throws(() => ex('tornarBem', { id: dada.id }), /Só uma/); ok.throws(() => ex('tornarVenda', { id: c.id, asset: 1 }), /Só uma/);
  ex('tornarBem', { id: c.id, life: 0 }); ok.equal(C.rotulo(db, db.get('plano', db.all('assets')[0].conta)), 'Ativos'); const a = db.all('assets')[0], m = db.get('moves', c.id);
  ok.deepEqual([a.name, a.owner, a.date, m.type, m.entity, m.account, m.paid, m.to, m.imp], ['Tapete', 2, '2026-03-01', 'B', 2, 2, '2026-03-01', null, 'blue:1']); ok.equal(C.bem(db, a, '2026-10-01').valor, 10000);
  ok.deepEqual(tot(), antes); ok.equal(res(), r0); ok.deepEqual(C.dividas(db, C.balanco(db, H)), div); equilibrado(db);
  const outro = ex('bem', { name: 'Mesa', conta: ct(db, 435), owner: 1, date: '2026-01-01', cost: 100 }), novoB = ex('bem', { name: 'Novo', conta: ct(db, 43, 2), owner: 2, date: '2026-12-01', cost: 0 });
  ok.throws(() => ex('tornarVenda', { id: v.id, asset: outro.id }), /outra entidade/); ok.throws(() => ex('tornarVenda', { id: v.id, asset: novoB.id }), /anterior/);
  /* a perda de 60 € aparece, e os bens deixam de ter o resto do tapete */
  ex('tornarVenda', { id: v.id, asset: a.id }); ok.equal(res(), r0 - 6000); ok.deepEqual(tot(), [antes[0], antes[1] - 6000, antes[2] - 6000]); ok.equal(C.bem(db, a, H).valor, 0); equilibrado(db);
  ok.deepEqual(C.balancete(db, 2, '2026-01-01', H).fora, []);
  /* paga por outra entidade: a dívida que já existia mantém-se */
  const p = tr({ account: 1, date: '2026-04-01', nature: 'divida', desc: 'Sofá' }), d2 = C.dividas(db, C.balanco(db, H)); ex('tornarBem', { id: p.id }); ok.deepEqual(C.dividas(db, C.balanco(db, H)), d2); equilibrado(db);
});
test('dados da versão 4: cada movimento e cada bem fica na conta em que já estava, sem mudar valores', () => {
  const V = require('./v4-dados.json'), H = V.hoje, { db } = migrado(V), B = C.balanco(db, H), t0 = V.dados;
  ok.equal(C.migrar(db), false); ok.deepEqual(JSON.parse(JSON.stringify(B)), V.balanco); ok.deepEqual(C.dividas(db, B), V.dividas); equilibrado(db);
  for (const e of [1, 2, 3]) { const r = C.resultado(db, '2026-01-01', H, e); ok.deepEqual({ inc: r.inc, exp: r.exp }, V.resultado[e]); ok.deepEqual(C.balancete(db, e, '2026-01-01', H).fora, []); }
  /* nada se apaga, e só mudam os campos da conta */
  for (const t of C.TABELAS) for (const x of t0[t]) { const y = db.get(t, x.id); ok.ok(y, t + x.id); if (['moves', 'payroll', 'accounts', 'categories', 'tipos'].includes(t)) ok.deepEqual({ ...y, conta: 0 }, { ...x, conta: 0 }); if (t === 'assets') ok.deepEqual({ ...y, conta: 0, ev: y.ev.map(({ conta, ...e }) => e) }, { ...x, conta: 0 }); }
  for (const m of db.all('moves')) if ('DRB'.includes(m.type)) { const c = db.get('plano', m.type === 'B' ? db.get('assets', m.asset).conta : m.conta); ok.equal(c.entity, m.entity); V.contas[m.id] ? ok.equal(c.code, V.contas[m.id]) : ok.equal(c.name, 'Por classificar'); }
  /* cada banco com a sua conta e o seu nome, também os que partilhavam a mesma */
  const D = C.dinheiro(db); ok.equal(D.size, db.all('accounts').filter(c => c.tipo !== 'divida').length); for (const [p, d] of D) ok.equal(db.get('plano', p).name, db.get('accounts', d).name);
  ok.deepEqual(db.all('entities').map(e => e.numeros), [true, false, false]); ok.ok(!t0.moves.some(m => 'numeros' in m));
});
test('dados da primeira versão também ficam só com contas', () => {
  const { db } = migrado(require('./v1-dados.json')); for (const m of db.all('moves')) if ('DR'.includes(m.type)) ok.equal(db.get('plano', m.conta).entity, m.entity); for (const a of db.all('assets')) ok.equal(db.get('plano', a.conta).entity, a.owner); ok.equal(C.dinheiro(db).size, db.all('accounts').length);
});
test('apagar tudo só com confirmação, e a app fica vazia, sem entidades', () => {
  const db = new C.Repo(C.demo('2026-12-30')), ex = (o, a) => C.executar(db, o, a).r, antes = JSON.stringify(db.dump());
  for (const a of [{}, { confirma: 'apagar' }]) ok.throws(() => ex('apagarTudo', a)); ok.equal(JSON.stringify(db.dump()), antes);
  ex('apagarTudo', { confirma: 'APAGAR' }); for (const t of C.TABELAS) ok.equal(db.all(t).length, 0, t); ok.equal(C.precisaMigrar(db), false);
  const e = ex('base', { t: 'entities', row: { name: 'Casa', tipo: 'pessoal' } }), b = ex('base', { t: 'accounts', row: { name: 'Banco', entity: e.id, tipo: 'dinheiro', opening: 5000, opening_date: '2026-01-01' } });
  ex('movimento', { type: 'D', date: '2026-12-30', entity: e.id, account: b.id, conta: ct(db, 621, e.id), desc: 'x', amount: 100 }); equilibrado(db); ok.equal(C.balanco(db, '2026-12-30')[e.id].din, 4900);
});
test('criar entidades a qualquer momento: plano próprio, dívidas com as outras e apagar só se estiver vazia', () => {
  const { db, ex } = novo(), cria = (name, tipo, plano) => ex('base', { t: 'entities', row: { name, tipo, plano } }), antes = JSON.stringify(C.balanco(db, '2026-12-30')[1]);
  const loja = cria('Loja', 'snc'), avo = cria('Avó', 'pessoal', 'so'); ok.equal(loja.id, 4); ok.equal(loja.iva, true); ok.equal(avo.numeros, false); ok.equal(JSON.stringify(C.balanco(db, '2026-12-30')[1]).replace(/"ic":\{[^}]*\}/, ''), antes.replace(/"ic":\{[^}]*\}/, ''));
  ok.throws(() => cria('loja', 'snc'), /Já existe/); ok.throws(() => cria('X'), /empresa ou pessoal/); ok.ok(C.planoDe(db, avo.id).length < 45); ok.ok(!ct(db, 621, avo.id));
  for (const e of db.all('entities')) for (const x of db.all('entities')) if (x.id !== e.id) ok.equal(db.all('mapa').filter(m => m.entity === e.id && m.key === 'ic:' + x.id).length, 1);
  const b = ex('base', { t: 'accounts', row: { name: 'Banco da loja', entity: 4, tipo: 'dinheiro', opening: 0, opening_date: '2026-01-01' } });
  ex('compra', { kind: 'bem', desc: 'Balcão', conta: ct(db, 435, 4), amount: 12300, iva: 2300, entity: 4, account: 2, date: '2026-10-05', life: 5 }); ex('movimento', { type: 'D', date: '2026-10-06', entity: 5, account: b.id, conta: ct(db, 682, 5), desc: 'Óculos', amount: 9000 });
  equilibrado(db); ok.deepEqual(C.dividas(db, C.balanco(db, '2026-12-30')).map(d => [d.de, d.a, d.valor]).sort(), [[4, 2, 12300], [5, 4, 9000]]);
  for (const e of db.all('entities')) { const r = C.balancete(db, e.id, '2026-01-01', '2026-12-31'); ok.deepEqual(r.fora, []); ok.equal(r.total.saldo, 0); }
  ok.throws(() => ex('apagar', { t: 'entities', id: 4 }), /já tem registos/); const t = cria('Teste', 'pessoal'); ex('apagar', { t: 'entities', id: t.id });
  ok.ok(!db.get('entities', t.id)); ok.ok(!db.all('plano').some(c => c.entity === t.id) && !db.all('mapa').some(m => m.entity === t.id || m.key === 'ic:' + t.id)); equilibrado(db);
});
test('entidade sem contas: só nasce o que um registo precisa, e nunca se confunde com as contas criadas à mão', () => {
  for (const tipo of ['pessoal', 'snc']) {
    const { db, ex } = novo(), e = ex('base', { t: 'entities', row: { name: 'Nova', tipo, plano: 'nada' } }).id, P = () => C.planoDe(db, e), certo = () => { equilibrado(db); for (const a of ['2026', '2027']) { const b = C.balancete(db, e, a + '-01-01', a + '-12-31'); ok.deepEqual(b.fora.filter(f => f.key !== 'transitados'), []); ok.equal(b.total.saldo, 0); } };
    ok.equal(P().length, 0); ok.ok(!db.all('mapa').some(m => m.entity === e)); ex('base', { t: 'entities', row: { name: 'Outra', tipo: 'pessoal' } }); ok.equal(P().length, 0);
    /* dez gastos à mão ocupam os códigos que noutro plano são da app (66, 67, 68…) */
    const G = [...Array(10)].map((_, i) => ex('conta', { entity: e, classe: 'D', name: 'Gasto ' + i })), R = ex('conta', { entity: e, classe: 'R', name: 'Vendas' }), bem = ex('conta', { entity: e, classe: 'B', name: 'Máquinas' });
    ok.equal(C.contasPara(db, e, 'D').length, 10); ok.equal(P().length, 15); ok.equal(C.contasPara(db, e, 'B')[0].id, bem.id); ok.ok(!db.all('mapa').some(m => m.entity === e));
    const b = ex('base', { t: 'accounts', row: { name: 'Banco', entity: e, tipo: 'dinheiro', opening: 100000, opening_date: '2025-01-01' } }), n = P().length; for (const g of G) ex('movimento', { type: 'D', date: '2026-05-01', entity: e, account: b.id, conta: g.id, desc: 'x', amount: 100 }); ok.equal(P().length, n); certo();
    const pend = ex('movimento', { type: 'D', date: '2026-05-02', entity: e, conta: G[0].id, desc: 'fiado', amount: 700 }), cp = db.get('plano', db.all('mapa').find(m => m.entity === e && m.key === 'pagar').conta); ok.throws(() => ex('apagar', { t: 'plano', id: cp.id }), /automáticos/);
    ex('apagar', { t: 'moves', id: pend.id }); ex('apagar', { t: 'plano', id: cp.id }); ok.ok(!db.get('plano', cp.id)); certo();
    ex('compra', { kind: 'bem', desc: 'Torno', conta: bem.id, amount: 30000, entity: e, account: 1, date: '2026-01-05', life: 2 }); const am = db.all('mapa').find(m => m.entity === e && m.key === 'exp:amort'); ok.ok(!G.some(g => g.id === am.conta)); ok.ok(!C.contasPara(db, e, 'D').some(c => c.id === am.conta)); certo();
    const p = ex('base', { t: 'people', row: { name: 'Zé', entity: null } }); ex('salario', { person: p.id, entity: e, month: '2026-06', hours: 1, gross: 10000, ss: 1100, irs: 500, sse: 2375 }); certo();
    ex('importar', { account: b.id, rows: [{ date: '2026-07-01', desc: 'y', amount: -333, imp: 'k' }] }); ok.equal(db.get('plano', db.all('moves').at(-1).conta).name, 'Por classificar'); certo();
    ex('contasCsv', { entity: e, contas: C.lerContas(C.MODELO, '2026-12-30') }); certo(); for (const g of G) ok.equal(db.all('moves').filter(m => m.conta === g.id).length, 1);
    if (tipo === 'snc') { ex('importarPlano', { entity: e, modo: 'substituir', contas: C.planoDe(db, 1).map(c => ({ code: c.code, name: c.name })) }); certo(); ok.ok(C.chaves(db, e).flatMap(x => x[1]).every(k => db.all('mapa').some(m => m.entity === e && m.key === k))); }
  }
});
test('contas a partir do modelo CSV: bancos com saldo, gastos dentro de outros, sem repetir', () => {
  const { db, ex } = novo(), le = t => C.lerContas(C.tabela(t), '2026-12-30'), cab = 'Tipo;Nome;Dentro de;Código;Saldo inicial;Data do saldo\n', M = C.lerContas(C.tabela('\ufeff' + C.MODELO.map(l => l.join(';')).join('\r\n')), '2026-12-30');
  ok.equal(M.length, C.MODELO.length - 1); ok.deepEqual(ex('contasCsv', { entity: 3, contas: M }), { n: M.length, existiam: 0 }); ok.deepEqual(ex('contasCsv', { entity: 3, contas: M }), { n: 0, existiam: M.length });
  const P = n => db.all('plano').find(c => c.entity === 3 && c.name === n); ok.equal(C.maeDe(db, 3, P('Veterinário').code).name, 'Animais'); ok.equal(P('Animais').code[0], '6'); ok.equal(P('Explicações').code[0], '7'); ok.equal(C.maeDe(db, 3, P('Bicicletas').code).code, '4');
  const B = C.balanco(db, '2026-12-30')[3]; ok.equal(B.din, 129000); equilibrado(db); ok.ok(C.contasPara(db, 3, 'D').some(c => c.name === 'Ração'));
  /* a conta de cima pode vir depois, ou nem vir; e uma com movimentos abre espaço sem os perder */
  ex('movimento', { type: 'D', date: '2026-12-01', entity: 3, account: 3, conta: ct(db, 621, 3), desc: 'x', amount: 500 });
  ok.equal(ex('contasCsv', { entity: 3, contas: le(cab + 'Despesa;Talho;Supermercado\nGasto;Natação;Desporto\nGasto;Judo;Clube\nGasto;Clube;Desporto\n;;;\n') }).n, 4); ok.equal(C.maeDe(db, 3, P('Clube').code).name, 'Desporto'); ok.equal(C.maeDe(db, 3, P('Judo').code).name, 'Clube');
  ok.equal(db.get('plano', db.all('moves').at(-1).conta).name, 'Supermercado (geral)'); equilibrado(db);
  ok.ok(ex('contasCsv', { entity: 1, contas: le(cab + 'Gasto;Formação;;6289\nBem;Drones') }).n === 2 && ct(db, 6289)); ok.equal(C.maeDe(db, 1, db.all('plano').find(c => c.name === 'Drones').code).code, '43');
  const antes = JSON.stringify(db.dump()); for (const [t, re] of [['Gasto;A;B\nGasto;B;A', /Linha 2.*dentro de si/], ['Gasto;Bom\nGasto;Mau;;7123', /Linha 3.*começar por 6/]]) ok.throws(() => ex('contasCsv', { entity: 3, contas: le(cab + t) }), re); ok.equal(JSON.stringify(db.dump()), antes);
  for (const [t, re] of [['Coisa;A', /Linha 2.*tipo/], ['Gasto;', /Linha 2.*nome/], ['Gasto;A;;;10', /saldo inicial/], ['Banco;A;;;dez', /não é um valor/], ['Banco;A;;;1;ontem', /data/]]) ok.throws(() => le(cab + t), re); ok.equal(le('621 Supermercado'), null);
});
test('a versão 6 diz que plano tem cada entidade, sem mudar mais nada', () => {
  const { db } = novo(), d = db.dump(); for (const e of d.entities) { delete e.tipo; e.v = 5; } const a = structuredClone(d), x = new C.Repo(d); ok.ok(C.precisaMigrar(x)); x.transacao(() => C.migrar(x)); const b = x.dump();
  ok.deepEqual(b.entities.map(e => e.tipo), ['snc', 'pessoal', 'pessoal']); delete a.entities; delete b.entities; ok.deepEqual(b, a);
});
test('uma entidade nova tem as oito classes do SNC, seja empresa ou pessoal', () => {
  const { db, ex } = novo(), cl = e => C.planoDe(db, e).filter(c => c.code.length === 1).map(c => c.code + c.name).join();
  for (const tipo of ['snc', 'pessoal']) for (const plano of ['base', 'so']) { const e = ex('base', { t: 'entities', row: { name: tipo + plano, tipo, plano } }).id; ok.equal(cl(e), cl(1)); ok.equal(cl(e).split(',').filter(x => /^\d/.test(x)).length, 8); }
});
test('criar uma conta pela classe do SNC, mesmo numa entidade ainda sem contas', () => {
  for (const tipo of ['pessoal', 'snc']) {
    const { db, ex } = novo(), e = ex('base', { t: 'entities', row: { name: 'Nova', tipo, plano: 'nada' } }).id, cod = () => C.planoDe(db, e).map(c => c.code + ' ' + c.name);
    for (const [k, { nome: n }] of Object.entries(C.Config.CLASSES)) { const c = ex('conta', { entity: e, classe: k, name: 'Conta ' + k }); ok.equal(c.code, k + '1'); ok.equal(C.maeDe(db, e, c.code).name, n); }
    ok.equal(cod().length, 16); ok.throws(() => ex('conta', { entity: e, classe: '6', code: '712', name: 'X' }), /começar por 6/);
    ok.deepEqual(C.contasPara(db, e, 'D').map(c => c.name), ['Conta 6']); ok.deepEqual(C.contasPara(db, e, 'B').map(c => c.name), ['Conta 4']); equilibrado(db);
    /* um banco ou um código escrito à mão também trazem a sua classe */
    const f = ex('base', { t: 'entities', row: { name: 'Outra', tipo, plano: 'nada' } }).id, cl = () => C.planoDe(db, f).filter(c => c.code.length === 1).map(c => c.code).join('');
    ex('base', { t: 'accounts', row: { name: 'Banco', entity: f, tipo: 'dinheiro', opening: 100, opening_date: '2026-01-01' } }); ok.equal(cl(), '15'); ex('conta', { entity: f, classe: '6', code: '621', name: 'Luz' }); ok.equal(cl(), '156');
    ex('importarPlano', { entity: f, modo: 'juntar', contas: [{ code: '721', name: 'Serviços' }] }); ok.ok(cl().includes('7')); equilibrado(db);
  }
});
test('os bancos ficam na conta certa: nunca dentro de uma criada para outra coisa, e mudam de classe com o tipo', () => {
  const din = { opening: 100, opening_date: '2026-01-01' };
  for (const tipo of ['pessoal', 'snc']) for (const plano of ['nada', 'base']) {
    const { db, ex } = novo(), e = ex('base', { t: 'entities', row: { name: 'Nova', tipo, plano } }).id, conta = a => db.get('plano', [...C.dinheiro(db)].find(x => x[1] === a)[0]), mae = a => C.maeDe(db, e, conta(a).code).name, cria = (name, t) => ex('base', { t: 'accounts', row: { ...din, name, entity: e, tipo: t } }).id;
    if (plano === 'nada') for (const k of '1122') ex('conta', { entity: e, classe: k, name: 'Outra ' + C.planoDe(db, e).length });
    const a = cria('Banco', 'dinheiro'), b = cria('Primo', 'pessoa'); ok.ok(!/^Outra/.test(mae(a)) && !/^Outra/.test(mae(b))); ok.equal(conta(a).code[0], '1'); ok.equal(conta(b).code[0], '2'); const c = cria('Banco 2', 'dinheiro'); ok.equal(mae(c), mae(a));
    ex('movimento', { type: 'D', date: '2026-05-01', entity: e, account: a, conta: ex('conta', { entity: e, classe: '6', name: 'Gasto novo' }).id, desc: 'x', amount: 30 }); const B = JSON.stringify(C.balanco(db, '2026-12-30')[e].total), id = conta(a).id;
    ex('conta', { id, entity: e, name: 'Banco', code: conta(a).code, din: { ...din, tipo: 'pessoa' } }); ok.equal(conta(a).id, id); ok.equal(mae(a), mae(b));
    ex('base', { t: 'accounts', row: { ...din, id: a, name: 'Banco', entity: e, tipo: 'dinheiro' } }); ok.equal(conta(a).id, id); ok.equal(mae(a), mae(c)); ok.equal(JSON.stringify(C.balanco(db, '2026-12-30')[e].total), B); equilibrado(db); ok.deepEqual(C.balancete(db, e, '2026-01-01', '2026-12-31').fora, []);
  }
});
test('o modelo CSV aceita as categorias do SNC, e as listas antigas só com o tipo', () => {
  const { db, ex } = novo(), e = ex('base', { t: 'entities', row: { name: 'Nova', tipo: 'pessoal', plano: 'nada' } }).id, le = t => C.lerContas(C.tabela(t), '2026-12-30'), cab = 'Categoria;Tipo;Nome;Dentro de;Código;Saldo inicial\n', P = n => C.planoDe(db, e).find(c => c.name === n);
  const L = le(cab + '6 - Gastos;;Luz\n6;;Ração;Animais\nrendimentos;;Aulas\n4;;Bicicleta\n5 - Capital;;Poupado\n3;;Loja\n8;;Apuramento\n1;;Vales\n1;Banco;Conta;;;10\n2;Pessoa;Primo'); ex('contasCsv', { entity: e, contas: L });
  for (const [n, k] of Object.entries({ Luz: 6, Ração: 6, Aulas: 7, Bicicleta: 4, Poupado: 5, Loja: 3, Apuramento: 8, Vales: 1, Conta: 1, Primo: 2 })) ok.equal(P(n).code[0], String(k), n); ok.equal(C.maeDe(db, e, P('Ração').code).name, 'Animais'); ok.equal(C.maeDe(db, e, P('Conta').code).name, 'Contas bancárias');
  ok.equal(C.balanco(db, '2026-12-30')[e].din, 1000); equilibrado(db); ok.equal(ex('contasCsv', { entity: e, contas: L }).n, 0);
  for (const [t, re] of [['9;;A', /Linha 2.*categoria/], [';;A', /Linha 2.*falta a categoria/], ['6;Banco;A', /Linha 2.*categoria 1/], ['1;;A;;;10', /saldo inicial/]]) ok.throws(() => le(cab + t), re);
});
test('uma operação que falha não deixa nada a meio', () => {
  const { db, ex } = novo(), antes = JSON.stringify(db.dump());
  ok.throws(() => ex('conta', { entity: 1, code: '5111', name: 'X', din: { tipo: 'dinheiro', opening: 0, opening_date: 'x' } })); ok.throws(() => ex('base', { t: 'categories', row: { name: 'X', type: 'D' } }));
  ok.throws(() => ex('compra', { kind: 'bem', desc: 'X', conta: ct(db, 435), amount: 10.5, entity: 1, account: 1, date: '2026-10-05' })); ok.throws(() => ex('constructor', {}));
  ok.equal(JSON.stringify(db.dump()), antes);
});
test('valores e extratos portugueses', () => {
  for (const [s, v] of [['1.234,56', 123456], ['-12,5', -1250], ['1,234.56', 123456], ['1.200', 120000], ['12.50', 1250], ['1200', 120000], ['abc', null], ['0,1 €', 10], ['5.000,00-', -500000]]) ok.equal(C.valor(s), v, s);
  const l = C.lerCsv('Extrato;;;\nConta;PT50;;\nData mov.;Data valor;Descrição;Montante;Saldo\n05-10-2026;05-10-2026;"COMPRA; LOJA";-12,50;100,00\n06/10/2026;;TRF CLIENTE;1.500,00;1.600,00\n');
  ok.deepEqual(l, [{ date: '2026-10-05', desc: 'COMPRA; LOJA', amount: -1250 }, { date: '2026-10-06', desc: 'TRF CLIENTE', amount: 150000 }]);
  ok.deepEqual(C.lerCsv('Data;Descritivo;Débito;Crédito\n2026-10-05;A;12,50;\n2026-10-05;B;;3,00').map(x => x.amount), [-1250, 300]);
  ok.equal(C.lerCsv('nada\naqui'), null);
});
test('importar: não duplica, aprende a conta e liquida pendentes', () => {
  const { db, ex } = novo(), sup = ct(db, 621, 3);
  ex('movimento', { type: 'D', date: '2026-09-01', entity: 3, account: 3, conta: sup, desc: 'CONTINENTE LISBOA 123', amount: 999 });
  const p = ex('movimento', { type: 'D', date: '2026-10-01', entity: 3, conta: ct(db, 642, 3), desc: 'Escola', amount: 24000 });
  const L = [{ date: '2026-10-05', desc: 'CONTINENTE LISBOA 77', amount: -3000 }, { date: '2026-10-05', desc: 'CAFE', amount: -100 }, { date: '2026-10-05', desc: 'CAFE', amount: -100 }, { date: '2026-10-06', desc: 'DD ESCOLA', amount: -24000 }];
  const R = C.propor(db, 3, L); ok.equal(R[0].conta, sup); ok.equal(db.get('plano', R[1].conta).name, 'Por classificar'); ok.equal(R[3].estado, 'pagamento');
  ok.equal(ex('importar', { account: 3, rows: R }).n, 4); ok.equal(db.get('moves', p.id).paid, '2026-10-06');
  ok.ok(C.propor(db, 3, L).every(r => r.estado === 'importado')); ok.equal(ex('importar', { account: 3, rows: R }).n, 0); equilibrado(db);
});
test('demonstração equilibrada em qualquer dia, consolidado = soma', () => {
  for (const h of ['2026-12-30', '2027-01-01', '2027-02-28', '2028-02-29', '2027-07-15']) {
    const db = new C.Repo(C.demo(h)); equilibrado(db); const B = C.balanco(db, h);
    let t = 0; for (const e in B) t += B[e].dividas; ok.equal(t, 0);
    for (const e in B) { const L = C.lancamentos(db, h).filter(x => x.e == e && /^(capital|inc|exp|dividendos)/.test(x.a)).reduce((s, x) => s - x.v, 0); ok.equal(B[e].total, L); }
    for (const e in B) for (const c in B[e].contas) ok.ok(B[e].contas[c] > 0, h + ' conta ' + c + ' ' + B[e].contas[c]);
  }
});
