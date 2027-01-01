/* Motor de contas. Corre igual no servidor (Node) e no browser.
   Valores em cêntimos (inteiros). Datas em texto AAAA-MM-DD.
   Cada registo gera sozinho lançamentos de partida dobrada: ver lancamentos(). */
(function (root) {
  'use strict';
  /* 'items' e 'stock' eram os consumíveis; 'categories' e 'tipos' eram listas à parte do plano. A app deixou de os ter: ficam só para guardar os registos antigos. */
  const TABELAS = ['entities', 'accounts', 'categories', 'people', 'places', 'assets', 'moves', 'payroll', 'hours', 'items', 'stock', 'plano', 'mapa', 'ferias', 'feriados', 'manuais', 'tipos'];
  const NATUREZAS = {
    divida: 'Empréstimo ou reembolso', apoio: 'Contribuição (não é para devolver)', dividendo: 'Dividendos',
  };
  /* O que uma conta representa. Só 'dinheiro' é dinheiro. 'divida' é o que outra entidade (alvo) deve à dona da conta. */
  const TIPOS_CONTA = { dinheiro: 'Dinheiro ou banco', investimento: 'Investimento ou poupança', bens: 'Bens (valor total)', pessoa: 'A receber de uma pessoa', divida: 'Dívida de outra entidade' };
  class Erro extends Error {}
  const falha = m => { throw new Erro(m); };
  const taxa = v => +v >= 0 && +v <= 100 ? +v : falha('Percentagem inválida.');
  const eData = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) &&
    new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
  const data = (s, nome = 'Data') => eData(s) ? s : falha(nome + ' inválida.');
  const dataOpc = (s, nome) => s ? data(s, nome) : null;
  const inteiro = (n, nome = 'Valor', min = 1) =>
    Number.isSafeInteger(n) && n >= min && n < 1e13 ? n : falha(nome + (min > 0 ? ' tem de ser maior do que zero.' : ' inválido.'));
  const txt = (s, max = 200) => String(s ?? '').trim().slice(0, max);
  const obrig = (s, nome) => txt(s) || falha('Falta preencher: ' + nome + '.');
  const fimMes = m => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(a, b, 0)).toISOString().slice(0, 10); };
  const somaMes = (m, n) => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(a, b - 1 + n, 1)).toISOString().slice(0, 7); };

  const eMais = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  /* ---- Feriados e férias ----
     Os nacionais calculam-se sozinhos; na tabela 'feriados' ficam só os próprios e os nacionais ligados ou desligados à mão.
     p-2 = dois dias antes da Páscoa. O Carnaval não é obrigatório, por isso começa desligado. */
  const REGRAS = [['01-01', 'Ano Novo'], ['p-47', 'Carnaval', true], ['p-2', 'Sexta-feira Santa'], ['p0', 'Páscoa'], ['04-25', '25 de Abril'], ['05-01', 'Dia do Trabalhador'], ['p60', 'Corpo de Deus'], ['06-10', 'Dia de Portugal'], ['08-15', 'Assunção de Nossa Senhora'], ['10-05', 'Implantação da República'], ['11-01', 'Todos os Santos'], ['12-01', 'Restauração da Independência'], ['12-08', 'Imaculada Conceição'], ['12-25', 'Natal']];
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - c % 4) % 7, f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
    return `${ano}-${String(Math.floor(f / 31)).padStart(2, '0')}-${String(f % 31 + 1).padStart(2, '0')}`;
  }
  function listaFeriados(db, ano) {
    const R = db.all('feriados'), p = pascoa(+ano);
    const N = REGRAS.map(([regra, name, off]) => { const r = R.find(x => x.regra === regra); return { regra, name, off: r ? r.off : !!off, date: regra[0] === 'p' ? eMais(p, +regra.slice(1)) : ano + '-' + regra }; });
    const M = R.filter(x => !x.regra && (x.anual || x.date.startsWith(ano))).map(x => ({ id: x.id, name: x.name, anual: x.anual, off: false, date: ano + x.date.slice(4) })).filter(x => eData(x.date));
    return [...N, ...M].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  }
  const feriados = (db, ano) => Object.fromEntries(listaFeriados(db, ano).filter(f => !f.off).map(f => [f.date, f.name]));
  /* Dias que contam como férias: úteis, sem feriados. */
  function diasFerias(db, f) {
    const D = [], F = {}; for (let d = f.from; d <= f.to; d = eMais(d, 1)) { const s = new Date(d + 'T00:00:00Z').getUTCDay(), a = d.slice(0, 4); if (s && s < 6 && !(F[a] ||= feriados(db, a))[d]) D.push(d); } return D;
  }
  const feriasEm = (db, p, d) => db.all('ferias').find(f => f.person === p && f.from <= d && f.to >= d);
  function saldoFerias(db, p, ano, hoje, sem) {
    const x = db.get('people', p), r = { direito: x.direitos?.[ano] ?? x.ferias ?? 22, gozadas: 0, marcadas: 0 };
    for (const f of db.all('ferias')) if (f.person === p && f.id !== sem) for (const d of diasFerias(db, f)) if (d.startsWith(ano)) r[d <= hoje ? 'gozadas' : 'marcadas'] += f.meio ? .5 : 1;
    r.falta = r.direito - r.gozadas - r.marcadas; return r;
  }

  /* Repositório em memória. O servidor acrescenta a gravação em disco através de aoMudar. */
  class Repo {
    constructor(dados = {}) {
      this.t = {}; this.mud = []; this.max = {};
      for (const k of TABELAS) { this.t[k] = new Map((dados[k] || []).map(r => [r.id, r])); this.max[k] = (dados[k] || []).reduce((m, r) => Math.max(m, r.id), 0); }
    }
    all(t) { return [...this.t[t].values()]; }
    get(t, id) { return this.t[t].get(id); }
    ver(t, id, nome) { return this.t[t].get(id) || falha(nome + ' não encontrado(a).'); }
    put(t, r) {
      const antes = r.id ? this.t[t].get(r.id) : undefined;
      const novo = { ...antes, ...r, id: r.id || this.max[t] + 1 };
      this.t[t].set(novo.id, novo); this.max[t] = Math.max(this.max[t], novo.id); this.mud.push({ t, id: novo.id, row: novo, antes }); return novo;
    }
    del(t, id) { const antes = this.t[t].get(id); this.t[t].delete(id); this.mud.push({ t, id, row: null, antes }); }
    /* Tudo ou nada: se algo falhar, repõe o que estava. */
    transacao(fn, gravar) {
      this.mud = [];
      try { const r = fn(); if (gravar) gravar(this.mud); const m = this.mud; this.mud = []; return { r, mud: m.map(({ t, id, row }) => ({ t, id, row })) }; }
      catch (e) {
        for (const { t, id, antes } of this.mud.reverse()) antes ? this.t[t].set(id, antes) : this.t[t].delete(id);
        this.mud = []; throw e;
      }
    }
    dump() { return Object.fromEntries(TABELAS.map(k => [k, this.all(k)])); }
  }

  /* Conta do plano onde o bem está nessa data. Muda quando muda de dono, porque cada entidade tem o seu plano. */
  const contaEm = (a, d) => { let c = a.conta; for (const e of a.ev || []) if (e.owner && e.date <= d) c = e.conta; return c || null; };
  const donoEm = (a, d) => { let o = a.owner; for (const e of a.ev || []) if (e.owner && e.date <= d) o = e.owner; return o; };
  const ultimo = (a, campo, d) => { let v = a[campo]; for (const e of a.ev || []) if (e[campo] !== undefined && e.date <= d) v = e[campo]; return v; };
  const movBem = (db, id) => db.all('moves').find(m => m.type === 'B' && m.asset === id);
  const vendaBem = (db, id) => db.all('moves').find(m => m.type === 'V' && m.asset === id);
  /* Amortização linear, lançada no fim de cada mês, a começar no mês da compra. */
  const amortAte = (a, custo, d) => {
    if (!a.life) return 0;
    const n = a.life * 12, ini = a.date.slice(0, 7), m = d.slice(0, 7);
    let k = (+m.slice(0, 4) - +ini.slice(0, 4)) * 12 + (+m.slice(5) - +ini.slice(5));
    if (d >= fimMes(m)) k++;
    return Math.floor(custo * Math.min(n, Math.max(0, k)) / n);
  };
  /* O IVA que se deduz não faz parte do custo do bem. */
  const custoBem = (a, c) => c ? c.amount - (c.iva || 0) : a.cost || 0;
  function bem(db, a, d) {
    const c = movBem(db, a.id), v = vendaBem(db, a.id), custo = custoBem(a, c);
    const vendido = !!v && v.date <= d, am = amortAte(a, custo, vendido ? v.date : d);
    const conta = c && c.account ? db.get('accounts', c.account) : null;
    return { ...a, custo, amort: am, valor: vendido ? 0 : custo - am, dono: donoEm(a, d), conta: contaEm(a, d), local: ultimo(a, 'place', d), quem: ultimo(a, 'user', d),
      pagou: conta ? conta.entity : null, compra: c, venda: vendido ? v : null };
  }

  /* Parcelas do recibo. Os salários lançados na primeira versão não tinham IRS e SS separados: ficam em 'sep' até serem editados. */
  const antigo = p => p.irs === undefined;
  const recibo = p => antigo(p) ? { bruto: p.gross, irs: 0, ss: 0, sse: p.cost - p.gross, sep: p.cost - p.net, sse0: p.cost - p.gross } : { bruto: p.gross + p.sub, irs: p.irs, ss: p.ss, sse: p.sse, sep: 0, sse0: 0 };
  const partesEstado = p => antigo(p) ? [['sep', p.cost - p.net, 'tax']] : [['irs', p.irs, 'irs'], ['ss', p.ss + p.sse, 'ss']];
  const PARTE = { irs: 'IRS dos salários', ss: 'Segurança Social dos salários', sep: 'IRS e Segurança Social' };
  /* Todos os lançamentos até à data. v > 0 é débito, v < 0 é crédito. i = interno (elimina-se no consolidado).
     p = conta do plano escolhida à mão nesse movimento. m = ligação a usar no plano, quando não é a mesma do painel. */
  const kBem = (a, conta) => 'bens:' + (conta ? 'm' + conta : a.kind); /* o tipo só existe em dados por migrar */
  function lancamentos(db, ate = '9999-12-31') {
    const L = [], ent = id => db.get('accounts', id)?.entity, DV = new Map(db.all('accounts').filter(c => c.tipo === 'divida').map(c => ['din:' + c.id, c.alvo]));
    const l = (d, e, a, v, src, i, p, m) => {
      if (!v || d > ate) return; const q = DV.size && DV.get(a);
      if (!q) return L.push({ d, e, a, v, src, i: !!i, p: p || null, m: m || null });
      /* Conta que é uma dívida: passa para a conta corrente entre as duas entidades. Do lado de quem deve, a contrapartida é o saldo inicial. */
      const x = { d, src, i: false, p: null, m: null }; L.push({ ...x, e, a: 'ic:' + q, v }, { ...x, e: q, a: 'ic:' + e, v: -v }, { ...x, e: q, a: 'capital', v });
    };
    /* A entidade e paga v com a conta c. Se a conta for de outra entidade, nasce uma dívida entre as duas. */
    const paga = (d, e, c, v, src) => {
      const p = ent(c);
      if (p === e) return l(d, e, 'din:' + c, -v, src);
      l(d, e, 'ic:' + p, -v, src); l(d, p, 'ic:' + e, v, src); l(d, p, 'din:' + c, -v, src);
    };
    for (const c of db.all('accounts')) if (c.opening) { const s = 'accounts:' + c.id; l(c.opening_date, c.entity, 'din:' + c.id, c.opening, s); l(c.opening_date, c.entity, 'capital', -c.opening, s); }
    for (const m of db.all('moves')) {
      const s = 'moves:' + m.id, v = m.amount;
      if (m.type === 'D' || m.type === 'B' || m.type === 'R') {
        const sg = m.type === 'R' ? -1 : 1, aberto = m.type === 'R' ? 'receber' : 'pagar';
        const iva = m.iva || 0, as = m.type === 'B' && db.get('assets', m.asset), t = m.type === 'R' ? 'inc:' : 'exp:';
        if (as) l(m.date, m.entity, kBem(as, as.conta), sg * (v - iva), s, 0, as.conta);
        else l(m.date, m.entity, t + (m.conta ? 'm' + m.conta : m.category), sg * (v - iva), s, 0, m.conta);
        l(m.date, m.entity, m.type === 'R' ? 'estado:iva_l' : 'estado:iva_d', sg * iva, s);
        if (m.paid === m.date) paga(m.date, m.entity, m.account, sg * v, s);
        else { l(m.date, m.entity, aberto, -sg * v, s); if (m.paid) { l(m.paid, m.entity, aberto, sg * v, s); paga(m.paid, m.entity, m.account, sg * v, s); } }
      } else if (m.type === 'I') {
        const sg = m.recebe ? -1 : 1; l(m.date, m.entity, 'estado:iva', sg * v, s); paga(m.date, m.entity, m.account, sg * v, s);
      } else if (m.type === 'T') {
        const p = ent(m.account), q = ent(m.to);
        l(m.date, p, 'din:' + m.account, -v, s); l(m.date, q, 'din:' + m.to, v, s);
        if (p !== q) {
          if (m.nature === 'divida') { l(m.date, p, 'ic:' + q, v, s); l(m.date, q, 'ic:' + p, -v, s); }
          else { l(m.date, p, m.nature === 'dividendo' ? 'dividendos' : 'exp:' + m.nature, v, s, 1); l(m.date, q, 'inc:' + m.nature, -v, s, 1); }
        }
      }
    }
    for (const a of db.all('assets')) {
      const s = 'assets:' + a.id, c = movBem(db, a.id), vd = vendaBem(db, a.id), custo = custoBem(a, c), ka = 'amort'; let co = a.conta, kb = kBem(a, co);
      if (!c) { l(a.date, a.owner, kb, custo, s, 0, co); l(a.date, a.owner, 'capital', -custo, s); }
      const fim = vd && vd.date < ate ? vd.date : ate;
      if (a.life) for (let k = 0; k < a.life * 12; k++) {
        const d = fimMes(somaMes(a.date.slice(0, 7), k)); if (d > fim) break;
        const v = Math.floor(custo * (k + 1) / (a.life * 12)) - Math.floor(custo * k / (a.life * 12)), o = donoEm(a, d);
        l(d, o, 'exp:amort', v, 'amort:' + a.id); l(d, o, ka, -v, 'amort:' + a.id);
      }
      let o = a.owner;
      for (const e of a.ev || []) if (e.owner && e.owner !== o) {
        /* a amortização do próprio dia já fica no novo dono, por isso conta-se até à véspera */
        const vesp = eMais(e.date, -1), am = amortAte(a, custo, vesp);
        l(e.date, o, kb, -custo, s, 0, co); l(e.date, o, ka, am, s); l(e.date, o, 'ic:' + e.owner, custo - am, s);
        co = e.conta; kb = kBem(a, co);
        l(e.date, e.owner, kb, custo, s, 0, co); l(e.date, e.owner, ka, -am, s); l(e.date, e.owner, 'ic:' + o, am - custo, s);
        o = e.owner;
      }
      if (vd) {
        const am = amortAte(a, custo, vd.date), sv = 'moves:' + vd.id, dif = vd.amount - (custo - am);
        l(vd.date, o, kb, -custo, sv, 0, co); l(vd.date, o, ka, am, sv);
        if (vd.amount) paga(vd.date, o, vd.account, -vd.amount, sv);
        l(vd.date, o, dif > 0 ? 'inc:bens' : 'exp:bens', -dif, sv);
      }
    }
    for (const p of db.all('payroll')) {
      const s = 'payroll:' + p.id, d = fimMes(p.month), pes = db.get('people', p.person), q = pes?.entity && pes.entity !== p.entity ? pes.entity : null;
      const dev = q ? 'ic:' + q : 'ordenados', x = recibo(p), g = pes?.cargo === 'gerente' ? '_g' : '', po = 'ordenados' + g; /* o líquido passa sempre pela conta de remunerações a pagar */
      l(d, p.entity, 'exp:salarios' + g, x.bruto, s, q); l(d, p.entity, 'exp:encargos', x.sse, s); l(d, p.entity, dev, -p.net, s, 0, null, po);
      /* do lado de quem recebe: bruto como rendimento, IRS e Segurança Social como gasto */
      if (q) { l(d, q, 'inc:salarios', -x.bruto, s, 1); l(d, q, 'exp:irs', x.irs, s); l(d, q, 'exp:ss', x.ss, s); l(d, q, 'exp:descontos', x.sep - x.sse0, s); l(d, q, 'ic:' + p.entity, p.net, s); }
      if (p.paid) {
        l(p.paid, p.entity, dev, p.net, s, 0, null, po); l(p.paid, p.entity, 'din:' + p.account, -p.net, s);
        if (q) { l(p.paid, q, 'din:' + p.to, p.net, s); l(p.paid, q, 'ic:' + p.entity, -p.net, s); }
      }
      for (const [k, v, f] of partesEstado(p)) { l(d, p.entity, 'estado:' + k, -v, s); if (p[f + '_paid']) { l(p[f + '_paid'], p.entity, 'estado:' + k, v, s); paga(p[f + '_paid'], p.entity, p[f + '_account'], v, s); } }
    }
    /* Lançamentos manuais: a conta é a que se escolheu; aqui decide-se só em que parte do painel entra. */
    const M = db.all('manuais'); if (M.length) {
      const base = {}; for (const m of db.all('mapa')) if (!/^(din|ic|bens|exp|inc|capital|transitados|dividendos)/.test(m.key)) base[m.conta] ||= m.key;
      for (const m of M) for (const x of m.linhas) {
        const c = String(db.get('plano', x.conta)?.code || ''), k = c[0];
        l(m.date, m.entity, x.din ? 'din:' + x.din : k === '6' ? 'exp:m' + x.conta : k === '7' ? 'inc:m' + x.conta : k === '5' || k === '8' ? 'capital' : base[x.conta] || (k === '3' || k === '4' ? 'bens:m' + x.conta : 'outros'), x.v, 'manuais:' + m.id, 0, x.conta);
      }
    }
    return L;
  }

  const soma = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  /* Fotografia numa data, por entidade. */
  function balanco(db, ate, L = lancamentos(db, ate)) {
    const R = {};
    for (const e of db.all('entities')) R[e.id] = { din: 0, contas: {}, receber: 0, pagar: 0, estado: 0, ordenados: 0, bens: 0, inv: 0, pessoas: 0, outros: 0, ic: {}, dividas: 0, total: 0 };
    for (const x of L) {
      if (x.d > ate) continue;
      const r = R[x.e], [k, id] = x.a.split(':');
      if (k === 'din') { r[{ investimento: 'inv', bens: 'bens', pessoa: 'pessoas' }[db.get('accounts', +id)?.tipo] || 'din'] += x.v; soma(r.contas, id, x.v); }
      else if (k === 'ic') { soma(r.ic, id, x.v); r.dividas += x.v; }
      else if (k === 'bens' || k === 'amort') r.bens += x.v;
      else if (k in r && k !== 'total') r[k] += x.v;
      else continue;
      r.total += x.v;
    }
    return R;
  }
  /* Rendimentos e gastos entre duas datas. ent = '*' consolida e elimina o que é interno. */
  function resultado(db, de, ate, ent = '*', L = lancamentos(db, ate)) {
    const r = { inc: 0, exp: 0, cat: {}, mes: {} };
    for (const x of L) {
      if (x.d < de || x.d > ate || (ent === '*' ? x.i : x.e !== ent)) continue;
      const k = x.a.slice(0, 4); if (k !== 'inc:' && k !== 'exp:') continue;
      const v = k === 'inc:' ? -x.v : x.v, t = k.slice(0, 3), m = r.mes[x.d.slice(0, 7)] ||= { inc: 0, exp: 0 };
      r[t] += v; m[t] += v; soma(r.cat, x.a, v);
    }
    r.saldo = r.inc - r.exp; return r;
  }
  /* Quem deve a quem, já compensado. */
  function dividas(db, B) {
    const E = db.all('entities'), out = [];
    for (const a of E) for (const b of E) { const v = B[a.id].ic[b.id] || 0; if (v > 0) out.push({ de: b.id, a: a.id, valor: v }); }
    return out;
  }
  function pendentes(db) {
    const P = [];
    for (const m of db.all('moves')) if ('DRB'.includes(m.type) && !m.paid)
      P.push({ t: 'moves', id: m.id, parte: 'mov', sinal: m.type === 'R' ? 1 : -1, entity: m.entity, desc: m.desc, party: m.party, due: m.due || m.date, amount: m.amount });
    /* O Estado paga-se de uma vez por mês, por isso junta todas as pessoas numa só linha. */
    const G = {};
    for (const p of db.all('payroll')) {
      if (!p.paid && p.net) P.push({ t: 'payroll', id: p.id, ids: [p.id], parte: 'liquido', sinal: -1, entity: p.entity, desc: 'Salário de ' + (db.get('people', p.person)?.name || '?'), party: p.month, due: fimMes(p.month), amount: p.net });
      for (const [k, v, f] of partesEstado(p)) if (v && !p[f + '_paid']) {
        const g = G[[p.entity, p.month, k]] ||= { t: 'payroll', ids: [], parte: k, sinal: -1, entity: p.entity, desc: PARTE[k] + ' de ' + p.month.slice(5) + '/' + p.month.slice(0, 4), party: '', due: somaMes(p.month, 1) + '-20', amount: 0 };
        g.ids.push(p.id); g.id = g.ids[0]; g.amount += v;
      }
    }
    P.push(...Object.values(G));
    return P.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
  }

  const importados = db => new Set([...db.all('moves'), ...db.all('payroll')].flatMap(m => [m.imp, m.irs_imp, m.ss_imp, m.tax_imp]).filter(Boolean));
  /* ---- Plano de contas ----
     Cada entidade tem o seu. Uma despesa, um rendimento e um bem guardam a própria conta. Um banco é uma conta do plano com saldo inicial.
     O 'mapa' diz só de que conta é cada banco (din:) e em que conta caem os lançamentos automáticos (IVA, salários, desvalorização…). */
  const SNC = `1 Meios financeiros líquidos|11 Caixa|12 Depósitos à ordem|2 Contas a receber e a pagar|21 Clientes|211 Clientes c/c|22 Fornecedores|221 Fornecedores c/c|23 Pessoal|231 Remunerações a pagar|2311 Aos órgãos sociais|2312 Ao pessoal|24 Estado e outros entes públicos|241 Imposto sobre o rendimento|242 Retenção de impostos sobre rendimentos|243 Imposto sobre o valor acrescentado|2432 IVA dedutível|2433 IVA liquidado|2435 IVA apuramento|2436 IVA a pagar|2437 IVA a recuperar|245 Contribuições para a Segurança Social|27 Outras contas a receber e a pagar|278 Outros devedores e credores|3 Inventários e ativos biológicos|4 Investimentos|43 Ativos fixos tangíveis|433 Equipamento básico|434 Equipamento de transporte|435 Equipamento administrativo|437 Outros ativos fixos tangíveis|438 Depreciações acumuladas|5 Capital, reservas e resultados transitados|51 Capital|56 Resultados transitados|6 Gastos|61 Custo das mercadorias vendidas e das matérias consumidas|62 Fornecimentos e serviços externos|622 Serviços especializados|6221 Trabalhos especializados|6224 Honorários|6226 Conservação e reparação|623 Materiais|6231 Ferramentas e utensílios de desgaste rápido|6233 Material de escritório|624 Energia e fluidos|6241 Eletricidade|6242 Combustíveis|6243 Água|625 Deslocações, estadas e transportes|6251 Deslocações e estadas|626 Serviços diversos|6261 Rendas e alugueres|6262 Comunicação|6263 Seguros|6266 Despesas de representação|6268 Outros serviços|63 Gastos com o pessoal|631 Remunerações dos órgãos sociais|632 Remunerações do pessoal|635 Encargos sobre remunerações|638 Outros gastos com o pessoal|64 Gastos de depreciação e de amortização|642 Ativos fixos tangíveis|68 Outros gastos|681 Impostos|687 Gastos em investimentos não financeiros|6871 Alienações|688 Outros|69 Gastos de financiamento|691 Juros suportados|7 Rendimentos|71 Vendas|72 Prestações de serviços|78 Outros rendimentos|781 Rendimentos suplementares|787 Rendimentos em investimentos não financeiros|7871 Alienações|788 Outros|79 Juros, dividendos e outros rendimentos similares|791 Juros obtidos|8 Resultados`;
  /* As oito classes são as do SNC nos dois planos. No pessoal, só as contas de dentro têm nomes do dia a dia. */
  const PESSOAL = `1 Meios financeiros líquidos|11 Contas bancárias|12 Notas e moedas|2 Contas a receber e a pagar|21 A receber|22 A pagar|23 Contas entre nós|24 Estado|3 Inventários e ativos biológicos|4 Investimentos|41 Casa e terrenos|42 Veículos|43 Informática|44 Mobiliário e eletrodomésticos|48 Outros bens|49 Desvalorização acumulada|5 Capital, reservas e resultados transitados|51 Património inicial|56 Resultados de anos anteriores|6 Gastos|61 Casa|611 Habitação|612 Água, luz e internet|613 Seguros|62 Alimentação|621 Supermercado|622 Restaurantes|63 Carro e transportes|64 Saúde e educação|641 Saúde|642 Educação|65 Lazer e viagens|66 Impostos e descontos|661 IRS|662 Segurança Social|668 Outros impostos|67 Desvalorização de bens|68 Outros gastos|681 Contribuições dadas|682 Por classificar|687 Perdas na venda de bens|688 Outros|7 Rendimentos|71 Salários|72 Dividendos|73 Rendas|74 Juros e investimentos|75 Contribuições recebidas|78 Outros rendimentos|787 Ganhos na venda de bens|788 Outros|8 Resultados`;
  const FIXAS = {
    snc: { receber: 211, pagar: 221, ordenados: 2312, ordenados_g: 2311, 'estado:irs': 242, 'estado:ss': 245, 'estado:sep': 242, 'estado:iva_d': 2432, 'estado:iva_l': 2433, 'estado:iva': 2436, ic: 278, capital: 56, transitados: 56, dividendos: 56, bens: 437, 'bens:Informática': 435, 'bens:Mobiliário': 435, 'bens:Veículos': 434, 'bens:Ferramentas': 433, amort: 438,
      'exp:amort': 642, 'exp:salarios': 632, 'exp:salarios_g': 631, 'exp:encargos': 635, 'exp:bens': 6871, 'exp:apoio': 688, 'inc:bens': 7871, 'inc:apoio': 788, 'inc:dividendo': 788, 'inc:salarios': 788, 'exp:irs': 681, 'exp:ss': 681, 'exp:descontos': 681 },
    pessoal: { receber: 21, pagar: 22, ordenados: 22, ordenados_g: 22, 'estado:irs': 24, 'estado:ss': 24, 'estado:sep': 24, 'estado:iva_d': 24, 'estado:iva_l': 24, 'estado:iva': 24, ic: 23, capital: 51, transitados: 56, dividendos: 56, bens: 48, 'bens:Informática': 43, 'bens:Mobiliário': 44, 'bens:Eletrodomésticos': 44, 'bens:Veículos': 42, amort: 49,
      'exp:amort': 67, 'exp:salarios': 688, 'exp:salarios_g': 688, 'exp:encargos': 662, 'exp:bens': 687, 'exp:apoio': 681, 'inc:bens': 787, 'inc:apoio': 75, 'inc:dividendo': 72, 'inc:salarios': 71, 'exp:irs': 661, 'exp:ss': 662, 'exp:descontos': 668 },
  };
  const CATS = { /* categoria: [conta SNC, conta pessoal] */
    D: { 'Por classificar': [688, 682], Supermercado: [688, 621], Casa: [6261, 611], 'Água, luz e internet': [6241, 612], 'Carro e transportes': [6242, 63], Restaurantes: [6251, 622], Saúde: [638, 641], Educação: [638, 642], 'Lazer e viagens': [6266, 65], Seguros: [6263, 613], Impostos: [681, 668], 'Material de escritório': [6233, 688], 'Software e serviços': [6221, 688], Contabilidade: [6221, 688], Fornecedores: [61, 688], 'Outros gastos': [688, 688] },
    R: { 'Por classificar': [788, 788], Clientes: [72, 788], Rendas: [781, 73], 'Juros e investimentos': [791, 74], 'Outros rendimentos': [788, 788] },
  };
  const CLASSES = SNC.split('|').filter(l => l[1] === ' ').map(l => [l[0], l.slice(2)]);
  const codigo = s => { s = txt(s, 21); return /^[\dA-Za-z][\dA-Za-z.\-]{0,19}$/.test(s) ? s : falha('Código de conta inválido: ' + (s || 'em branco') + '.'); };
  const planoDe = (db, e) => db.all('plano').filter(c => c.entity === e).sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  /* Numa lista ordenada por código, uma conta tem subcontas se a seguinte começar pelo mesmo código. */
  const folhasDe = P => P.filter((c, i) => !P[i + 1]?.code.startsWith(c.code));
  const eFolha = (db, c) => !db.all('plano').some(x => x.entity === c.entity && x.id !== c.id && x.code.startsWith(c.code));
  /* Conta mais próxima de um código. Sem 'din', os bancos não contam, porque só recebem dinheiro. */
  function maisPerto(db, e, din, min = 3) {
    const B = din ? new Set() : dinheiro(db), F = folhasDe(planoDe(db, e)).filter(c => !B.has(c.id));
    return code => {
      if (!code) return null; const x = F.find(c => c.code === code) || F.find(c => c.code.startsWith(code)); if (x) return x;
      for (let n = code.length - 1; n >= min; n--) { const pre = code.slice(0, n), L = F.filter(c => c.code.startsWith(pre)); if (L.length) return L.at(-1); }
      return null;
    };
  }
  const rotulo = (db, c) => c ? (db.get('entities', c.entity)?.numeros ? c.code + ' ' : '') + c.name : '';
  /* Lançamento automático. As outras chaves do mapa são bancos ou restos das categorias e tipos de bem antigos. */
  const automatico = k => !/^(din:|bens|amort:|(exp|inc):\d)/.test(k);
  /* Que banco é cada conta do plano. */
  const dinheiro = db => new Map(db.all('mapa').filter(m => m.key.startsWith('din:')).map(m => [m.conta, +m.key.slice(4)]));
  /* Contas com movimentos, bens ou lançamentos automáticos. Os bancos ficam de fora. */
  const emUso = db => new Set([...db.all('mapa').filter(m => automatico(m.key)), ...db.all('moves'), ...db.all('assets').flatMap(a => [a, ...a.ev || []]), ...db.all('manuais').flatMap(m => m.linhas)].map(x => x.conta).filter(Boolean));
  /* Muda de conta tudo o que aponta para ela. */
  function troca(db, para) {
    for (const t of ['mapa', 'moves']) for (const m of db.all(t)) if (m.conta && para(m.conta) !== m.conta) db.put(t, { id: m.id, conta: para(m.conta) });
    const muda = x => x.conta ? { ...x, conta: para(x.conta) } : x, mudou = L => L.some(x => x.conta && para(x.conta) !== x.conta);
    for (const a of db.all('assets')) if (mudou([a, ...a.ev || []])) db.put('assets', { id: a.id, ...(a.conta ? { conta: para(a.conta) } : {}), ev: (a.ev || []).map(muda) });
    for (const m of db.all('manuais')) if (mudou(m.linhas)) db.put('manuais', { id: m.id, linhas: m.linhas.map(muda) });
  }
  const maeDe = (db, e, code) => planoDe(db, e).filter(c => c.code !== code && code.startsWith(c.code)).at(-1);
  /* Primeiro código livre dentro de uma conta. O 9 e o 99 ficam para o que já lá estava. */
  function codigoLivre(db, e, mae, dois) {
    const P = planoDe(db, e), T = [...Array(98)].map((_, i) => String(i + 1).padStart(2, '0')), L = [...(dois ? [] : '12345678'), ...T, ...[...Array(899)].map((_, i) => String(i + 100)), ...[...Array(899)].map((_, i) => '00' + (i + 100))].map(x => mae.code + x);
    return L.find(x => x.length <= 20 && !P.some(c => c.code.startsWith(x)) && maeDe(db, e, x)?.id === mae.id) || falha('Não há códigos livres dentro de ' + mae.name + '.');
  }
  /* Uma conta que passa a ter subcontas deixa de receber movimentos: o que lá estava passa para uma subconta geral. */
  function abreEspaco(db, mae, code) {
    if (!mae || !eFolha(db, mae) || !(emUso(db).has(mae.id) || dinheiro(db).has(mae.id))) return null;
    const gc = mae.code + '9'.repeat(code.length - mae.code.length); if (gc === code) falha('Usa outro código: ' + gc + ' fica para o que já está em ' + mae.code + '.');
    const g = db.put('plano', { entity: mae.entity, code: gc, name: mae.name + ' (geral)' }); troca(db, id => id === mae.id ? g.id : id); return g;
  }
  /* A conta com este código ou a mais próxima. Se não houver, cria-a. */
  function garante(db, e, code, name) {
    const x = maisPerto(db, e)(code); if (x) return x;
    const c = planoDe(db, e).find(c => c.code === code); if (c) return db.put('plano', { entity: e, code: c.code + '99', name: c.name + ' (geral)' });
    comRaiz(db, e, code); abreEspaco(db, maeDe(db, e, code), code); return db.put('plano', { entity: e, code, name: name || nomeBase(db, e, code) });
  }
  const snc = (db, e) => db.get('entities', e)?.tipo === 'snc', nomeBase = (db, e, code) => (snc(db, e) ? SNC : PESSOAL).split('|').find(l => l.startsWith(code + ' '))?.slice(code.length + 1) || 'Conta ' + code;
  /* Tudo o que aponta para uma conta que ganhou subcontas passa para uma delas. */
  function marcar(db, e) {
    const F = new Set(folhasDe(planoDe(db, e)).map(c => c.id)), B = dinheiro(db), feitas = new Map(), dele = maisPerto(db, e, true);
    troca(db, id => { const c = db.get('plano', id); if (!c || c.entity !== e || F.has(id)) return id; if (!feitas.has(id)) feitas.set(id, (B.has(id) ? dele(c.code) : garante(db, e, c.code)).id); return feitas.get(id); });
  }
  /* Cada banco ou caixa tem a sua própria conta no plano, com o mesmo nome. */
  const MAES = { snc: { dinheiro: 12, notas: 11, investimento: 12, bens: 437, pessoa: 278 }, pessoal: { dinheiro: 11, notas: 12, investimento: 13, bens: 48, pessoa: 21 } };
  const maeDin = (db, e, tipo, nome) => String(MAES[snc(db, e) ? 'snc' : 'pessoal'][tipo === 'dinheiro' && /dinheiro|caixa|cofre|carteira|notas|cash/.test(semAcento(nome)) ? 'notas' : tipo]);
  const nomeMae = (db, e, code) => code === '13' ? 'Investimentos e poupanças' : nomeBase(db, e, code);
  /* Conta onde ficam os bancos desse tipo. Numa entidade 'medida', o código pode ser de outra coisa: vale o nome, ou já lá haver um banco. */
  function maeBanco(db, e, tipo, nome) {
    const code = maeDin(db, e, tipo, nome), P = planoDe(db, e), c = P.find(x => x.code === code) || null; if (!medida(db, e)) return c; const B = dinheiro(db);
    return P.find(x => x.code[0] === code[0] && !B.has(x.id) && semAcento(x.name) === semAcento(nomeMae(db, e, code))) || (c && P.some(x => B.has(x.id) && maeDe(db, e, x.code)?.id === c.id) ? c : null);
  }
  function criaMae(db, e, tipo, nome, mais) {
    const m = maeBanco(db, e, tipo, nome); if (m) return m; const code = maeDin(db, e, tipo, nome), raiz = raizDe(db, e, code[0], mais);
    const x = !medida(db, e) || (!planoDe(db, e).some(c => c.code.startsWith(code)) && maeDe(db, e, code)?.id === raiz.id) ? code : codigoLivre(db, e, raiz, true);
    abreEspaco(db, maeDe(db, e, x), x); return db.put('plano', { entity: e, code: x, name: nomeMae(db, e, code), ...mais });
  }
  /* Um banco que passa a ser outra coisa, como uma dívida de uma pessoa, muda também de classe. Mantém a conta e os movimentos. */
  function mudaClasse(db, a, antes) {
    const c = a.tipo !== antes && a.tipo !== 'divida' && db.get('plano', db.all('mapa').find(m => m.key === 'din:' + a.id)?.conta); if (!c || !CLASSES.some(x => x[0] === c.code[0]) || maeDin(db, a.entity, a.tipo, a.name)[0] === c.code[0]) return;
    const mae = criaMae(db, a.entity, a.tipo, a.name), code = codigoLivre(db, a.entity, mae, true); abreEspaco(db, mae, code); db.put('plano', { id: c.id, code });
  }
  function proprias(db, e) {
    const liga = id => db.all('mapa').find(m => m.entity === e && m.key === 'din:' + id), D = () => db.all('accounts').filter(c => c.entity === e && c.tipo !== 'divida');
    const cria = (mae, c) => {
      const code = codigoLivre(db, e, mae, true), p = db.put('plano', { entity: e, code, name: c.name, ...(c.blue ? { blue: true } : {}) }); db.put('mapa', { id: liga(c.id)?.id, entity: e, key: 'din:' + c.id, conta: p.id, rever: false }); return p; };
    const separa = () => {
      const G = new Map(); for (const c of D()) { const p = liga(c.id)?.conta; if (p) G.set(p, [...G.get(p) || [], c]); }
      for (const [id, L] of G) {
        const p = db.get('plano', id), c = L[0];
        const outros = db.all('mapa').some(m => m.conta === id && automatico(m.key)) || db.all('moves').some(m => m.conta === id) || db.all('manuais').some(m => m.linhas.some(x => x.conta === id && x.din !== c.id)) || (c.tipo !== 'bens' && db.all('assets').some(a => [a, ...a.ev || []].some(x => x.conta === id)));
        if (L.length === 1 && !outros && (p.name === c.name || p.code.length > 2)) { if (p.name !== c.name) db.put('plano', { id, name: c.name }); continue; }
        for (const c of L) { const n = cria(p, c); for (const m of db.all('manuais')) if (m.linhas.some(x => x.conta === id && x.din === c.id)) db.put('manuais', { id: m.id, linhas: m.linhas.map(x => x.conta === id && x.din === c.id ? { ...x, conta: n.id } : x) }); }
        if (emUso(db).has(id)) { const g = db.put('plano', { entity: e, code: p.code + '99', name: p.name + ' (geral)' }); troca(db, x => x === id ? g.id : x); }
      }
    };
    separa(); const faltam = D().filter(c => !liga(c.id));
    for (const c of faltam) { const mae = criaMae(db, e, c.tipo, c.name, c.blue ? { blue: true } : {}); abreEspaco(db, mae, mae.code + '01'); cria(mae, c); }
    if (faltam.length) separa();
    for (const c of D()) { const p = db.get('plano', liga(c.id).conta); if (!!p.off !== !!c.off) db.put('plano', { id: p.id, off: !!c.off }); }
  }
  const arruma = (db, e) => { marcar(db, e); proprias(db, e); };
  /* ---- Entidades sem contas de origem ('medida') ----
     O plano é só o que a pessoa cria. Uma conta automática nasce quando um registo precisa dela. Procura-se pelo nome e nunca pelo código, que aqui pode ser de outra coisa. */
  const medida = (db, e) => !!db.get('entities', e)?.medida;
  const classeDe = (db, e, t) => t in TIPOS_CONTA ? maeDin(db, e, t, '')[0] : t === 'D' ? '6' : t === 'R' ? '7' : '4';
  const raizDe = (db, e, cl, mais) => planoDe(db, e).find(p => p.code === cl) || db.put('plano', { entity: e, code: cl, name: nomeBase(db, e, cl), ...mais });
  /* Nenhuma conta fica solta: a sua classe do SNC existe sempre. */
  const comRaiz = (db, e, code, mais) => { if (code.length > 1 && CLASSES.some(c => c[0] === code[0])) raizDe(db, e, code[0], mais); };
  function aMedida(db, e, code, name = nomeBase(db, e, code)) {
    const B = dinheiro(db), P = planoDe(db, e), L = P.filter(c => c.code[0] === code[0] && !B.has(c.id) && semAcento(c.name) === semAcento(name)), x = L.find(c => eFolha(db, c)); if (x) return x;
    if (L[0]) return db.put('plano', { entity: e, code: codigoLivre(db, e, L[0], true), name: name + ' (geral)' });
    const raiz = raizDe(db, e, code[0]), livre = !planoDe(db, e).some(c => c.code.startsWith(code)) && maeDe(db, e, code)?.id === raiz.id, c = livre ? code : codigoLivre(db, e, raiz, true); abreEspaco(db, raiz, c);
    return db.put('plano', { entity: e, code: c, name });
  }
  const contaFixa = (db, e, code, name) => medida(db, e) ? aMedida(db, e, code, name) : garante(db, e, code, name);
  function automaticas(db, e) {
    const U = new Set(), L = lancamentos(db).filter(x => x.e === e), ano = L.reduce((m, x) => x.d > m ? x.d : m, '').slice(0, 4);
    for (const x of L) { if (!x.p) U.add(x.m || x.a); if (deResultado(x.a) && x.d.slice(0, 4) < ano) U.add('transitados'); } return U;
  }
  function soUsadas(db) {
    for (const { id: e, tipo, medida: m } of db.all('entities')) {
      if (!m) continue; const M = new Set(db.all('mapa').filter(x => x.entity === e).map(x => x.key));
      for (const key of automaticas(db, e)) { const c = FIXAS[tipo][key.startsWith('ic:') ? 'ic' : key]; if (c && !M.has(key)) db.put('mapa', { entity: e, key, conta: aMedida(db, e, String(c)).id, rever: false }); }
    }
  }
  /* Todos os lançamentos automáticos têm uma conta. */
  function completa(db, e) {
    if (medida(db, e)) return;
    const M = new Set(db.all('mapa').filter(m => m.entity === e && db.get('plano', m.conta)).map(m => m.key));
    for (const [k, c] of Object.entries(FIXAS[snc(db, e) ? 'snc' : 'pessoal'])) if (!k.startsWith('bens')) for (const key of k === 'ic' ? db.all('entities').filter(x => x.id !== e).map(x => 'ic:' + x.id) : [k])
      if (!M.has(key)) db.put('mapa', { id: db.all('mapa').find(m => m.entity === e && m.key === key)?.id, entity: e, key, conta: garante(db, e, String(c)).id, rever: false });
  }
  /* Contas que fazem sentido numa despesa (D), num rendimento (R) ou num bem (B): as dessa classe e as que já se usaram para isso. */
  function contasPara(db, e, tipo, todas) {
    const P = planoDe(db, e), B = dinheiro(db), am = db.all('mapa').find(m => m.entity === e && m.key === 'amort')?.conta, cl = classeDe(db, e, tipo);
    const usadas = new Set(tipo === 'B' ? db.all('assets').flatMap(a => [a, ...a.ev || []]).map(x => x.conta) : db.all('moves').filter(m => m.type === tipo).map(m => m.conta));
    const X = FIXAS[snc(db, e) ? 'snc' : 'pessoal'], chs = ['exp:amort', 'exp:bens', 'inc:bens'], soApp = new Set(medida(db, e) ? db.all('mapa').filter(m => m.entity === e && chs.includes(m.key)).map(m => db.get('plano', m.conta)?.code) : chs.map(k => String(X[k]))); /* só a app lança aqui */
    return folhasDe(P).filter(c => { if (c.off && !todas) return false; const d = B.get(c.id); if (d) return tipo === 'B' && db.get('accounts', d)?.tipo === 'bens'; return usadas.has(c.id) || (c.code[0] === cl && !soApp.has(c.code) && !(tipo === 'B' && (c.id === am || /acumulad/i.test(c.name)))); });
  }
  /* A conta com o mesmo nome no plano de outra entidade. */
  const equivalente = (db, e, id, tipo) => { const n = db.get('plano', id)?.name; return (n && contasPara(db, e, tipo).find(c => semAcento(c.name) === semAcento(n))) || null; };
  const contaBem = (db, e, id) => { const L = contasPara(db, e, 'B', true), f = db.all('mapa').find(m => m.entity === e && m.key === 'bens')?.conta; return (equivalente(db, e, id, 'B') || L.find(c => c.id === f) || L.find(c => /^outros/i.test(c.name)) || L[0] || contaFixa(db, e, snc(db, e) ? '437' : '48')).id; };
  /* Onde fica o que ainda não se sabe o que é. */
  const semConta = (db, e, tipo) => contasPara(db, e, tipo, true).find(c => /por classificar/i.test(c.name)) || (medida(db, e) ? null : maisPerto(db, e)(tipo === 'R' ? '788' : snc(db, e) ? '688' : '682'));
  const semContaOuNova = (db, e, tipo) => (semConta(db, e, tipo) || contaFixa(db, e, tipo === 'R' ? '788' : snc(db, e) ? '688' : '682', 'Por classificar')).id;
  /* Lançamentos automáticos que se podem levar para outra conta. */
  function chaves(db, e) {
    const usadas = new Set(lancamentos(db).filter(x => x.e === e).flatMap(x => [x.a, x.m])), se = (...k) => k.filter(x => usadas.has(x)), E = db.get('entities', e);
    const gerentes = db.all('people').some(p => p.cargo === 'gerente'), recebe = db.all('people').some(p => p.entity === e);
    return [
      ['Salários e Estado', [...new Set(['exp:salarios', ...(gerentes ? ['exp:salarios_g'] : []), 'exp:encargos', 'ordenados', ...(gerentes ? ['ordenados_g'] : []), 'estado:irs', 'estado:ss', ...(E.iva ? ['estado:iva_d', 'estado:iva_l', 'estado:iva'] : []), ...(recebe ? ['inc:salarios', 'exp:irs', 'exp:ss'] : []), ...se('estado:sep', 'exp:descontos', 'inc:salarios', 'exp:irs', 'exp:ss')])]],
      ['Bens', ['amort', 'exp:amort', 'inc:bens', 'exp:bens']],
      ['Outras', ['receber', 'pagar', ...db.all('entities').filter(x => x.id !== e).map(x => 'ic:' + x.id), 'exp:apoio', 'inc:apoio', 'dividendos', 'inc:dividendo', 'capital', 'transitados']],
    ];
  }
  function nomeChave(db, k) {
    if (/^(exp|inc|bens):m\d/.test(k)) return rotulo(db, db.get('plano', +k.split(':m')[1])) || 'Lançamento manual';
    const [t, i] = k.split(':'), n = tb => db.get(tb, +i)?.name || '?';
    if (t === 'din') return n('accounts'); if (t === 'ic') return 'Conta corrente com ' + n('entities');
    if (t === 'bens') return 'Bens'; if (t === 'amort') return 'Desvalorização acumulada';
    return { outros: 'Outras contas', receber: 'Por receber', pagar: 'Por pagar', ordenados: 'Salários por pagar', ordenados_g: 'Salários de gerentes por pagar', 'exp:salarios_g': 'Salários brutos de gerentes', capital: 'Saldos iniciais', transitados: 'Resultados de anos anteriores', dividendos: 'Dividendos distribuídos',
      'estado:irs': 'IRS retido, a entregar', 'estado:ss': 'Segurança Social a entregar', 'estado:sep': 'IRS e Segurança Social por separar', 'estado:iva_d': 'IVA das compras', 'estado:iva_l': 'IVA das vendas', 'estado:iva': 'IVA pago ou recebido do Estado',
      'exp:salarios': 'Salários brutos', 'exp:encargos': 'Segurança Social de quem paga', 'exp:irs': 'IRS', 'exp:ss': 'Segurança Social', 'exp:descontos': 'Descontos do salário', 'exp:amort': 'Desvalorização de bens', 'exp:bens': 'Perda na venda ou abate de bens', 'exp:apoio': 'Contribuições dadas',
      'inc:salarios': 'Salário', 'inc:bens': 'Ganho na venda de bens', 'inc:apoio': 'Contribuições recebidas', 'inc:dividendo': 'Dividendos recebidos' }[k] || n('categories');
  }
  /* Diz em que conta do plano cai cada lançamento. Sem ligação devolve null. */
  function resolver(db, e) {
    const M = new Map(db.all('mapa').filter(m => m.entity === e).map(m => [m.key, m.conta]));
    return (a, p) => p || M.get(a) || (a.startsWith('bens:') ? M.get('bens') : null) || null;
  }
  const deResultado = a => /^(exp|inc):|^dividendos$/.test(a);
  /* Lançamentos de uma entidade já com a conta do plano. Os resultados de anos anteriores passam para uma só conta. */
  function noPlano(db, e, ate) {
    const ano = ate.slice(0, 4) + '-01-01', res = resolver(db, e);
    return lancamentos(db, ate).filter(x => x.e === e).map(x => { const velho = x.d < ano && deResultado(x.a), a = velho ? 'transitados' : x.m || x.a; return { ...x, a, conta: res(a, velho ? null : x.p) }; });
  }
  function balancete(db, e, de, ate) {
    const P = planoDe(db, e), S = new Map(), fora = {}, novo = () => ({ deb: 0, cre: 0, saldo: 0 }), T = novo();
    const junta = (r, x) => { if (x.d >= de) x.v > 0 ? r.deb += x.v : r.cre -= x.v; r.saldo += x.v; };
    for (const x of noPlano(db, e, ate)) { junta(T, x); if (x.conta) { if (!S.has(x.conta)) S.set(x.conta, novo()); junta(S.get(x.conta), x); } else junta(fora[x.a] ||= novo(), x); }
    const linhas = [], pilha = [];
    for (const c of P) {
      while (pilha.length && !c.code.startsWith(pilha.at(-1).code)) pilha.pop();
      const r = { id: c.id, code: c.code, name: c.name, nivel: pilha.length, folha: true, ...novo(), tem: false }, v = S.get(c.id);
      if (pilha.length) pilha.at(-1).folha = false; pilha.push(r); linhas.push(r);
      if (v) for (const q of pilha) { q.deb += v.deb; q.cre += v.cre; q.saldo += v.saldo; q.tem = true; }
    }
    return { linhas: linhas.filter(r => r.tem), fora: Object.entries(fora).map(([key, v]) => ({ key, name: nomeChave(db, key), ...v })), total: T };
  }
  function origem(db, x) {
    const [t, i] = x.src.split(':'), r = db.get(t === 'amort' ? 'assets' : t, +i); if (!r) return '';
    if (t === 'accounts') return 'Saldo inicial: ' + r.name; if (t === 'payroll') return 'Salário de ' + (db.get('people', r.person)?.name || '?') + ', ' + r.month.slice(5) + '/' + r.month.slice(0, 4);
    if (t === 'amort') return 'Desvalorização: ' + r.name; if (t === 'assets') return 'Bem: ' + r.name; return r.desc || 'Transferência';
  }
  /* Documentos contabilísticos: os lançamentos juntos por origem, data e entidade, já com a conta do plano. */
  function documentos(db, serve, ate) {
    const G = new Map(), res = {};
    for (const x of lancamentos(db, ate)) {
      if (!serve(x)) continue; const k = [x.src, x.d, x.e].join('|'), c = db.get('plano', (res[x.e] ||= resolver(db, x.e))(x.m || x.a, x.p));
      if (!G.has(k)) G.set(k, { k, src: x.src, d: x.d, e: x.e, desc: origem(db, x), linhas: [], total: 0 });
      const g = G.get(k); g.linhas.push({ v: x.v, code: c?.code || null, name: c ? c.name : nomeChave(db, x.m || x.a) }); if (x.v > 0) g.total += x.v;
    }
    for (const g of G.values()) g.linhas.sort((a, b) => (b.v > 0) - (a.v > 0));
    return [...G.values()].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
  }
  /* Movimentos de uma conta do plano (com as subcontas) ou de algo ainda sem conta. */
  function extrato(db, e, alvo, de, ate) {
    const c = typeof alvo === 'number' ? db.get('plano', alvo) : null, dentro = c && new Set(db.all('plano').filter(x => x.entity === e && x.code.startsWith(c.code)).map(x => x.id));
    const L = noPlano(db, e, ate).filter(x => c ? dentro.has(x.conta) : !x.conta && x.a === alvo).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); let ac = 0; const linhas = [];
    for (const x of L) { ac += x.v; if (x.d >= de) linhas.push({ d: x.d, v: x.v, ac, desc: origem(db, x), src: x.src }); }
    return { conta: c, inicial: ac - linhas.reduce((s, x) => s + x.v, 0), linhas, final: ac };
  }
  /* Impostos por mês: o que se reteve ou suportou, e o que ainda falta entregar ao Estado. */
  function impostos(db, e, ano, hoje) {
    const M = {}, m = k => M[k] ||= { irs: 0, ss: 0, sse: 0, ivaV: 0, ivaC: 0, sep: 0 };
    for (const p of db.all('payroll')) if (p.month.startsWith(ano)) {
      const x = recibo(p), dele = db.get('people', p.person)?.entity === e; if (p.entity !== e && !dele) continue;
      const r = m(p.month); r.irs += x.irs; r.ss += x.ss; if (p.entity === e) r.sse += antigo(p) ? 0 : x.sse; if (antigo(p)) r.sep += p.entity === e ? x.sep : p.gross - p.net;
    }
    const falta = { irs: 0, ss: 0, sep: 0, iva: 0 };
    for (const x of lancamentos(db, hoje)) if (x.e === e && x.a.startsWith('estado:')) { const k = x.a.slice(7); falta[k.startsWith('iva') ? 'iva' : k] -= x.v; }
    for (const x of db.all('moves')) if (x.entity === e && x.iva && x.date.startsWith(ano)) m(x.date.slice(0, 7))[x.type === 'R' ? 'ivaV' : 'ivaC'] += x.iva;
    return { meses: Object.entries(M).sort(([a], [b]) => a < b ? -1 : 1), falta };
  }
  /* Cria o plano de origem. Com 'so', fica só o que a app usa sozinha, para quem traz as suas contas. */
  function semear(db, e, tipo, so) {
    const usa = [...Object.values(FIXAS[tipo]), ...(tipo === 'snc' ? [11, 12, 688] : [11, 12, 682])].map(String);
    const id = {}; for (const l of (tipo === 'snc' ? SNC : PESSOAL).split('|')) { if (so && l[1] !== ' ' && !usa.some(c => c.startsWith(l.split(' ')[0]))) continue; const [, code, name] = l.match(/^(\S+) (.+)$/); id[code] = db.put('plano', { entity: e, code, name }).id; }
    const liga = (key, c) => c && db.put('mapa', { entity: e, key, conta: id[c], rever: false });
    for (const [k, c] of Object.entries(FIXAS[tipo])) if (k.startsWith('bens:') && !db.all('assets').length) continue; else if (k === 'ic') { for (const x of db.all('entities')) if (x.id !== e) liga('ic:' + x.id, c); } else liga(k, c);
    for (const c of db.all('categories')) liga((c.type === 'D' ? 'exp:' : 'inc:') + c.id, CATS[c.type][c.name]?.[tipo === 'snc' ? 0 : 1]);
  }
  /* Traz dados da primeira versão para esta. Não mexe em nenhum movimento. */
  const VERSAO = 6, precisaMigrar = db => db.all('entities').some(e => (e.v || 1) < VERSAO);
  function migrar(db) {
    if (!precisaMigrar(db)) return false;
    /* v6: cada entidade diz que plano de origem tem. Antes, a empresa era sempre a primeira. */
    for (const e of db.all('entities')) if (!e.tipo) db.put('entities', { id: e.id, tipo: e.id === 1 ? 'snc' : 'pessoal' });
    /* v2: contas próprias para gerentes, em planos que já existiam */
    if (db.all('plano').length) for (const e of db.all('entities')) {
      if (e.v >= 2) continue;
      const F = FIXAS[e.tipo], M = new Map(db.all('mapa').filter(m => m.entity === e.id).map(m => [m.key, m])), perto = maisPerto(db, e.id);
      for (const [k, de] of [['exp:salarios_g', 'exp:salarios'], ['ordenados_g', 'ordenados']]) if (!M.has(k)) { const c = perto(String(F[k])), conta = c?.id || M.get(de)?.conta; if (conta) db.put('mapa', { entity: e.id, key: k, conta, rever: c?.code !== String(F[k]) }); }
    } else for (const e of db.all('entities')) { if (e.iva === undefined) db.put('entities', { id: e.id, iva: e.tipo === 'snc' }); semear(db, e.id, e.tipo); }
    for (const p of db.all('people')) if (p.irs === undefined) { const ss = Math.round((p.gross || 0) * .11); db.put('people', { id: p.id, sub: 0, irs: p.net ? Math.max(0, p.gross - p.net - ss) : 0, tss: 11, tsse: 23.75, dia: 8 }); }
    /* v3: as contas passam a ter tipo */
    for (const c of db.all('accounts')) if (!c.tipo) db.put('accounts', { id: c.id, tipo: 'dinheiro' });
    /* v5: as categorias, os tipos de bem e as ligações dão lugar às contas do plano. Cada movimento e cada bem fica com a conta em que já caía. */
    for (const { id: e, v } of db.all('entities')) {
      if (v >= 5) continue;
      completa(db, e); const M = new Map(db.all('mapa').filter(m => m.entity === e).map(m => [m.key, m.conta])), pc = {};
      const doBem = k => M.get('bens:' + k) || M.get('bens') || contaBem(db, e);
      for (const m of db.all('moves')) if (m.entity === e && 'DR'.includes(m.type) && !m.conta) db.put('moves', { id: m.id, conta: M.get((m.type === 'R' ? 'inc:' : 'exp:') + m.category) || (pc[m.type] ||= semContaOuNova(db, e, m.type)) });
      for (const a of db.all('assets')) {
        const x = {}; if (a.owner === e && !a.conta) x.conta = doBem(a.kind);
        if ((a.ev || []).some(y => y.owner === e && !y.conta)) x.ev = a.ev.map(y => y.owner === e && !y.conta ? { ...y, conta: doBem(a.kind) } : y);
        if (x.conta || x.ev) db.put('assets', { id: a.id, ...x });
      }
      arruma(db, e); db.put('entities', { id: e, numeros: snc(db, e) });
    }
    for (const e of db.all('entities')) db.put('entities', { id: e.id, v: VERSAO });
    return true;
  }

  const ivaDe = (db, a) => { const v = inteiro(a.iva || 0, 'IVA', 0); if (!v || !db.ver('entities', a.entity, 'Entidade').iva) return 0; return v < a.amount ? v : falha('O IVA tem de ser menor do que o valor total.'); };
  /* Conta do plano escolhida para uma despesa, um rendimento ou um bem. A que o registo já tinha serve sempre. */
  const contaDe = (db, e, id, tipo, antes) => {
    const c = db.ver('plano', id || falha('Falta escolher a conta.'), 'Conta'); if (c.entity !== e) falha('A conta é de outra entidade.'); if (c.id === antes) return c.id;
    if (!eFolha(db, c)) falha('A conta ' + c.name + ' tem subcontas. Escolhe uma delas.');
    const d = dinheiro(db).get(c.id); if (d && !(tipo === 'B' && db.get('accounts', d)?.tipo === 'bens')) falha('A conta ' + c.name + ' só recebe dinheiro. Escolhe outra.'); return c.id;
  };
  /* Bem que nasce de uma compra. O custo fica no movimento. */
  const bemComprado = (db, a, base) => {
    const life = inteiro(a.life || 0, 'Anos de vida útil', 0); if (life > 100) falha('Anos de vida útil inválidos.');
    return db.put('assets', { ...base, place: a.place || null, user: a.user || null, life, warranty: dataOpc(a.warranty, 'Fim da garantia'), serial: txt(a.serial), ev: [] });
  };
  /* Transferência com a conta do valor total dos bens: 'compra' se entrou lá, 'venda' se saiu de lá.
     Uma contribuição ou dividendos entre entidades não serve, porque passaria a ser uma dívida. */
  const contaBens = (db, m) => {
    if (m?.type !== 'T' || (m.nature && m.nature !== 'divida')) return null;
    const [de, para] = [m.account, m.to].map(c => db.get('accounts', c)?.tipo === 'bens'); return de === para ? null : para ? 'compra' : 'venda';
  };
  /* Operações. É a única forma de alterar dados, tanto na app como no servidor. */
  const OPS = {
    compra(db, a) {
      const kind = a.kind, desc = obrig(a.desc, 'o que foi'), amount = inteiro(a.amount), date = data(a.date);
      db.ver('entities', a.entity, 'Entidade');
      const base = { date, entity: a.entity, party: txt(a.party), desc, amount, iva: ivaDe(db, a), file: a.file || null, note: txt(a.note, 1000) };
      if (a.account) { db.ver('accounts', a.account, 'Conta'); Object.assign(base, { account: a.account, paid: dataOpc(a.paid) || date, due: null }); }
      else Object.assign(base, { account: null, paid: null, due: dataOpc(a.due, 'Data de vencimento') || date });
      if (kind === 'bem') {
        const as = bemComprado(db, a, { name: desc, owner: a.entity, conta: contaDe(db, a.entity, a.conta, 'B'), date, note: base.note });
        return db.put('moves', { ...base, type: 'B', asset: as.id });
      }
      return db.put('moves', { ...base, type: 'D', conta: contaDe(db, a.entity, a.conta, 'D') });
    },
    movimento(db, a) {
      const velho = a.id ? db.ver('moves', a.id, 'Movimento') : null, type = velho ? velho.type : a.type;
      const m = { id: a.id, type, date: data(a.date), desc: txt(a.desc), amount: inteiro(a.amount, 'Valor', type === 'V' ? 0 : 1), note: txt(a.note, 1000) };
      if (a.file !== undefined) m.file = a.file;
      if (type === 'T') {
        const p = db.ver('accounts', a.account, 'Conta de origem'), q = db.ver('accounts', a.to, 'Conta de destino');
        if (p.id === q.id) falha('A conta de origem e a de destino são a mesma.');
        m.account = p.id; m.to = q.id; m.paid = m.date;
        m.nature = p.entity === q.entity ? null : NATUREZAS[a.nature] ? a.nature : falha('Indica o motivo da transferência.');
        return db.put('moves', m);
      }
      if (type === 'V') { m.account = m.amount ? db.ver('accounts', a.account, 'Conta').id : null; m.paid = m.date;
        const as = db.get('assets', velho.asset); if (m.date < as.date || (as.ev || []).some(e => e.date > m.date)) falha('A data é anterior à última alteração deste bem.');
        return db.put('moves', m); }
      if (type === 'I') { m.entity = db.ver('entities', a.entity, 'Entidade').id; m.account = db.ver('accounts', a.account, 'Conta').id; m.recebe = !!a.recebe; m.paid = m.date; m.desc ||= m.recebe ? 'Reembolso de IVA' : 'Pagamento de IVA'; return db.put('moves', m); }
      if (!'DRB'.includes(type)) falha('Tipo de movimento inválido.');
      m.entity = db.ver('entities', a.entity, 'Entidade').id; m.party = txt(a.party); m.iva = ivaDe(db, a);
      if (type === 'B') {
        const as = db.get('assets', velho.asset), v = vendaBem(db, as.id);
        if ((v && v.date < m.date) || (as.ev || []).some(e => e.date < m.date)) falha('Este bem tem alterações anteriores a essa data.');
        db.put('assets', { id: as.id, date: m.date, owner: m.entity, conta: a.conta ? contaDe(db, m.entity, a.conta, 'B', as.conta) : as.owner === m.entity ? as.conta : contaBem(db, m.entity, as.conta) });
      } else {
        m.conta = contaDe(db, m.entity, a.conta, type, velho?.conta);
      }
      if (a.account) { m.account = db.ver('accounts', a.account, 'Conta').id; m.paid = dataOpc(a.paid) || m.date; m.due = null; }
      else { m.account = null; m.paid = null; m.due = dataOpc(a.due, 'Data de vencimento') || m.date; }
      return db.put('moves', m);
    },
    pagar(db, a) {
      const r = db.ver(a.t === 'payroll' ? 'payroll' : 'moves', a.id, 'Registo'), date = data(a.date), c = db.ver('accounts', a.account, 'Conta');
      const imp = a.imp ? { imp: String(a.imp).slice(0, 400) } : {};
      if (a.t !== 'payroll') { if (r.paid) falha('Já estava pago.'); return db.put('moves', { id: r.id, paid: date, account: c.id, due: null, venc: r.due, ...imp }); }
      if (a.parte !== 'liquido') {
        for (const id of a.ids || [a.id]) {
          const x = db.ver('payroll', id, 'Salário'), q = partesEstado(x).find(q => q[0] === a.parte) || falha('Imposto desconhecido.'), f = q[2];
          if (x.entity !== r.entity || x[f + '_paid']) falha('Já estava pago.');
          db.put('payroll', { id, [f + '_paid']: date, [f + '_account']: c.id, [f + '_imp']: imp.imp || null });
        }
        return r;
      }
      if (r.paid) falha('Já estava pago.');
      if (c.entity !== r.entity) falha('O salário tem de sair de uma conta de quem paga.');
      const e = db.get('people', r.person).entity; let to = null;
      if (e && e !== r.entity) { const q = a.to ? db.ver('accounts', a.to, 'Conta de destino') : db.all('accounts').find(x => x.entity === e && !x.off && x.tipo === 'dinheiro') || falha('Cria primeiro uma conta para quem recebe.');
        if (q.entity !== e) falha('A conta de destino não é de quem recebe o salário.'); to = q.id; }
      return db.put('payroll', { id: r.id, paid: date, account: c.id, to, ...imp });
    },
    reabrir(db, a) {
      if (a.t === 'payroll') { db.ver('payroll', a.id, 'Salário'); const f = { irs: 'irs', ss: 'ss', sep: 'tax' }[a.parte]; return db.put('payroll', f ? { id: a.id, [f + '_paid']: null, [f + '_account']: null, [f + '_imp']: null } : { id: a.id, paid: null, account: null, to: null, imp: null }); }
      const m = db.ver('moves', a.id, 'Movimento'); if (!'DRB'.includes(m.type)) falha('Este movimento não pode ficar por pagar.');
      return db.put('moves', { id: m.id, paid: null, account: null, due: m.venc || m.date, imp: null });
    },
    bem(db, a) {
      const c = { name: obrig(a.name, 'nome do bem'), life: inteiro(a.life || 0, 'Anos de vida útil', 0), warranty: dataOpc(a.warranty, 'Fim da garantia'), serial: txt(a.serial), note: txt(a.note, 1000) };
      if (c.life > 100) falha('Anos de vida útil inválidos.');
      if (a.file !== undefined) c.file = a.file;
      if (a.id) { const v = db.ver('assets', a.id, 'Bem'), u = (v.ev || []).map(e => !!e.owner).lastIndexOf(true);
        /* a conta é a do dono atual */
        if (a.conta) { const conta = contaDe(db, donoEm(v, '9999-12-31'), a.conta, 'B', contaEm(v, '9999-12-31')); if (u < 0) c.conta = conta; else c.ev = v.ev.map((e, i) => i === u ? { ...e, conta } : e); }
        if (!movBem(db, v.id) && a.cost !== undefined) c.cost = inteiro(a.cost, 'Valor', 0); return db.put('assets', { id: v.id, ...c }); }
      db.ver('entities', a.owner, 'Entidade');
      return db.put('assets', { ...c, owner: a.owner, conta: contaDe(db, a.owner, a.conta, 'B'), date: data(a.date), cost: inteiro(a.cost, 'Valor', 0), place: a.place || null, user: a.user || null, ev: [] });
    },
    /* Uma despesa, ou uma transferência para a conta de bens, que afinal era a compra de um bem. O movimento é o mesmo: mantém valor, pagamento, fatura e origem da importação. */
    tornarBem(db, a) {
      const m = db.ver('moves', a.id, 'Movimento');
      if (contaBens(db, m) === 'compra') {
        const nome = txt(a.name) || m.desc || falha('Falta preencher: nome do bem.'), e = db.get('accounts', m.to).entity;
        const conta = a.conta ? contaDe(db, e, a.conta, 'B') : db.all('mapa').find(x => x.key === 'din:' + m.to).conta; /* sem escolha, fica na conta onde já estava */
        const as = bemComprado(db, a, { name: nome, owner: e, conta, date: m.date, note: m.note || '' });
        return db.put('moves', { id: m.id, type: 'B', asset: as.id, entity: e, desc: m.desc || nome, party: '', iva: 0, to: null, nature: null, due: null });
      }
      if (m.type !== 'D') falha('Só uma despesa ou uma transferência para a conta de bens pode passar a bem.');
      const as = bemComprado(db, a, { name: txt(a.name) || m.desc || falha('Falta preencher: nome do bem.'), owner: m.entity, conta: contaDe(db, m.entity, a.conta, 'B'), date: m.date, note: m.note || '' });
      return db.put('moves', { id: m.id, type: 'B', asset: as.id, conta: null });
    },
    /* Uma transferência que saiu da conta de bens e afinal era a venda de um deles. */
    tornarVenda(db, a) {
      const m = db.ver('moves', a.id, 'Movimento'); if (contaBens(db, m) !== 'venda') falha('Só uma transferência que saiu da conta de bens pode passar a venda.');
      const b = db.ver('assets', a.asset, 'Bem');
      if (vendaBem(db, b.id)) falha('Este bem já foi vendido ou abatido.');
      if (m.date < b.date || (b.ev || []).some(e => e.date > m.date)) falha('A data é anterior à última alteração deste bem.');
      if (donoEm(b, m.date) !== db.get('accounts', m.account).entity) falha('Este bem é de outra entidade.');
      return db.put('moves', { id: m.id, type: 'V', asset: b.id, account: m.to, to: null, nature: null, desc: m.desc || 'Venda: ' + b.name, party: '' });
    },
    mover(db, a) {
      const b = db.ver('assets', a.id, 'Bem'), date = data(a.date), ev = b.ev || [], at = bem(db, b, '9999-12-31');
      if (at.venda) falha('Este bem já foi vendido ou abatido.');
      if (date < b.date || ev.some(e => e.date > date)) falha('A data é anterior à última alteração deste bem.');
      const e = { date };
      if (a.owner && a.owner !== at.dono) { e.owner = db.ver('entities', a.owner, 'Entidade').id; e.conta = a.conta ? contaDe(db, e.owner, a.conta, 'B') : contaBem(db, e.owner, at.conta); }
      if ((a.place || null) !== (at.local || null)) e.place = a.place || null;
      if ((a.user || null) !== (at.quem || null)) e.user = a.user || null;
      if (Object.keys(e).length === 1) falha('Nada mudou.');
      return db.put('assets', { id: b.id, ev: [...ev, e] });
    },
    vender(db, a) {
      const b = db.ver('assets', a.id, 'Bem'), date = data(a.date), amount = inteiro(a.amount || 0, 'Valor', 0);
      if (vendaBem(db, b.id)) falha('Este bem já foi vendido ou abatido.');
      if (date < b.date || (b.ev || []).some(e => e.date > date)) falha('A data é anterior à última alteração deste bem.');
      if (amount) db.ver('accounts', a.account, 'Conta');
      return db.put('moves', { type: 'V', asset: b.id, date, paid: date, amount, account: amount ? a.account : null, desc: (amount ? 'Venda: ' : 'Abate: ') + b.name, party: txt(a.party), note: '' });
    },
    horas(db, a) {
      db.ver('people', a.person, 'Pessoa');
      if (!(a.hours > 0 && a.hours <= 24)) falha('As horas têm de estar entre 0 e 24.');
      return db.put('hours', { id: a.id, person: a.person, date: data(a.date), hours: a.hours, extra: !!a.extra, desc: txt(a.desc) });
    },
    salario(db, a) {
      const p = db.ver('people', a.person, 'Pessoa'); db.ver('entities', a.entity, 'Entidade');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month)) falha('Mês inválido.');
      if (db.all('payroll').some(x => x.person === p.id && x.month === a.month && x.entity === a.entity && x.id !== a.id)) falha('Já existe um salário desta pessoa nesse mês.');
      const gross = inteiro(a.gross, 'Bruto'), [ss, irs, sse, sub] = [[a.ss, 'Segurança Social'], [a.irs, 'IRS'], [a.sse, 'Segurança Social de quem paga'], [a.sub, 'Subsídios']].map(([v, n]) => inteiro(v || 0, n, 0));
      const net = gross + sub - ss - irs, cost = gross + sub + sse; if (net <= 0) falha('Os descontos são maiores do que o bruto.');
      const v = a.id ? db.ver('payroll', a.id, 'Salário') : null, pago = v && (v.paid || v.tax_paid || v.irs_paid || v.ss_paid);
      if (pago && (v.entity !== a.entity || v.person !== p.id)) falha('Reabre primeiro os pagamentos deste salário.');
      const passa = v && antigo(v) && v.tax_paid ? { irs_paid: v.tax_paid, irs_account: v.tax_account, ss_paid: v.tax_paid, ss_account: v.tax_account, tax_paid: null, tax_account: null } : {};
      return db.put('payroll', { id: a.id, person: p.id, entity: a.entity, month: a.month, gross, sub, ss, irs, sse, net, cost, ...passa });
    },
    /* Calendário: cada dia de cada pessoa fica com as horas normais, as extra e uma descrição. */
    dias(db, a) {
      db.ver('people', a.person, 'Pessoa'); if (!Array.isArray(a.dias) || a.dias.length > 62) falha('Período inválido.');
      for (const x of a.dias) {
        const date = data(x.date), n = +x.n || 0, e = +x.x || 0, desc = txt(x.desc, 500);
        if (n < 0 || e < 0 || !isFinite(n + e) || n + e > 24) falha('Um dia só tem 24 horas.');
        for (const v of db.all('hours')) if (v.person === a.person && v.date === date) db.del('hours', v.id);
        if (n) db.put('hours', { person: a.person, date, hours: n, extra: false, desc });
        if (e) db.put('hours', { person: a.person, date, hours: e, extra: true, desc: n ? '' : desc });
      }
      return { n: a.dias.length };
    },
    ferias(db, a) {
      db.ver('people', a.person, 'Pessoa'); if (a.id) db.ver('ferias', a.id, 'Férias');
      const from = data(a.from, 'Primeiro dia'), to = data(a.to, 'Último dia'); if (to < from) falha('O último dia é anterior ao primeiro.'); if (Date.parse(to) - Date.parse(from) > 366 * 864e5) falha('Período demasiado longo.');
      const f = { id: a.id, person: a.person, from, to, meio: !!a.meio && from === to, note: txt(a.note) };
      if (db.all('ferias').some(x => x.person === a.person && x.id !== a.id && x.from <= to && x.to >= from)) falha('Esta pessoa já tem férias marcadas nesses dias.');
      if (!diasFerias(db, f).length) falha('Nesse período só há fins de semana e feriados.');
      return db.put('ferias', f);
    },
    direito(db, a) {
      const p = db.ver('people', a.person, 'Pessoa'), n = +a.dias; if (!/^\d{4}$/.test(a.ano)) falha('Ano inválido.'); if (!(n >= 0 && n <= 366)) falha('Dias inválidos.');
      return db.put('people', { id: p.id, direitos: { ...p.direitos, [a.ano]: n } });
    },
    feriado(db, a) {
      if (a.regra) { if (!REGRAS.some(r => r[0] === a.regra)) falha('Feriado desconhecido.'); return db.put('feriados', { id: db.all('feriados').find(x => x.regra === a.regra)?.id, regra: a.regra, off: !!a.off }); }
      const v = a.id && db.ver('feriados', a.id, 'Feriado'), date = data(a.date), name = obrig(a.name, 'nome do feriado'); if (v?.regra) falha('Feriado inválido.');
      const ig = listaFeriados(db, date.slice(0, 4)).find(f => !f.off && f.date === date && (f.regra || f.id !== a.id)); if (ig) falha('Esse dia já é feriado: ' + ig.name + '.');
      return db.put('feriados', { id: a.id, date, name, anual: !!a.anual });
    },
    /* Plano de contas */
    /* Cria ou muda uma conta. Sem código, a app escolhe um livre dentro de 'mae' ou da 'classe' (de 1 a 8, ou D, R e B). Com 'din', a conta é um banco, uma caixa ou parecido. */
    conta(db, a) {
      const e = db.ver('entities', a.entity, 'Entidade').id, name = obrig(a.name, 'nome da conta'), v = a.id ? db.ver('plano', a.id, 'Conta') : null, cl = a.id ? null : CLASSES.some(c => c[0] === a.classe) ? a.classe : ['D', 'R', 'B'].includes(a.classe) ? classeDe(db, e, a.classe) : null, M = a.mae ? db.ver('plano', a.mae, 'Conta de cima') : cl && !a.code ? raizDe(db, e, cl) : null;
      if (v && v.entity !== e) falha('A conta é de outra entidade.'); if (M && M.entity !== e) falha('A conta de cima é de outra entidade.'); if (M && v && M.id === v.id) falha('Uma conta não pode ficar dentro de si própria.');
      const code = a.code ? codigo(a.code) : v && (!M || maeDe(db, e, v.code)?.id === M.id) ? v.code : codigoLivre(db, e, M || falha('Falta dizer dentro de que conta fica.'), !!a.din);
      if (db.all('plano').some(c => c.entity === e && c.code === code && c.id !== a.id)) falha('Já existe a conta ' + code + '.');
      if (cl && code[0] !== cl) falha('Nesta categoria, o código tem de começar por ' + cl + '.'); comRaiz(db, e, code);
      if (v && !a.code && code !== v.code && !eFolha(db, v)) falha('Esta conta tem subcontas. Muda primeiro essas.');
      const mae = maeDe(db, e, code), geral = code === v?.code || mae?.id === v?.id ? null : abreEspaco(db, mae, code);
      const c = db.put('plano', { id: v?.id, entity: e, code, name, ...(a.off === undefined ? {} : { off: !!a.off }) }), B = dinheiro(db).get(c.id);
      if (a.din) {
        const era = B && db.get('accounts', B).tipo, r = OPS.registo(db, { t: 'accounts', row: { ...a.din, id: B, name, entity: e, off: !!a.off } }); if (B && code === v.code) mudaClasse(db, r, era);
        if (r.tipo === 'divida') { if (!emUso(db).has(c.id) && eFolha(db, c)) db.del('plano', c.id); }
        else if (!B) { if (emUso(db).has(c.id)) falha('Esta conta já tem movimentos.'); db.put('mapa', { entity: e, key: 'din:' + r.id, conta: c.id, rever: false }); }
      } else if (B) db.put('accounts', { id: B, name, ...(a.off === undefined ? {} : { off: !!a.off }) });
      arruma(db, e); return { ...c, geral: geral && rotulo(db, geral), mae: geral && rotulo(db, mae) };
    },
    manual(db, a) {
      const e = db.ver('entities', a.entity, 'Entidade').id, v = a.id && db.ver('manuais', a.id, 'Lançamento'), date = data(a.date), desc = obrig(a.desc, 'descrição'); if (v && v.entity !== e) falha('O lançamento é de outra entidade.');
      if (!Array.isArray(a.linhas) || a.linhas.length < 2) falha('Um lançamento precisa de pelo menos duas linhas.'); if (a.linhas.length > 200) falha('Demasiadas linhas.'); const B = dinheiro(db);
      const linhas = a.linhas.map((x, i) => {
        const n = 'Linha ' + (i + 1) + ': ', c = db.get('plano', x.conta); if (!c || c.entity !== e) falha(n + 'falta a conta.'); if (!eFolha(db, c)) falha(n + 'a conta ' + c.code + ' tem subcontas. Escolhe uma delas.');
        const deb = inteiro(x.deb || 0, n + 'débito', 0), cre = inteiro(x.cre || 0, n + 'crédito', 0); if (!deb === !cre) falha(n + 'preenche o débito ou o crédito, só um deles.');
        return { conta: c.id, v: deb - cre, din: B.get(c.id) || null };
      });
      const dif = linhas.reduce((t, x) => t + x.v, 0); if (dif) falha('O débito e o crédito não são iguais. Diferença: ' + (Math.abs(dif) / 100).toFixed(2).replace('.', ',') + ' €.');
      return db.put('manuais', { id: a.id, entity: e, date, desc, note: txt(a.note, 1000), linhas, ...(a.file !== undefined ? { file: a.file } : {}) });
    },
    /* Muda a conta de um lançamento automático. */
    ligar(db, a) {
      const e = db.ver('entities', a.entity, 'Entidade').id, v = db.all('mapa').find(m => m.entity === e && m.key === a.key && automatico(m.key)) || falha('Lançamento automático desconhecido.');
      return db.put('mapa', { id: v.id, conta: contaDe(db, e, a.conta), rever: false });
    },
    /* Troca ou completa o plano. Ao trocar, o que já está registado passa para a conta com o mesmo código ou a mais próxima. O que não tiver equivalente mantém a conta antiga. */
    importarPlano(db, a) {
      const e = db.ver('entities', a.entity, 'Entidade').id, vistos = new Set(), novas = [];
      if (!Array.isArray(a.contas) || !a.contas.length) falha('Não há contas para importar.'); if (a.contas.length > 20000) falha('Plano demasiado grande.');
      for (const c of a.contas) { const code = codigo(c.code); if (vistos.has(code)) continue; vistos.add(code); novas.push({ code, name: txt(c.name) || code }); }
      const velhas = planoDe(db, e), por = new Map(velhas.map(c => [c.code, c])), B = dinheiro(db), usadas = emUso(db), mudou = [], ficou = [];
      if (a.modo !== 'juntar') for (const c of velhas) if (!vistos.has(c.code)) db.del('plano', c.id);
      for (const c of novas) db.put('plano', { id: por.get(c.code)?.id, entity: e, ...c });
      if (a.modo !== 'juntar') {
        const para = new Map(), perto = maisPerto(db, e), banco = maisPerto(db, e, true, 2), saiu = velhas.filter(c => !db.get('plano', c.id));
        for (const c of saiu) { const x = (B.has(c.id) ? banco : perto)(c.code), usa = B.has(c.id) || usadas.has(c.id); if (x) { para.set(c.id, x.id); if (usa) mudou.push(c); } else if (usa) { db.put('plano', c); ficou.push(c); } }
        troca(db, id => para.get(id) || id); for (const m of db.all('mapa')) if (!db.get('plano', m.conta)) db.del('mapa', m.id); /* só restos das categorias antigas */
      }
      for (const c of planoDe(db, e)) comRaiz(db, e, c.code);
      for (const c of velhas) if ((usadas.has(c.id) || B.has(c.id)) && db.get('plano', c.id) && !eFolha(db, db.get('plano', c.id))) mudou.push(c); /* ganhou subcontas */
      if (medida(db, e) && snc(db, e)) { db.put('entities', { id: e, medida: false }); completa(db, e); } /* com o plano do contabilista, os códigos já dizem o que é cada conta */
      arruma(db, e); return { n: novas.length, mudou: mudou.length, ficou: ficou.length };
    },
    /* Cria as contas de um modelo CSV (ver lerContas). As que já existem ficam como estão. */
    contasCsv(db, a) {
      const e = db.ver('entities', a.entity, 'Entidade').id, L = a.contas, feitas = new Map(), B = () => dinheiro(db), igual = (x, y) => semAcento(txt(x)) === semAcento(txt(y));
      if (!Array.isArray(L) || !L.length) falha('Não há contas para criar.'); if (L.length > 2000) falha('Demasiadas contas: no máximo 2000 de cada vez.');
      let n = 0, existiam = 0; const P = () => planoDe(db, e), eDin = t => t in TIPOS_CONTA && t !== 'divida';
      const classe = t => /^[1-8]$/.test(t) ? t : classeDe(db, e, t);
      const raiz = t => (t === 'B' && snc(db, e) && P().find(p => p.code === '43')) || raizDe(db, e, classe(t)); /* no plano pessoal, 43 é Informática */
      const erro = (x, m) => falha('Linha ' + (x.linha || L.indexOf(x) + 1) + ': ' + m);
      const acha = (x, nome) => { const b = B(), C = P().filter(c => c.code[0] === classe(x.tipo) && !b.has(c.id)); return C.find(c => c.code === txt(nome)) || C.find(c => igual(c.name, nome)); };
      const cria = (x, abertas) => {
        if (feitas.has(x)) return feitas.get(x); if (abertas.includes(x)) erro(x, 'esta conta fica dentro de si própria.');
        if (!eDin(x.tipo) && !/^([DRB]|[1-8])$/.test(x.tipo)) erro(x, 'falta o tipo.'); const name = txt(x.name) || erro(x, 'falta o nome.'), din = eDin(x.tipo); let mae = null;
        if (x.dentro) {
          const q = L.find(y => y !== x && classe(y.tipo) === classe(x.tipo) && !eDin(y.tipo) && (igual(y.name, x.dentro) || (y.code && y.code === txt(x.dentro))));
          mae = q ? cria(q, [...abertas, x]) : acha(x, x.dentro) || OPS.conta(db, { entity: e, name: txt(x.dentro), mae: raiz(x.tipo).id }); mae = db.get('plano', mae.id);
        }
        const ja = din ? db.all('accounts').find(c => c.entity === e && c.tipo !== 'divida' && igual(c.name, name)) : P().find(c => c.code[0] === classe(x.tipo) && !B().has(c.id) && (x.code ? c.code === x.code : igual(c.name, name) && (!mae || maeDe(db, e, c.code)?.id === mae.id)));
        if (ja) { existiam++; feitas.set(x, din ? {} : ja); return feitas.get(x); }
        if (x.code && x.code[0] !== classe(x.tipo)) erro(x, 'o código tem de começar por ' + classe(x.tipo) + '.');
        const d = din ? { tipo: x.tipo, opening: x.opening || 0, opening_date: x.opening_date } : undefined; let c;
        try { c = din && !mae && !x.code ? OPS.base(db, { t: 'accounts', row: { ...d, name, entity: e } }) : OPS.conta(db, { entity: e, name, code: x.code || undefined, mae: x.code ? undefined : (mae || raiz(x.tipo)).id, din: d }); } catch (f) { if (f instanceof Erro) erro(x, f.message); throw f; }
        n++; feitas.set(x, c); return c;
      };
      for (const x of L) cria(x, []); return { n, existiam };
    },
    base(db, a) { const v = a.t === 'accounts' && a.row?.id ? db.get('accounts', a.row.id) : null, era = v?.tipo, g = OPS.registo(db, a); if (v && g.entity === v.entity) mudaClasse(db, g, era); if (a.t === 'accounts') for (const e of new Set([g.entity, v?.entity || g.entity])) arruma(db, e); return g; },
    registo(db, a) {
      const r = a.row, id = r.id, name = obrig(r.name, 'nome');
      if (id) db.ver(a.t, id, 'Registo');
      const ent = () => db.ver('entities', r.entity, 'Entidade').id;
      switch (a.t) {
        case 'entities': {
          const v = id ? db.get('entities', id) : null, igual = db.all('entities').find(x => x.id !== id && semAcento(x.name) === semAcento(name)); if (igual) falha('Já existe uma entidade com esse nome.');
          if (v) { if (v.iva && !r.iva && db.all('moves').some(m => m.entity === id && m.iva)) falha('Já há movimentos com IVA nesta entidade.'); return db.put('entities', { id, name, iva: !!r.iva, numeros: r.numeros === undefined ? !!v.numeros : !!r.numeros }); }
          const tipo = ['snc', 'pessoal'].includes(r.tipo) ? r.tipo : falha('Falta dizer se é uma empresa ou pessoal.'), n = db.put('entities', { name, tipo, iva: tipo === 'snc', numeros: tipo === 'snc', v: VERSAO, ...(r.plano === 'nada' ? { medida: true } : {}) });
          if (!n.medida) semear(db, n.id, tipo, r.plano === 'so'); for (const x of db.all('entities')) { completa(db, x.id); arruma(db, x.id); } /* as outras ganham a conta corrente com esta */
          return n; }
        case 'accounts': { const v = id && db.get('accounts', id), e = ent();
          if (v && v.entity !== e && lancamentos(db).some(x => x.a === 'din:' + id)) falha('Esta conta já tem movimentos, não pode mudar de dono.');
          const tipo = TIPOS_CONTA[r.tipo] ? r.tipo : v?.tipo || 'dinheiro', alvo = tipo === 'divida' ? db.ver('entities', r.alvo ?? v?.alvo, 'Entidade que deve').id : null; if (alvo === e) falha('Uma entidade não pode dever a si própria.');
          if (v && (tipo === 'divida' || v.entity !== e)) for (const m of db.all('mapa')) if (m.key === 'din:' + id) db.del('mapa', m.id);
          return db.put('accounts', { id, name, entity: e, tipo, alvo, opening: inteiro(r.opening || 0, 'Saldo inicial', -1e13), opening_date: data(r.opening_date), off: !!r.off }); }
        case 'people': { const v = id && db.get('people', id), e = r.entity || null;
          if (v && v.entity !== e && db.all('payroll').some(p => p.person === id)) falha('Esta pessoa já tem salários, não pode mudar de ligação.');
          return db.put('people', { id, name, entity: e, cargo: r.cargo === 'gerente' ? 'gerente' : 'empregado', pay: r.pay === 'hora' ? 'hora' : 'fixo', rate: r.rate || 0, gross: r.gross || 0, irs: r.irs || 0, sub: r.sub || 0, tss: taxa(r.tss ?? 11), tsse: taxa(r.tsse ?? 23.75), dia: +r.dia > 0 && +r.dia <= 24 ? +r.dia : 8, ferias: +r.ferias >= 0 && +r.ferias <= 366 ? +r.ferias : 22 }); }
        case 'places': return db.put('places', { id, name });
        default: falha('Tabela inválida.');
      }
    },
    apagar(db, a) {
      if (a.t === 'entities') return apagaEntidade(db, a.id);
      if (!TABELAS.includes(a.t) || ['items', 'stock', 'categories', 'tipos', 'mapa'].includes(a.t)) falha('Não se pode apagar.');
      const r = db.ver(a.t, a.id, 'Registo'), usa = (t, ...cs) => db.all(t).some(x => cs.some(c => x[c] === a.id)), usado = () => falha('Está em uso, por isso não se pode apagar.');
      if (a.t === 'accounts' && (db.all('manuais').some(m => m.linhas.some(x => x.din === a.id)) || usa('moves', 'account', 'to') || usa('payroll', 'account', 'to', 'tax_account', 'irs_account', 'ss_account'))) usado();
      const nosBens = c => db.all('assets').some(x => x[c] === a.id || (x.ev || []).some(e => e[c] === a.id));
      if (a.t === 'people' && (usa('payroll', 'person') || usa('hours', 'person') || usa('ferias', 'person') || nosBens('user'))) usado();
      if (a.t === 'places' && nosBens('place')) usado();
      if (a.t === 'accounts') for (const m of db.all('mapa')) if (m.key === 'din:' + a.id) db.del('mapa', m.id);
      if (a.t === 'plano') {
        const d = dinheiro(db).get(a.id);
        const U = medida(db, r.entity) && automaticas(db, r.entity);
        if (db.all('mapa').some(m => m.conta === a.id && automatico(m.key) && !(U && !U.has(m.key)))) falha('Esta conta recebe lançamentos automáticos. Leva-os primeiro para outra conta.');
        if (U) for (const m of db.all('mapa')) if (m.conta === a.id && automatico(m.key)) db.del('mapa', m.id);
        if (emUso(db).has(a.id)) falha('Esta conta tem movimentos. Podes escondê-la, ou mudar primeiro os movimentos para outra.');
        if (d) OPS.apagar(db, { t: 'accounts', id: d }); for (const m of db.all('mapa')) if (m.conta === a.id) db.del('mapa', m.id);
      }
      const limpaBem = id => { for (const m of db.all('moves')) if (m.asset === id) db.del('moves', m.id); db.del('assets', id); };
      if (a.t === 'assets') return limpaBem(a.id);
      if (a.t === 'moves') { if (r.type === 'B') return limpaBem(r.asset); for (const s of db.all('stock')) if (s.move === a.id) db.del('stock', s.id); }
      db.del(a.t, a.id);
    },
    importar(db, a) {
      const c = db.ver('accounts', a.account, 'Conta'); let n = 0;
      if (!Array.isArray(a.rows) || a.rows.length > 5000) falha('Ficheiro demasiado grande.');
      const vistos = importados(db);
      for (const r of a.rows) {
        if (!r.imp || vistos.has(r.imp)) continue; vistos.add(r.imp); n++;
        if (r.pend) { OPS.pagar(db, { ...r.pend, date: r.date, account: c.id, imp: r.imp }); continue; }
        const type = r.amount < 0 ? 'D' : 'R', conta = r.conta ? contaDe(db, c.entity, r.conta, type) : semContaOuNova(db, c.entity, type);
        db.put('moves', { type, date: data(r.date), paid: r.date, due: null, entity: c.entity, account: c.id, conta, desc: txt(r.desc) || 'Movimento do banco', party: '', amount: inteiro(Math.abs(r.amount)), note: '', file: null, imp: String(r.imp).slice(0, 400) });
      }
      return { n };
    },
  };
  /* Só se apaga uma entidade que ainda não tem nada registado. */
  function apagaEntidade(db, id) {
    const E = db.ver('entities', id, 'Entidade'), usada = lancamentos(db, '9999-12-31').some(x => x.e === id) || db.all('moves').some(m => m.entity === id) || db.all('assets').some(a => a.owner === id || (a.ev || []).some(x => x.owner === id)) || db.all('payroll').some(p => p.entity === id) || db.all('manuais').some(m => m.entity === id) || db.all('accounts').some(c => c.alvo === id);
    if (usada) falha('Esta entidade já tem registos, por isso não se pode apagar.'); if (db.all('people').some(p => p.entity === id)) falha('Há pessoas ligadas a esta entidade. Muda-as primeiro.');
    for (const m of db.all('mapa')) if (m.entity === id || m.key === 'ic:' + id) db.del('mapa', m.id); for (const t of ['accounts', 'plano']) for (const c of db.all(t)) if (c.entity === id) db.del(t, c.id);
    db.del('entities', id); return { name: E.name };
  }
  /* ---- Importação do Bluecoins ---- */
  const tipoBlue = s => { s = semAcento(s); return /invest|cript|crypt|poupan|saving/.test(s) ? 'investimento' : /propr/.test(s) ? 'bens' : /receb|receiv|pagar|payable|emprest|loan|hipotec|mortg/.test(s) ? 'pessoa' : /banc|bank|dinheiro|cash|cart|card/.test(s) ? 'dinheiro' : 'pessoa'; };
  /* Destino proposto para cada conta: pelo tipo que tinha, ou pelo nome se for igual ao de uma entidade. */
  function proporBlue(db, entity, contas, hoje) {
    const velho = eMais(hoje, -60), nomes = db.all('entities').filter(e => e.id !== entity).map(e => [semAcento(e.name), e.id]), ja = new Map(db.all('accounts').filter(c => c.blue).map(c => [c.blue, c]));
    return contas.map(c => { const x = ja.get(c.blue), d = nomes.find(([n]) => n === semAcento(c.nome));
      return { ...c, existe: !!x, dest: x ? (x.tipo === 'divida' ? 'divida:' + x.alvo : x.tipo) : d ? 'divida:' + d[1] : tipoBlue(c.tipo), off: x ? !!x.off : c.oculta || (Math.abs(c.saldo) < 100 && c.ultimo < velho) }; });
  }
  OPS.bluecoins = (db, a) => {
    const e = db.ver('entities', a.entity, 'Entidade').id; if (!Array.isArray(a.contas) || !Array.isArray(a.movs) || !Array.isArray(a.cats) || a.movs.length > 100000) falha('Importação inválida.');
    const conta = new Map(db.all('accounts').filter(c => c.blue).map(c => [c.blue, c.id])), P = () => planoDe(db, e), fechadas = {};
    /* subconta própria no plano, por baixo de mae */
    const nova = (mae, name) => { if (!mae) return null; const x = codigoLivre(db, e, mae, true); abreEspaco(db, mae, x); return db.put('plano', { entity: e, code: x, name, blue: true }).id; };
    let n = 0, existiam = 0;
    for (const c of a.contas) {
      if (conta.has(c.blue)) { db.put('accounts', { id: conta.get(c.blue), opening: inteiro(c.ini || 0, 'Saldo inicial', -1e13) }); continue; }
      const [tipo, alvo] = String(c.dest).split(':'); if (!Number.isSafeInteger(c.blue)) falha('Importação inválida.');
      const r = OPS.registo(db, { t: 'accounts', row: { name: txt(c.nome) || 'Sem nome', entity: e, tipo, alvo: +alvo || null, opening: c.ini || 0, opening_date: c.primeiro, off: !!c.off } });
      db.put('accounts', { id: r.id, blue: c.blue }); conta.set(c.blue, r.id);
      if (tipo === 'divida') continue; const mae = maeDin(db, e, tipo, c.nome + ' ' + c.tipo), pai = criaMae(db, e, tipo, c.nome + ' ' + c.tipo, { blue: true });
      /* as fechadas ficam juntas; arruma() dá uma subconta a cada uma */
      const pc = c.off ? fechadas[mae] ||= P().find(p => p.blue && p.name === 'Contas antigas' && maeDe(db, e, p.code)?.id === pai.id)?.id || nova(pai, 'Contas antigas') : nova(pai, r.name); if (pc) db.put('mapa', { entity: e, key: 'din:' + r.id, conta: pc, rever: false });
    }
    arruma(db, e);
    /* Cada categoria do Bluecoins é uma conta com o mesmo nome, dentro da conta da categoria de cima. Numa repetição, segue a última conta que se usou nela. */
    const antes = db.all('moves').filter(m => m.entity === e && m.conta && String(m.imp).startsWith('blue:')), cat = new Map(), grupos = new Map(), igual = (x, y) => semAcento(x || '') === semAcento(y || '');
    for (const c of a.cats) {
      const type = c.type === 'R' ? 'R' : 'D', nome = txt(c.nome) || 'Por classificar', k = type + c.id, usou = () => { const id = antes.findLast(m => m.type === type && igual(m.cat || db.get('categories', m.category)?.name, nome))?.id, x = id && db.get('moves', id).conta; return x && contasPara(db, e, type, true).some(y => y.id === x) ? x : null; };
      cat.set(k, [usou, nome]); if (usou()) continue; if (!txt(c.filha) && nome === 'Por classificar') { cat.set(k, [() => semContaOuNova(db, e, type), nome]); continue; }
      const mae = txt(c.mae) || nome, g = type + semAcento(mae); if (!grupos.has(g)) grupos.set(g, { type, mae, L: [] }); grupos.get(g).L.push({ k, nome, filha: txt(c.filha) });
    }
    for (const { type, mae, L } of [...grupos.values()].sort((a, b) => semAcento(a.mae) < semAcento(b.mae) ? -1 : 1)) {
      const cl = type === 'R' ? '7' : '6', B = dinheiro(db), raiz = P().find(c => c.code === cl) || db.put('plano', { entity: e, code: cl, name: nomeBase(db, e, cl), blue: true }), get = id => db.get('plano', id);
      let M = P().find(c => c.code[0] === cl && !B.has(c.id) && igual(c.name, mae)) || get(nova(raiz, mae));
      for (const x of L.sort((a, b) => semAcento(a.filha) < semAcento(b.filha) ? -1 : 1)) {
        let id = M.id; if (L.some(y => y.filha) || !eFolha(db, M)) { const n = x.filha || M.name; id = P().find(c => eFolha(db, c) && igual(c.name, n) && maeDe(db, e, c.code)?.id === M.id)?.id || nova(M, n); }
        cat.set(x.k, [() => id, x.nome]);
      }
    }
    for (const [k, [f, nome]] of cat) cat.set(k, [f(), nome]);
    const vistos = importados(db);
    for (const m of a.movs) {
      const imp = 'blue:' + m.id; if (!Number.isSafeInteger(m.id)) falha('Importação inválida.'); if (vistos.has(imp)) { existiam++; continue; } vistos.add(imp);
      const account = conta.get(m.conta) || falha('Há um movimento de uma conta desconhecida.'), date = data(m.d), b = { date, paid: date, account, amount: inteiro(m.v), desc: txt(m.desc) || 'Sem descrição', note: txt(m.nota, 1000), imp };
      if (m.t === 'T') { const to = conta.get(m.para) || falha('Há uma transferência para uma conta desconhecida.'); if (to === account) falha('Importação inválida.'); db.put('moves', { ...b, type: 'T', to, nature: null }); }
      else { const type = m.t === 'R' ? 'R' : 'D'; const [c, nome] = cat.get(type + m.cat) || [semContaOuNova(db, e, type), '']; db.put('moves', { ...b, type, entity: e, conta: c, cat: nome, party: '', due: null, iva: 0, file: null }); }
      n++;
    }
    return { n, existiam };
  };
  /* Tira tudo o que veio do Bluecoins e não foi usado noutro sítio. */
  OPS.desfazerBluecoins = db => {
    let n = 0; for (const m of db.all('moves')) if (String(m.imp).startsWith('blue:')) { if (db.get('moves', m.id)) OPS.apagar(db, { t: 'moves', id: m.id }); n++; } /* ao apagar uma compra, a venda do bem já saiu */
    const M = db.all('moves'), Y = db.all('payroll'), usada = id => M.some(m => m.account === id || m.to === id) || Y.some(p => [p.account, p.to, p.irs_account, p.ss_account, p.tax_account].includes(id)) || db.all('manuais').some(m => m.linhas.some(x => x.din === id));
    let ficaram = 0; for (const c of db.all('accounts')) if (c.blue) usada(c.id) ? ficaram++ : OPS.apagar(db, { t: 'accounts', id: c.id });
    for (const c of db.all('categories')) if (c.blue && !M.some(m => m.category === c.id)) { db.del('categories', c.id); for (const m of db.all('mapa')) if (/^(exp|inc):\d+$/.test(m.key) && +m.key.slice(4) === c.id) db.del('mapa', m.id); }
    const U = emUso(db), B = dinheiro(db); for (const c of db.all('plano').sort((a, b) => b.code.length - a.code.length)) if (c.blue && !U.has(c.id) && !B.has(c.id) && eFolha(db, c)) db.del('plano', c.id);
    return { n, ficaram };
  };
  /* Volta ao primeiro dia: apaga todos os registos, entidades incluídas. O servidor guarda uma cópia antes. */
  OPS.apagarTudo = (db, a) => {
    if (a.confirma !== 'APAGAR') falha('Para apagar tudo, escreve APAGAR.');
    let n = 0; for (const t of TABELAS) for (const r of db.all(t)) { db.del(t, r.id); n++; } return { n };
  };
  function executar(db, op, args, gravar) {
    if (!Object.hasOwn(OPS, op)) falha('Operação desconhecida.');
    return db.transacao(() => { const r = OPS[op](db, args || {}); soUsadas(db); return r; }, gravar);
  }

  /* Leitura de extratos em CSV: descobre o separador, a linha de títulos e as colunas. */
  function valor(s) {
    s = String(s ?? '').replace(/[€\s\u00a0]|EUR/gi, ''); if (!s) return null;
    const neg = /^\(.*\)$/.test(s) || /^-|-$/.test(s); s = s.replace(/[()+-]/g, '');
    const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (v > p) s = s.replace(/\./g, '').replace(',', '.'); else if (p > v && v >= 0) s = s.replace(/,/g, '');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const n = Math.round(parseFloat(s) * 100); return neg ? -n : n;
  }
  function dataPt(s) {
    s = String(s ?? '').trim(); let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) s = [m[1], m[2], m[3]];
    else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) s = [m[3], m[2], m[1]];
    else if (/^[345]\d{4}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(s) * 864e5).toISOString().slice(0, 10); /* data do Excel */
    else return null;
    s = s.map(x => x.padStart(2, '0')).join('-'); return eData(s) ? s : null;
  }
  function tabela(texto) {
    texto = texto.replace(/^\ufeff/, '');
    const conta = c => texto.split(/\r?\n/).slice(0, 30).reduce((n, l) => n + l.split(c).length - 1, 0);
    const sep = [';', '\t', ','].reduce((a, b) => conta(b) > conta(a) ? b : a);
    const L = [[]]; let campo = '', asp = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (asp) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else asp = false; } else campo += c; }
      else if (c === '"' && !campo) asp = true;
      else if (c === sep) { L.at(-1).push(campo.trim()); campo = ''; }
      else if (c === '\n') { L.at(-1).push(campo.trim()); campo = ''; L.push([]); }
      else if (c !== '\r') campo += c;
    }
    L.at(-1).push(campo.trim()); return L;
  }
  const semAcento = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function lerCsv(texto) { return lerExtrato(tabela(texto)); }
  function lerExtrato(L) {
    const norm = semAcento;
    const acha = (h, re) => h.findIndex(x => re.test(norm(x)));
    for (let i = 0; i < L.length; i++) {
      const h = L[i], d = acha(h, /^data( mov| oper| lanc|$)|^data|^date/), t = acha(h, /descri|movimento$|historico|detalhe|description/);
      const v = acha(h, /^(montante|valor|importancia|quantia|amount)(?!.*data)/), deb = acha(h, /debito/), cre = acha(h, /credito/);
      if (d < 0 || t < 0 || (v < 0 && (deb < 0 || cre < 0))) continue;
      const linhas = [];
      for (const r of L.slice(i + 1)) {
        const date = dataPt(r[d]); if (!date) continue;
        let a = v >= 0 ? valor(r[v]) : Math.abs(valor(r[cre]) || 0) - Math.abs(valor(r[deb]) || 0);
        if (a) linhas.push({ date, desc: r[t] || '', amount: a });
      }
      return linhas;
    }
    return null;
  }
  /* Plano de contas a partir de uma tabela (CSV, Excel ou texto colado): descobre a coluna do código e a do nome. */
  function lerPlano(L) {
    const eCod = s => /^\d[\dA-Za-z.\-]{0,19}$/.test(String(s ?? '').trim()), R = [];
    let ic = -1, id = -1;
    for (const l of L.slice(0, 15)) { const n = l.map(semAcento), c = n.findIndex(x => /^(conta|codigo|cod\.?|n\.?o? ?conta|account)/.test(x)), d = n.findIndex((x, i) => i !== c && /descri|nome|designa|name/.test(x)); if (c >= 0 && d >= 0) { ic = c; id = d; break; } }
    for (let l of L) {
      if (l.length === 1) { const m = String(l[0]).match(/^\s*(\d[\dA-Za-z.\-]*)[\s\-:|]+(.+)$/); if (!m) continue; l = [m[1], m[2]]; R.push({ code: l[0], name: l[1].trim() }); continue; }
      const c = ic >= 0 ? ic : l.findIndex(eCod); if (c < 0 || !eCod(l[c])) continue;
      const d = id >= 0 ? id : l.findIndex((x, i) => i > c && /[A-Za-zÀ-ú]{2}/.test(x)); if (d < 0) continue;
      R.push({ code: String(l[c]).trim(), name: String(l[d] || '').trim() });
    }
    return R;
  }
  /* Modelo para criar contas em Excel: uma linha por conta. */
  const MODELO = [['Categoria', 'Tipo', 'Nome', 'Dentro de', 'Código', 'Saldo inicial', 'Data do saldo'], ...[['1', 'Banco', 'Conta à ordem', '', '', '1250,00', '01/01/2026'], ['1', 'Dinheiro', 'Carteira', '', '', '40,00', '01/01/2026'], ['1', 'Investimento', 'Poupança', '', '', '', ''], ['2', 'Pessoa', 'Empréstimo a um amigo', '', '', '50,00', '01/01/2026'], ['4', '', 'Bicicletas', '', '', '', ''], ['6', '', 'Animais', '', '', '', ''], ['6', '', 'Veterinário', 'Animais', '', '', ''], ['6', '', 'Ração', 'Animais', '', '', ''], ['7', '', 'Explicações', '', '', '', '']].map(([k, ...l]) => [k + ' - ' + CLASSES.find(c => c[0] === k)[1], ...l])];
  /* Categoria escrita no CSV: o número da classe, com ou sem nome, ou só o nome. */
  const classeCsv = s => { s = semAcento(txt(s)); return s.match(/^([1-8])(?![\da-z])/)?.[1] || CLASSES.find(c => semAcento(c[1]) === s)?.[0] || null; };
  const TIPO_CSV = [[/^(gasto|despesa|custo)/, 'D'], [/^(rendimento|receita|proveito)/, 'R'], [/^(banco|dinheiro|caixa|cartao|conta)/, 'dinheiro'], [/^(investimento|poupanca)/, 'investimento'], [/^(a receber|pessoa)/, 'pessoa'], [/^(bem|bens)$/, 'B']];
  /* Lê o modelo preenchido. Devolve null se a tabela não tiver os títulos do modelo. */
  function lerContas(L, hoje) {
    const T = L.slice(0, 15).map(l => l.map(semAcento)), i = T.findIndex(l => (l.includes('tipo') || l.includes('categoria')) && l.includes('nome')); if (i < 0) return null;
    const col = re => T[i].findIndex(x => re.test(x)), K = { cat: col(/^categoria$/), tipo: col(/^tipo$/), name: col(/^nome$/), dentro: col(/^dentro/), code: col(/^codigo/), saldo: col(/^saldo/), data: col(/^data/) }, R = [];
    L.slice(i + 1).forEach((l, n) => {
      const v = k => txt(l[K[k]]), linha = i + n + 2, mau = m => falha('Linha ' + linha + ': ' + m); if (!l.some(x => txt(x))) return;
      const cl = v('cat') ? classeCsv(v('cat')) || mau('não conheço a categoria “' + v('cat') + '”. Usa um número de 1 a 8.') : null, t = v('tipo') && (TIPO_CSV.find(([re]) => re.test(semAcento(v('tipo'))))?.[1] || classeCsv(v('tipo')) || mau('não conheço o tipo “' + v('tipo') + '”.'));
      const tipo = t || { 4: 'B', 6: 'D', 7: 'R' }[cl] || cl || mau(K.cat < 0 ? 'falta o tipo.' : 'falta a categoria.'), dele = { D: '6', R: '7', B: '4', dinheiro: '1', investimento: '1', pessoa: '2' }[tipo] || tipo; if (cl && cl !== dele) mau('o tipo “' + v('tipo') + '” é da categoria ' + dele + '.');
      const din = tipo in TIPOS_CONTA; if (!v('name')) mau('falta o nome.');
      const x = { linha, tipo, name: v('name'), dentro: v('dentro'), code: v('code') }; if (v('saldo') && !din) mau('só os bancos, o dinheiro, os investimentos e as pessoas têm saldo inicial.');
      if (din) { const s = v('saldo') ? valor(v('saldo')) : 0, d = v('data') ? dataPt(v('data')) : hoje.slice(0, 4) + '-01-01'; if (s === null) mau('o saldo inicial não é um valor.'); if (!d) mau('a data do saldo não é válida.'); x.opening = s; x.opening_date = d; }
      R.push(x);
    });
    return R;
  }
  const chaveDesc = s => s.toLowerCase().replace(/[^a-zà-ú ]/g, ' ').split(/\s+/).filter(x => x.length > 2).slice(0, 4).join(' ');
  /* Junta a cada linha do extrato uma proposta: nova, já importada, repetida ou pagamento de algo pendente. */
  function propor(db, conta, linhas) {
    const M = db.all('moves'), c = db.get('accounts', conta), vistos = importados(db), n = {}, regra = {};
    const P = pendentes(db).filter(p => p.entity === c.entity), usados = new Set(), gastos = new Set();
    for (const m of M) if ('DR'.includes(m.type) && m.entity === c.entity) { const k = m.type + chaveDesc(m.desc); if (k.length > 1) regra[k] = m.conta; }
    const efeito = m => m.account === conta ? (m.type === 'R' || m.type === 'V' || m.recebe ? m.amount : -m.amount) : m.to === conta ? m.amount : 0;
    const perto = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 864e5;
    const est = {}, outros = db.all('payroll').flatMap(p => [p.paid && p.account === conta && { id: 'p' + p.id, d: p.paid, v: -p.net }, p.paid && p.to === conta && { id: 'q' + p.id, d: p.paid, v: p.net }].filter(Boolean));
    for (const p of db.all('payroll')) for (const [k, v, f] of partesEstado(p)) if (p[f + '_paid'] && p[f + '_account'] === conta) { const g = est[[k, p[f + '_paid']]] ||= { id: 'e' + k + p[f + '_paid'], d: p[f + '_paid'], v: 0 }; g.v -= v; }
    outros.push(...Object.values(est));
    for (const m of db.all('manuais')) { const v = m.linhas.reduce((t, x) => t + (x.din === conta ? x.v : 0), 0); if (v) outros.push({ id: 'l' + m.id, d: m.date, v }); }
    const feitos = [...M.filter(m => m.paid && !m.imp).map(m => ({ id: m.id, d: m.paid, v: efeito(m) })), ...outros];
    return linhas.map(l => {
      const k = [conta, l.date, l.amount, l.desc].join('|'); n[k] = (n[k] || 0) + 1;
      const r = { ...l, imp: k + '|' + n[k], estado: 'novo', sim: true }, tp = l.amount < 0 ? 'D' : 'R';
      if (vistos.has(r.imp)) return { ...r, estado: 'importado', sim: false };
      const f = feitos.find(m => !gastos.has(m.id) && m.v === l.amount && perto(m.d, l.date));
      if (f) { gastos.add(f.id); return { ...r, estado: 'repetido', sim: false, conta: semConta(db, c.entity, tp)?.id || null }; }
      const p = P.find(p => !usados.has(p) && p.amount === Math.abs(l.amount) && (p.sinal < 0) === (l.amount < 0));
      if (p) { usados.add(p); return { ...r, estado: 'pagamento', pend: { t: p.t, id: p.id, ids: p.ids, parte: p.parte }, nome: p.desc }; }
      return { ...r, conta: regra[tp + chaveDesc(l.desc)] || semConta(db, c.entity, tp)?.id || null };
    });
  }

  /* Três entidades e listas base, sem movimentos: ponto de partida da demonstração e dos testes. A app verdadeira começa vazia. */
  function exemplo(hoje) {
    const ini = hoje.slice(0, 4) + '-01-01';
    const num = a => a.map((r, i) => ({ id: i + 1, ...r }));
    const db = new Repo({
      entities: num([{ name: 'Empresa' }, { name: 'Eu' }, { name: 'Família' }]),
      accounts: num([['Banco da empresa', 1], ['O meu banco', 2], ['Conta conjunta', 3], ['Dinheiro', 3]].map(([name, entity]) => ({ name, entity, opening: 0, opening_date: ini, off: false }))),
      people: num([{ name: 'Eu', entity: 2, pay: 'fixo', rate: 0, gross: 0 }]),
      places: num([{ name: 'Escritório' }, { name: 'Casa' }]),
    });
    db.transacao(() => migrar(db)); return db.dump();
  }
  /* Dados fictícios para experimentar. Relativos ao dia de hoje. */
  function demo(hoje) {
    const db = new Repo(exemplo(hoje)), mes0 = hoje.slice(0, 7), dia = (k, d) => { const m = somaMes(mes0, k), f = fimMes(m), x = m + '-' + String(d).padStart(2, '0'); return x > f ? f : x; };
    const ex = (op, a) => executar(db, op, a).r, ct = (e, code) => db.all('plano').find(c => c.entity === e && c.code === String(code)).id;
    const ini = dia(-5, 1);
    [[1, 1845000], [2, 420000], [3, 310000], [4, 15000]].forEach(([id, opening]) => db.put('accounts', { id, opening, opening_date: ini }));
    db.put('people', { id: 1, gross: 220000, irs: 33800 });
    const ana = db.put('people', { name: 'Marta', entity: 3, cargo: 'gerente', pay: 'fixo', rate: 0, gross: 150000, sub: 0, irs: 15000, tss: 11, tsse: 23.75, dia: 8 }).id;
    const rui = db.put('people', { name: 'Rui', entity: null, pay: 'hora', rate: 950, gross: 0, sub: 0, irs: 0, tss: 11, tsse: 23.75, dia: 4 }).id;
    ex('base', { t: 'places', row: { name: 'Carro' } });
    const D = (k, d, e, c, n, v, iva = 0, party = '') => { const date = dia(k, d); if (date <= hoje) ex('movimento', { type: 'D', date, entity: e, account: c, conta: ct(e, n[0]), desc: n[1], amount: v, iva: iva ? Math.round(v * 23 / 123) : 0, party }); };
    for (let k = -5; k <= 0; k++) {
      const z = (k + 5) * 1370;
      if (dia(k, 8) <= hoje) ex('movimento', { type: 'R', date: dia(k, 8), entity: 1, account: 1, conta: ct(1, 72), desc: 'Consultoria SAP', party: 'Nortada Têxteis', amount: 799500, iva: 149500 });
      if (dia(k, 18) <= hoje) ex('movimento', { type: 'R', date: dia(k, 18), entity: 1, account: 1, conta: ct(1, 72), desc: 'Suporte mensal', party: 'Cerâmica do Lis', amount: 246000, iva: 46000 });
      D(k, 3, 1, 1, [6224, 'Avença do contabilista'], 18450, 1); D(k, 5, 1, 1, [6221, 'Licenças e alojamento'], 21390 + z, 1);
      D(k, 2, 3, 3, [611, 'Prestação da casa'], 78000); D(k, 6, 3, 3, [621, 'Compras do mês'], 34260 + z); D(k, 16, 3, 3, [621, 'Compras da quinzena'], 21875);
      D(k, 11, 3, 3, [612, 'Luz e internet'], 11240 + z); D(k, 14, 2, 2, [622, 'Almoços'], 9680); D(k, 20, 2, 2, [63, 'Combustível'], 8500 + z);
      if (dia(k, 1) <= hoje) ex('movimento', { type: 'T', date: dia(k, 1), account: 2, to: 3, nature: 'apoio', desc: 'Para a conta da casa', amount: 90000 });
      const m = somaMes(mes0, k);
      for (let d = 1; d <= 28; d += 1) { const dt = dia(k, d), w = new Date(dt + 'T00:00:00Z').getUTCDay(); if (w === 2 || w === 4) if (dt <= hoje) ex('horas', { person: rui, date: dt, hours: d % 3 ? 4 : 5, extra: false, desc: 'Apoio técnico' }); }
      if (k < 0 || +hoje.slice(8) >= 20) {
        const h = db.all('hours').filter(x => x.person === rui && x.date.startsWith(m)).reduce((s, x) => s + x.hours, 0), g = h * 950;
        const S = [ex('salario', { person: 1, entity: 1, month: m, hours: 168, gross: 220000, ss: 24200, irs: 33800, sse: 52250 }), ex('salario', { person: ana, entity: 1, month: m, hours: 168, gross: 150000, ss: 16500, irs: 15000, sse: 35625 }), ex('salario', { person: rui, entity: 1, month: m, hours: h, gross: g, ss: Math.round(g * .11), irs: 0, sse: Math.round(g * .2375) })];
        if (k < 0) for (const s of S) ex('pagar', { t: 'payroll', id: s.id, parte: 'liquido', date: fimMes(m), account: 1 });
        const t = dia(k + 1, 18); if (t <= hoje) for (const parte of ['irs', 'ss']) ex('pagar', { t: 'payroll', id: S[0].id, ids: S.filter(s => partesEstado(s).some(q => q[0] === parte && q[1])).map(s => s.id), parte, date: t, account: 1 });
      }
    }
    /* IVA do trimestre, entregue em fevereiro, maio, agosto e novembro */
    for (let k = -5; k <= 0; k++) if ([2, 5, 8, 11].includes(+somaMes(mes0, k).slice(5)) && dia(k, 25) <= hoje) {
      const f = fimMes(somaMes(mes0, k - 2)), v = -lancamentos(db, f).filter(x => x.e === 1 && /^estado:iva/.test(x.a)).reduce((s, x) => s + x.v, 0);
      if (v > 0) ex('movimento', { type: 'I', entity: 1, account: 1, date: dia(k, 25), amount: v, desc: 'IVA do trimestre' });
    }
    const bemc = (k, d, x) => ex('compra', { kind: 'bem', date: dia(k, d), ...x });
    bemc(-3, 12, { desc: 'PC portátil', amount: 120000, iva: 22439, entity: 1, account: 2, conta: ct(1, 435), life: 3, place: 2, user: ana, party: 'Loja de informática', warranty: somaMes(mes0, 33) + '-12', serial: 'PF-3K82-TQ' });
    bemc(-2, 9, { desc: 'Monitor 27"', amount: 28900, iva: 5404, entity: 1, account: 1, conta: ct(1, 435), life: 3, place: 1, user: 1, warranty: somaMes(mes0, 34) + '-09' });
    bemc(-4, 21, { desc: 'Máquina de lavar', amount: 54900, entity: 3, account: 3, conta: ct(3, 44), life: 8, place: 2 });
    bemc(-1, 24, { desc: 'Telemóvel', amount: 64900, entity: 3, account: 1, conta: ct(3, 43), life: 3, place: 2, user: ana });
    ex('bem', { name: 'Carro', conta: ct(1, 434), owner: 1, date: ini, cost: 1450000, life: 4, place: 3, user: 1 });
    ex('compra', { kind: 'despesa', desc: 'Toner preto', amount: 24500, iva: 4581, entity: 1, account: 1, conta: ct(1, 6233), date: dia(-2, 14) });
    const mais = n => new Date(Date.parse(hoje + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    ex('manual', { entity: 1, date: mais(-8), desc: 'Acerto do contabilista: juros do empréstimo', linhas: [{ conta: ct(1, 691), deb: 4250 }, { conta: ct(1, 278), cre: 4250 }] });
    const ano = hoje.slice(0, 4); ex('feriado', { name: 'Feriado municipal', date: ano + '-06-13', anual: true });
    const fer = (person, from, to) => { ex('ferias', { person, from, to }); for (const x of db.all('hours')) if (x.person === person && x.date >= from && x.date <= to) db.del('hours', x.id); };
    fer(rui, mais(-1), mais(5)); if (+hoje.slice(5, 7) !== 8) { fer(1, ano + '-08-10', ano + '-08-21'); fer(ana, ano + '-08-03', ano + '-08-14'); fer(rui, ano + '-08-17', ano + '-08-21'); }
    ex('movimento', { type: 'D', date: mais(-12), entity: 1, conta: ct(1, 6263), desc: 'Seguro de responsabilidade civil', party: 'Seguradora', amount: 31200, due: mais(-2) });
    ex('movimento', { type: 'D', date: mais(-4), entity: 3, conta: ct(3, 642), desc: 'Mensalidade da escola', amount: 24000, due: mais(5) });
    ex('movimento', { type: 'R', date: mais(-6), entity: 1, conta: ct(1, 72), desc: 'Projeto de migração', party: 'Vidros Atlântico', amount: 369000, iva: 69000, due: mais(12) });
    return db.dump();
  }

  root.Core = { TABELAS, TIPOS_CONTA, CLASSES, maeBanco, tipoBlue, proporBlue, listaFeriados, feriados, diasFerias, feriasEm, saldoFerias, NATUREZAS, Erro, Repo, lancamentos, recibo, antigo, partesEstado, planoDe, folhasDe, chaves, nomeChave, balancete, extrato, documentos, origem, resolver, rotulo, automatico, dinheiro, contasPara, equivalente, maeDe, codigoLivre, maeDin, classeDe, impostos, migrar, precisaMigrar, tabela, lerExtrato, lerPlano, balanco, resultado, dividas, pendentes, bem, contaBens, executar, lerCsv, propor, valor, lerContas, MODELO, exemplo, demo, fimMes, somaMes };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof globalThis !== 'undefined' ? globalThis : this);
