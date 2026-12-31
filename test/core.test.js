const test = require('node:test'), ok = require('node:assert/strict'), C = require('../app/public/core.js');
const novo = () => { const db = new C.Repo(C.inicial('2026-12-30')); return { db, ex: (o, a) => C.executar(db, o, a).r }; };
const cat = (db, n, t = 'D') => db.all('categories').find(c => c.name === n && c.type === t).id;
const equilibrado = db => { const s = {}; for (const x of C.lancamentos(db)) { const k = x.src + '/' + x.e; s[k] = (s[k] || 0) + x.v; } for (const k in s) ok.equal(s[k], 0, k); };

test('PC da empresa pago por mim cria dívida de 1.200 e o reembolso salda-a', () => {
  const { db, ex } = novo();
  ex('compra', { kind: 'bem', desc: 'PC', amount: 120000, entity: 1, account: 2, date: '2026-10-05', life: 0, place: 2 });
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
  ex('movimento', { type: 'R', date: '2026-10-01', entity: 1, account: 1, category: cat(db, 'Clientes', 'R'), desc: 'F', amount: 123000, iva: 23000 });
  ex('compra', { kind: 'bem', desc: 'PC', asset_kind: 'Informática', amount: 61500, iva: 11500, entity: 1, account: 2, date: '2026-10-05' });
  ex('compra', { kind: 'despesa', desc: 'x', amount: 12300, iva: 2300, entity: 2, account: 2, category: 1, date: '2026-10-05' });
  let B = C.balanco(db, '2026-12-30'); ok.equal(B[1].bens, 50000); ok.equal(B[1].estado, -11500); ok.deepEqual(C.dividas(db, B), [{ de: 1, a: 2, valor: 61500 }]); ok.equal(C.resultado(db, '2026-01-01', '2026-12-31', 2).exp, 12300);
  ok.equal(C.impostos(db, 1, '2026', '2026-12-30').falta.iva, 11500); ex('movimento', { type: 'I', entity: 1, account: 1, date: '2026-11-25', amount: 11500 }); ok.equal(C.balanco(db, '2026-12-30')[1].estado, 0); equilibrado(db);
});
test('plano: importar o do contabilista mantém as ligações, balancete e extrato batem certo', () => {
  const { db, ex } = novo(), m = ex('movimento', { type: 'D', date: '2026-10-01', entity: 1, account: 1, category: cat(db, 'Material de escritório'), desc: 'Papel', amount: 5000 });
  let b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); const l = c => b.linhas.find(x => x.code === c);
  ok.equal(l('6233').deb, 5000); ok.equal(l('6').saldo, 5000); ok.equal(l('12').cre, 5000); ok.equal(b.total.saldo, 0); ok.equal(b.fora.length, 0);
  const csv = 'Código;Descrição;Tipo\n12;Depósitos à ordem;R\n1201;Banco X;M\n6233;Material de escritório;R\n62331;Papelaria;M\n6241;Eletricidade;M\n688;Outros;M\n';
  const P = C.lerPlano(C.tabela(csv)); ok.equal(P.length, 6); const r = ex('importarPlano', { entity: 1, contas: P, modo: 'substituir' }); ok.equal(r.n, 6); ok.ok(r.rever > 0);
  b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); ok.equal(l('62331').deb, 5000); ok.equal(l('1201').cre, 5000); ok.equal(b.total.saldo, 0);
  const x = C.extrato(db, 1, l('6233').id, '2026-10-01', '2026-10-31'); ok.equal(x.linhas[0].desc, 'Papel'); ok.equal(x.final, 5000);
  ok.throws(() => ex('ligar', { entity: 1, key: 'din:1', conta: db.all('plano').find(c => c.entity === 1 && c.code === '12').id }), /subcontas/); ok.throws(() => ex('ligar', { entity: 1, key: 'din:1', conta: db.all('plano').find(c => c.entity === 2).id }), /outra entidade/);
  ex('movimento', { id: m.id, date: m.date, desc: 'Papel', amount: 5000, entity: 1, account: 1, category: m.category, conta: l('62331') && db.all('plano').find(c => c.entity === 1 && c.code === '6241').id }); b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); ok.equal(l('6241').deb, 5000);
  ex('conta', { entity: 1, code: '62411', name: 'Loja' }); b = C.balancete(db, 1, '2026-10-01', '2026-10-31'); ok.ok(!l('62411')); ok.equal(l('62419').deb, 5000);
  b = C.balancete(db, 1, '2027-01-01', '2027-01-31'); ok.ok(!l('6')); ok.equal(b.total.saldo, 0);
  ok.deepEqual(C.lerPlano(C.tabela('6241 Eletricidade\n6242 - Combustíveis')).map(c => c.name), ['Eletricidade', 'Combustíveis']); ok.throws(() => ex('conta', { entity: 1, code: 'a b', name: 'x' }));
});
test('trocar o plano não inventa ligações: o que não tem conta próxima fica por ligar', () => {
  const { db, ex } = novo(); ex('importarPlano', { entity: 1, contas: [{ code: '12', name: 'B' }, { code: '6241', name: 'Eletricidade' }], modo: 'substituir' });
  ok.equal(C.resolver(db, 1)('exp:' + cat(db, 'Casa')), null); ok.ok(C.resolver(db, 1)('exp:' + cat(db, 'Água, luz e internet'))); ok.ok(C.rever(db, 1) > 10); ok.equal(C.rever(db, 2), 0);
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
  const m = ex('manual', { entity: 1, date: '2026-10-05', desc: 'Juros', linhas: L('691', '12') }); let B = C.balanco(db, '2026-12-30');
  ok.equal(B[1].din, -10000); ok.equal(B[1].contas[1], -10000); const R = C.resultado(db, '2026-01-01', '2026-12-31', 1); ok.equal(R.exp, 10000); ok.equal(C.nomeChave(db, Object.keys(R.cat)[0]), '691 Juros suportados');
  let b = C.balancete(db, 1, '2026-01-01', '2026-12-31'); ok.equal(b.linhas.find(x => x.code === '691').saldo, 10000); ok.equal(b.total.saldo, 0); equilibrado(db);
  ex('manual', { entity: 1, date: '2026-10-05', desc: 'Capital', linhas: [{ conta: c('12'), deb: 500000 }, { conta: c('51'), cre: 500000 }] }); ex('manual', { entity: 1, date: '2026-10-05', desc: 'IVA', linhas: L('2432', '221', 2300) }); ex('manual', { entity: 1, date: '2026-10-05', desc: 'X', linhas: L('434', '278', 100) });
  B = C.balanco(db, '2026-12-30'); ok.equal(B[1].din, 490000); ok.equal(B[1].estado, 2300); ok.equal(B[1].pagar, -2300); ok.equal(B[1].bens, 100); ok.equal(B[1].outros, -100); ok.equal(B[1].total, 490000); ok.deepEqual(C.dividas(db, B), []);
  ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: [{ conta: c('691'), deb: 100 }, { conta: c('12'), cre: 99 }] }), /0,01/); ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: L('62', '12') }), /subcontas/); ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: [{ conta: c('11', 2), deb: 1 }, { conta: c('12'), cre: 1 }] }), /Linha 1/); ok.throws(() => ex('manual', { entity: 1, date: '2026-10-05', desc: 'x', linhas: [{ conta: c('691'), deb: 1, cre: 1 }, { conta: c('12'), cre: 1 }] }), /só um/);
  ok.throws(() => ex('apagar', { t: 'accounts', id: 1 }), /em uso/); ok.throws(() => ex('apagar', { t: 'plano', id: c('691') }), /ligada/); ok.equal(C.propor(db, 1, [{ date: '2026-10-05', desc: 'J', amount: -10000 }])[0].estado, 'repetido');
  ex('importarPlano', { entity: 1, modo: 'substituir', contas: [{ code: '12', name: 'DO' }, { code: '1201', name: 'B' }, { code: '51', name: 'Cap' }, { code: '6911', name: 'Juros' }] });
  b = C.balancete(db, 1, '2026-01-01', '2026-12-31'); ok.equal(b.total.saldo, 0); ok.deepEqual(b.fora, []); ok.equal(b.linhas.find(x => x.code === '6911').saldo, 10000); ok.equal(b.linhas.find(x => x.code === '1201').saldo, 490000); ok.equal(C.balanco(db, '2026-12-30')[1].din, 490000);
  ok.equal(C.balancete(db, 1, '2027-01-01', '2027-01-31').total.saldo, 0); ex('apagar', { t: 'manuais', id: m.id }); equilibrado(db);
});
test('documento da compra mostra contas, IVA e a outra entidade', () => {
  const { db, ex } = novo(), m = ex('compra', { kind: 'despesa', desc: 'Papel', amount: 12300, iva: 2300, entity: 1, account: 1, category: cat(db, 'Material de escritório'), date: '2026-10-05' });
  const D = C.documentos(db, x => x.src === 'moves:' + m.id); ok.deepEqual(D[0].linhas.map(l => [l.code, l.v]), [['6233', 10000], ['2432', 2300], ['12', -12300]]); ok.equal(D[0].total, 12300);
  const n = ex('compra', { kind: 'bem', desc: 'PC', asset_kind: 'Informática', amount: 120000, entity: 1, account: 2, date: '2026-10-05', life: 3 }); const P = C.documentos(db, x => x.src === 'moves:' + n.id); ok.equal(P.length, 2); for (const d of P) ok.equal(d.linhas.reduce((t, l) => t + l.v, 0), 0);
});
test('criar categoria e banco já com a conta do plano', () => {
  const { db, ex } = novo(), c = (n, e) => db.all('plano').find(x => x.entity === e && x.code === n)?.id;
  const k = ex('base', { t: 'categories', row: { name: 'Formação', type: 'D' }, ligar: { 1: c('638', 1), 2: null, 3: { code: '643', name: 'Cursos' } } }); ok.equal(C.resolver(db, 1)('exp:' + k.id), c('638', 1)); ok.equal(C.resolver(db, 3)('exp:' + k.id), c('643', 3)); ok.equal(C.resolver(db, 2)('exp:' + k.id), null);
  const b = ex('base', { t: 'accounts', row: { name: 'Banco 2', entity: 1, opening: 0, opening_date: '2026-01-01' }, ligar: { 1: { code: '1202', name: 'Banco 2' } } }); ok.equal(C.resolver(db, 1)('din:' + b.id), c('1202', 1)); ok.equal(C.resolver(db, 1)('din:1'), c('1299', 1)); ok.equal(C.rever(db, 1), 0);
  const antes = db.all('categories').length; ok.throws(() => ex('base', { t: 'categories', row: { name: 'Má', type: 'D' }, ligar: { 1: c('62', 1) } }), /subcontas/); ok.equal(db.all('categories').length, antes);
});
test('gerente na 631 e 2311, empregado na 632 e 2312, e o painel mostra a dívida', () => {
  const { db, ex } = novo(), sal = { entity: 1, month: '2026-11', gross: 100000, ss: 11000, irs: 10000, sse: 23750 }, g = ex('base', { t: 'people', row: { name: 'G', entity: 3, cargo: 'gerente' } }).id;
  const a = ex('salario', { ...sal, person: 1 }), b = ex('salario', { ...sal, person: g }), cod = id => C.documentos(db, x => x.src === 'payroll:' + id && x.e === 1).map(d => d.linhas.map(l => l.code + ':' + l.v));
  ok.deepEqual(cod(a.id), [['632:100000', '635:23750', '2312:-79000', '242:-10000', '245:-34750']]); ok.deepEqual(cod(b.id), [['631:100000', '635:23750', '2311:-79000', '242:-10000', '245:-34750']]);
  ok.equal(C.dividas(db, C.balanco(db, '2026-12-30')).length, 2); ex('pagar', { t: 'payroll', id: b.id, parte: 'liquido', date: '2026-11-30', account: 1 });
  const B = C.balancete(db, 1, '2026-01-01', '2026-12-31'), l = c => B.linhas.find(x => x.code === c); ok.equal(l('2311').saldo, 0); ok.equal(l('2312').saldo, -79000); ok.ok(!l('278')); ok.deepEqual(B.fora, []); equilibrado(db);
});
test('planos já existentes ganham as contas de gerente sem mexer no resto', () => {
  const db = new C.Repo(C.demo('2026-12-30')); for (const m of db.all('mapa')) if (/_g$/.test(m.key)) db.del('mapa', m.id); for (const e of db.all('entities')) { const x = { ...e }; delete x.v; db.t.entities.set(e.id, x); }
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
  const m = ex('movimento', { type: 'D', date: '2026-10-01', entity: 3, category: cat(db, 'Casa'), desc: 'Obra', amount: 50000, due: '2026-11-01' });
  ok.equal(C.balanco(db, '2026-10-15')[3].pagar, -50000);
  ex('pagar', { t: 'moves', id: m.id, date: '2026-11-03', account: 1 });
  const B = C.balanco(db, '2026-12-30'); ok.equal(B[3].pagar, 0); ok.deepEqual(C.dividas(db, B), [{ de: 3, a: 1, valor: 50000 }]);
  ex('reabrir', { t: 'moves', id: m.id }); ok.equal(C.pendentes(db)[0].due, '2026-11-01'); equilibrado(db);
});
test('amortização, mudança de dono e venda fecham a zero', () => {
  const { db, ex } = novo();
  ex('compra', { kind: 'bem', desc: 'Carro', amount: 1000001, entity: 1, account: 1, date: '2025-01-15', life: 4 });
  const id = db.all('assets')[0].id; let b = C.bem(db, db.get('assets', id), '2025-12-31'); ok.equal(b.valor, 1000001 - Math.floor(1000001 / 4));
  ok.equal(C.balanco(db, '2025-12-31')[1].bens, b.valor);
  ex('mover', { id, date: '2026-01-31', owner: 2 }); let B = C.balanco(db, '2026-01-31');
  ok.equal(B[1].bens, 0); ok.equal(B[2].bens, C.bem(db, db.get('assets', id), '2026-01-31').valor);
  ex('vender', { id, date: '2026-06-30', amount: 700000, account: 3 }); B = C.balanco(db, '2026-12-30');
  ok.equal(B[2].bens, 0); ok.ok(C.dividas(db, B).some(d => d.de === 3 && d.a === 2 && d.valor === 700000)); equilibrado(db);
  ok.throws(() => ex('mover', { id, date: '2026-07-01', owner: 1 }), /vendido/);
});
test('consumíveis são despesas normais e os registos antigos ficam guardados', () => {
  const V = require('./v1-dados.json'), db = new C.Repo(V.dados), ex = (o, a) => C.executar(db, o, a).r; db.transacao(() => C.migrar(db));
  const velhos = () => JSON.stringify([db.all('items'), db.all('stock')]), antes = velhos(), g = C.resultado(db, '2026-01-01', '2026-12-31', 1).exp; ok.ok(db.all('stock').length);
  const m = ex('compra', { kind: 'consumivel', desc: 'Toner', qty: 5, amount: 10000, entity: 1, account: 1, category: cat(db, 'Material de escritório'), date: '2026-10-05' });
  ok.equal(m.type, 'D'); ok.equal(C.resultado(db, '2026-01-01', '2026-12-31', 1).exp, g + 10000); ok.equal(velhos(), antes);
  ok.throws(() => ex('stock', { item: 1, kind: 'saida', qty: 1, place: 1, date: '2026-10-08' })); ok.throws(() => ex('apagar', { t: 'items', id: 1 }), /Não se pode/); ok.equal(velhos(), antes); equilibrado(db);
});
test('uma despesa pode passar a bem sem perder nada do movimento', () => {
  const { db, ex } = novo(), H = '2026-12-30', desp = { kind: 'despesa', amount: 123000, iva: 23000, entity: 1, category: cat(db, 'Material de escritório'), date: '2026-10-05' };
  const m = ex('compra', { ...desp, desc: 'PC', account: 2, party: 'Loja', file: 'f1', note: 'nota' }); db.put('moves', { id: m.id, imp: 'banco:1' });
  const antes = db.get('moves', m.id), g = C.resultado(db, '2026-01-01', H, 1).exp, div = C.dividas(db, C.balanco(db, H));
  ex('tornarBem', { id: m.id, name: 'PC novo', asset_kind: 'Informática', life: 0, place: 2, user: 1, warranty: '2029-10-05', serial: 'X1' });
  const a = db.all('assets')[0], B = C.balanco(db, H); ok.deepEqual(db.get('moves', m.id), { ...antes, type: 'B', asset: a.id, category: null, conta: null });
  ok.equal(a.name, 'PC novo'); ok.equal(a.owner, 1); ok.equal(a.date, '2026-10-05'); ok.equal(a.serial, 'X1'); ok.equal(C.bem(db, a, H).custo, 100000);
  ok.equal(g, 100000); ok.equal(C.resultado(db, '2026-01-01', H, 1).exp, 0); ok.equal(B[1].bens, 100000); ok.deepEqual(C.dividas(db, B), div); equilibrado(db);
  ok.throws(() => ex('tornarBem', { id: m.id }), /Só uma despesa/); ex('vender', { id: a.id, date: '2026-12-01', amount: 50000, account: 1 }); equilibrado(db);
  /* por pagar continua por pagar; valores errados não deixam nada a meio */
  const p = ex('compra', { ...desp, desc: 'Mesa', account: null, due: '2027-01-10' }), foto = JSON.stringify(db.dump()); ok.throws(() => ex('tornarBem', { id: p.id, life: 101 }), /vida útil/); ok.equal(JSON.stringify(db.dump()), foto);
  ex('tornarBem', { id: p.id, life: 5 }); ok.equal(C.pendentes(db).find(x => x.id === p.id).due, '2027-01-10'); ok.equal(C.bem(db, db.all('assets')[1], H).name, 'Mesa'); ok.ok(C.bem(db, db.all('assets')[1], H).amort > 0); equilibrado(db);
});
test('transferências com a conta de bens passam a compra e venda de um bem', () => {
  const { db, ex } = novo(), H = '2026-12-30', cb = ex('base', { t: 'accounts', row: { name: 'Ativos', entity: 2, tipo: 'bens', opening: 0, opening_date: '2026-01-01' } }).id;
  const tr = o => ex('movimento', { type: 'T', account: 2, to: cb, amount: 10000, ...o }), tot = () => { const b = C.balanco(db, H)[2]; return [b.din, b.bens, b.total]; }, res = () => { const r = C.resultado(db, '2026-01-01', H, 2); return r.inc - r.exp; };
  const c = tr({ date: '2026-03-01', desc: 'Tapete' }), v = tr({ account: cb, to: 2, date: '2026-10-21', desc: 'Venda tapete', amount: 4000 }), normal = tr({ to: 1, date: '2026-03-02', nature: 'divida' }), dada = tr({ account: 1, date: '2026-03-03', nature: 'apoio' });
  db.put('moves', { id: c.id, imp: 'blue:1' }); const antes = tot(), r0 = res(), div = C.dividas(db, C.balanco(db, H));
  ok.throws(() => ex('tornarBem', { id: v.id }), /Só uma/); ok.throws(() => ex('tornarBem', { id: normal.id }), /Só uma/); ok.throws(() => ex('tornarBem', { id: dada.id }), /Só uma/); ok.throws(() => ex('tornarVenda', { id: c.id, asset: 1 }), /Só uma/);
  ex('tornarBem', { id: c.id, asset_kind: 'Outros', life: 0 }); const a = db.all('assets')[0], m = db.get('moves', c.id);
  ok.deepEqual([a.name, a.owner, a.date, m.type, m.entity, m.account, m.paid, m.to, m.imp], ['Tapete', 2, '2026-03-01', 'B', 2, 2, '2026-03-01', null, 'blue:1']); ok.equal(C.bem(db, a, '2026-10-01').valor, 10000);
  ok.deepEqual(tot(), antes); ok.equal(res(), r0); ok.deepEqual(C.dividas(db, C.balanco(db, H)), div); equilibrado(db);
  const outro = ex('bem', { name: 'Mesa', owner: 1, date: '2026-01-01', cost: 100 }), novoB = ex('bem', { name: 'Novo', owner: 2, date: '2026-12-01', cost: 0 });
  ok.throws(() => ex('tornarVenda', { id: v.id, asset: outro.id }), /outra entidade/); ok.throws(() => ex('tornarVenda', { id: v.id, asset: novoB.id }), /anterior/);
  /* a perda de 60 € aparece, e os bens deixam de ter o resto do tapete */
  ex('tornarVenda', { id: v.id, asset: a.id }); ok.equal(res(), r0 - 6000); ok.deepEqual(tot(), [antes[0], antes[1] - 6000, antes[2] - 6000]); ok.equal(C.bem(db, a, H).valor, 0); equilibrado(db);
  ok.deepEqual(C.balancete(db, 2, '2026-01-01', H).fora.map(x => x.key), ['din:' + cb]); /* só a conta deste teste, que não foi ligada ao plano */
  /* paga por outra entidade: a dívida que já existia mantém-se */
  const p = tr({ account: 1, date: '2026-04-01', nature: 'divida', desc: 'Sofá' }), d2 = C.dividas(db, C.balanco(db, H)); ex('tornarBem', { id: p.id }); ok.deepEqual(C.dividas(db, C.balanco(db, H)), d2); equilibrado(db);
});
test('tipos de bem: lista própria, cada um com a sua conta', () => {
  const { db, ex } = novo(), H = '2026-12-30', bem = (desc, asset_kind) => db.get('assets', ex('compra', { kind: 'bem', desc, asset_kind, amount: 10000, entity: 2, account: 2, date: '2026-10-05', life: 5 }).asset);
  const conta = id => C.documentos(db, x => x.src === 'moves:' + db.all('moves').find(m => m.asset === id).id)[0].linhas.find(l => l.v > 0).code;
  ok.throws(() => bem('Quadro', 'Decoração'), /Escolhe um tipo/); ok.equal(bem('Rato', 'informatica').kind, 'Informática'); ok.equal(bem('Coisa').kind, 'Outros');
  const t = ex('base', { t: 'tipos', row: { name: 'Decoração' }, ligar: { 2: { code: '3850', name: 'Decoração' } } }), q = bem('Quadro', 'Decoração'); ok.equal(conta(q.id), '3850'); ok.deepEqual(C.balancete(db, 2, '2026-01-01', H).fora, []);
  ok.throws(() => ex('base', { t: 'tipos', row: { name: 'decoracao' } }), /Já existe/); ok.throws(() => ex('base', { t: 'tipos', row: { id: t.id, name: 'Outros' } }), /Já existe/); ok.throws(() => ex('apagar', { t: 'tipos', id: t.id }), /em uso/);
  /* mudar o nome ou a conta leva atrás os bens já registados, sem mexer em valores */
  const B = JSON.stringify(C.balanco(db, H)), info = db.all('plano').find(c => c.entity === 2 && c.code === '33').id;
  ex('base', { t: 'tipos', row: { id: t.id, name: 'Arte' } }); ok.equal(db.get('assets', q.id).kind, 'Arte'); ok.equal(conta(q.id), '3850'); ok.ok(!db.all('mapa').some(m => m.key === 'bens:Decoração'));
  ex('base', { t: 'tipos', row: { id: t.id, name: 'Arte' }, ligar: { 1: null, 2: info, 3: null } }); ok.equal(conta(q.id), '33'); ok.equal(JSON.stringify(C.balanco(db, H)), B); equilibrado(db);
  ex('bem', { ...db.get('assets', q.id), kind: 'Outros' }); ex('apagar', { t: 'tipos', id: t.id }); ok.ok(!db.all('mapa').some(m => m.key === 'bens:Arte')); equilibrado(db);
});
test('dados da versão 3 ganham a lista de tipos sem mudar os bens', () => {
  const D = C.demo('2026-12-30'); delete D.tipos; D.entities = D.entities.map(e => ({ ...e, v: 3 })); D.assets = D.assets.map((a, i) => i ? a : { ...a, kind: 'informatica velha' });
  const db = new C.Repo(D), foto = () => JSON.stringify([C.TABELAS.filter(t => t !== 'tipos' && t !== 'entities').map(t => db.all(t)), C.balanco(db, '2026-12-30')]), antes = foto(); ok.equal(C.precisaMigrar(db), true); db.transacao(() => C.migrar(db));
  ok.equal(foto(), antes); for (const a of db.all('assets')) ok.ok(db.all('tipos').some(t => t.name === a.kind)); ok.equal(new Set(db.all('tipos').map(t => t.name)).size, db.all('tipos').length); ok.equal(C.migrar(db), false); equilibrado(db);
});
test('uma operação que falha não deixa nada a meio', () => {
  const { db, ex } = novo(), antes = JSON.stringify(db.dump());
  ok.throws(() => ex('base', { t: 'categories', row: { name: 'X', type: 'D' }, ligar: { 1: 99999 } }));
  ok.throws(() => ex('compra', { kind: 'bem', desc: 'X', amount: 10.5, entity: 1, account: 1, date: '2026-10-05' })); ok.throws(() => ex('constructor', {}));
  ok.equal(JSON.stringify(db.dump()), antes);
});
test('valores e extratos portugueses', () => {
  for (const [s, v] of [['1.234,56', 123456], ['-12,5', -1250], ['1,234.56', 123456], ['1.200', 120000], ['12.50', 1250], ['1200', 120000], ['abc', null], ['0,1 €', 10], ['5.000,00-', -500000]]) ok.equal(C.valor(s), v, s);
  const l = C.lerCsv('Extrato;;;\nConta;PT50;;\nData mov.;Data valor;Descrição;Montante;Saldo\n05-10-2026;05-10-2026;"COMPRA; LOJA";-12,50;100,00\n06/10/2026;;TRF CLIENTE;1.500,00;1.600,00\n');
  ok.deepEqual(l, [{ date: '2026-10-05', desc: 'COMPRA; LOJA', amount: -1250 }, { date: '2026-10-06', desc: 'TRF CLIENTE', amount: 150000 }]);
  ok.deepEqual(C.lerCsv('Data;Descritivo;Débito;Crédito\n2026-10-05;A;12,50;\n2026-10-05;B;;3,00').map(x => x.amount), [-1250, 300]);
  ok.equal(C.lerCsv('nada\naqui'), null);
});
test('importar: não duplica, aprende categorias e liquida pendentes', () => {
  const { db, ex } = novo(), sup = cat(db, 'Supermercado');
  ex('movimento', { type: 'D', date: '2026-09-01', entity: 3, account: 3, category: sup, desc: 'CONTINENTE LISBOA 123', amount: 999 });
  const p = ex('movimento', { type: 'D', date: '2026-10-01', entity: 3, category: 1, desc: 'Escola', amount: 24000 });
  const L = [{ date: '2026-10-05', desc: 'CONTINENTE LISBOA 77', amount: -3000 }, { date: '2026-10-05', desc: 'CAFE', amount: -100 }, { date: '2026-10-05', desc: 'CAFE', amount: -100 }, { date: '2026-10-06', desc: 'DD ESCOLA', amount: -24000 }];
  const R = C.propor(db, 3, L); ok.equal(R[0].category, sup); ok.equal(R[3].estado, 'pagamento');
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
