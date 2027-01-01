'use strict';
{
const { CLASSES, TIPOS_CONTA, MOVIMENTOS, NATUREZAS, PLANOS, INICIOS, TAXAS_IVA, PESSOA, CARGOS, PAGAMENTOS, ANOS_BEM } = Config;
const DEMO = !!window.DEMO, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
/* h`...` protege tudo o que é inserido; o que já é HTML vem embrulhado por h ou por cru(). */
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const cru = s => new Html(s), val = x => Array.isArray(x) ? x.map(val).join('') : x instanceof Html ? x.s : x === false || x == null ? '' : esc(x);
const h = (t, ...v) => new Html(t.reduce((a, s, i) => a + val(v[i - 1]) + s));
const nf = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }), nf0 = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', useGrouping: 'always', maximumFractionDigits: 0 });
const eur = c => nf.format((c || 0) / 100), eur0 = c => nf0.format(Math.round(c / 100) || 0), num = v => (v / 100).toFixed(2).replace('.', ',');
const hoje = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
const dt = (s, o = { day: 'numeric', month: 'short' }) => new Date(s + 'T12:00:00').toLocaleDateString('pt-PT', o), dtl = s => dt(s, { day: 'numeric', month: 'short', year: 'numeric' });
const mesNome = m => { const s = dt(m + '-15', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
const guarda = { get(k) { try { return JSON.parse(localStorage.getItem('contas.' + k)); } catch { return null; } }, set(k, v) { if (sim) return; try { localStorage.setItem('contas.' + k, JSON.stringify(v)); } catch {} } };

let sim = null, db, versao, eu, users = [], copia, vApp, blobs = {};
const S = { vista: 'painel', ent: '*', mes: hoje().slice(0, 7), q: '', tipo: '', nmov: 200, local: '', imp: null, blue: null, modo: 'semana', sem: null, pess: null, cab: 'diario', soman: false, hab: 'cal', ano: hoje().slice(0, 4), m1: 1, m2: +hoje().slice(5, 7) };

/* Ligação ao servidor. Na demonstração tudo corre aqui, em memória. */
async function api(m, u, b, tipo) {
  let r; try { r = await fetch('api/' + u, { method: m, headers: { 'x-contas': '1', ...(tipo ? { 'Content-Type': tipo } : b ? { 'Content-Type': 'application/json' } : {}) }, body: tipo ? b : b && JSON.stringify(b) }); }
  catch { throw new Error('Sem ligação ao servidor. Nada foi gravado.'); }
  const j = await r.json().catch(() => ({ erro: 'O servidor não respondeu como esperado.' }));
  if (r.status === 401 && u !== 'entrar') { entrada(j.instalar); throw new Error('Entra outra vez.'); }
  if (!r.ok) throw new Error(j.erro || 'Algo correu mal.'); return j;
}
async function op(nome, args) {
  if (sim) { const x = Core.executar(sim.db, nome, args); sim.mud.push(...x.mud); return x.r; }
  if (DEMO) return Core.executar(db, nome, args).r;
  const r = await api('POST', 'op', { op: nome, args });
  if (r.versao !== versao + 1) await carregar(); else { for (const { t, id, row } of r.mud) row ? db.t[t].set(id, row) : db.t[t].delete(id); versao = r.versao; }
  return r.r;
}
async function carregar() { const j = await api('GET', 'dados'); db = new Core.Repo(j.dados); versao = j.versao; eu = j.eu; users = j.users; copia = j.copia; vApp = j.app; }
/* Fotografias grandes são reduzidas antes de enviar. */
async function enviar(f) {
  if (!f || sim) return undefined;
  if (/^image\//.test(f.type)) try {
    const i = await createImageBitmap(f), k = Math.min(1, 1800 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    f = await new Promise(r => c.toBlob(r, 'image/jpeg', .82)) || f;
  } catch {}
  if (DEMO) { const n = 'demo' + Object.keys(blobs).length; blobs[n] = URL.createObjectURL(f); return n; }
  return (await api('POST', 'ficheiro', f, 'application/octet-stream')).file;
}
const verFicheiro = f => f && (!DEMO || blobs[f]) ? h`<a class="bt" href="${DEMO ? blobs[f] : 'api/ficheiro/' + f}" target="_blank" rel="noopener">Ver fatura</a>` : '';

let tAviso; const aviso = s => { $('#aviso').textContent = s; clearTimeout(tAviso); tAviso = setTimeout(() => $('#aviso').textContent = '', 3500); };
const g = (t, id) => db.get(t, id), nm = (t, id) => g(t, id)?.name || '—', E = () => db.all('entities');
/* Há oito cores. A partir da nona entidade, repetem-se. */
const cor = e => (e - 1) % 8 + 1, ent1 = () => S.ent === '*' ? E()[0]?.id : S.ent;
const pt = e => h`<i class="pt e${cor(e)}"></i>`, tag = e => h`<span class="tag e${cor(e)}">${nm('entities', e)}</span>`;
const ord = t => db.all(t).sort((a, b) => a.name.localeCompare(b.name, 'pt'));

/* Peças dos formulários */
const op1 = (v, l, s) => h`<option value="${v ?? ''}" ${cru(String(v ?? '') === String(s ?? '') ? 'selected' : '')}>${l}</option>`;
const campo = (l, inner, cls = '') => h`<label class="c ${cls}">${l}${inner}</label>`;
const inp = (n, v = '', x = '') => h`<input id="f-${n}" name="${n}" value="${v ?? ''}" ${cru(x)}>`;
const din = (n, v, x = '') => inp(n, v ? num(v) : '', 'inputmode="decimal" autocomplete="off" placeholder="0,00" ' + x);
/* Primeira conta de dinheiro de uma entidade. */
const conta1 = e => db.all('accounts').find(c => c.entity === e && !c.off && c.tipo === 'dinheiro')?.id;
const selContas = (n, s, vazio, so, todas) => h`<select id="f-${n}" name="${n}">${vazio && op1('', vazio, s)}${E().filter(e => !so || e.id === so).map(e => h`<optgroup label="${e.name}">${db.all('accounts').filter(c => c.entity === e.id && (c.id === s || (!c.off && (c.tipo === 'dinheiro' || (todas && c.tipo !== 'divida'))))).map(c => op1(c.id, nomeDin(c), s))}</optgroup>`)}</select>`;
const sel = (n, L, s, vazio) => h`<select id="f-${n}" name="${n}">${vazio !== undefined && op1('', vazio, s)}${L.map(x => op1(x.id, x.name, s))}</select>`;
const seg = (n, L, s, leg) => h`<fieldset class="c"><legend>${leg}</legend><div class="seg">${L.map(([v, l, e]) => h`<label><input type="radio" id="f-${n}-${v}" name="${n}" value="${v}" ${cru(String(v) === String(s) ? 'checked' : '')}>${e && pt(e)}${l}</label>`)}</div></fieldset>`;
/* Contas do plano. O número só aparece nas entidades que o pedem em Definições. */
const rot = c => Core.rotulo(db, c), numeros = e => !!g('entities', e)?.numeros, planoDin = id => g('plano', db.all('mapa').find(m => m.key === 'din:' + id)?.conta), nomeDin = c => c ? rot(planoDin(c.id)) || c.name : '—';
const grupos = (e, L) => { const G = new Map(); for (const c of L) { const m = Core.maeDe(db, e, c.code), k = m ? rot(m) : 'Outras'; G.set(k, [...G.get(k) || [], c]); } return [...G]; };
/* Opções para uma despesa (D), um rendimento (R) ou um bem (B), agrupadas como no plano. As mais usadas vêm primeiro. */
function opsConta(e, tipo, s, vazio) {
  const L = Core.contasPara(db, e, tipo), x = s && g('plano', s), n = {}; if (x && !L.includes(x)) L.push(x);
  if (tipo !== 'B' && L.length > 10) for (const m of db.all('moves').filter(m => m.type === tipo && m.entity === e).slice(-300)) n[m.conta] = (n[m.conta] || 0) + 1;
  const T = L.filter(c => n[c.id]).sort((a, b) => n[b.id] - n[a.id]).slice(0, 6);
  return h`${vazio && op1('', vazio, s)}${T.length > 1 && h`<optgroup label="Mais usadas">${T.map(c => op1(c.id, rot(c)))}</optgroup>`}${grupos(e, L).map(([k, C]) => h`<optgroup label="${k}">${C.map(c => op1(c.id, rot(c), s))}</optgroup>`)}`;
}
const cxConta = cru('<div class="c" id="cx-conta"></div>'), lembra = (e, tipo, id) => id && guarda.set('contas', { ...guarda.get('contas'), [tipo + e]: id });
/* A lista de contas segue a entidade e o tipo escolhidos. Ao mudar de entidade, procura a conta com o mesmo nome. */
function mudaConta(f, e, tipo, ini) {
  const cx = $('#cx-conta', f), k = tipo + e, v = cx.dataset.k; if (v === k) return; const J = cx.vistas ||= {}, antes = v && N(f.conta.value); if (v) J[v] = antes;
  const u = guarda.get('contas')?.[k], s = J[k] || (v ? v[0] === tipo && antes && Core.equivalente(db, e, antes, tipo)?.id : ini) || (Core.contasPara(db, e, tipo).some(c => c.id === u) ? u : null);
  cx.dataset.k = k; cx.innerHTML = campo(MOVIMENTOS[tipo].conta, h`<select id="f-conta" name="conta">${opsConta(e, tipo, s, s ? '' : 'Escolhe a conta')}</select>`);
  if (!Core.contasPara(db, e, tipo).length) cx.insertAdjacentHTML('beforeend', h`<p class="dica">${nm('entities', e)} ainda não tem contas destas. <button type="button" class="bt" data-a="criaconta:${tipo}:${e}" style="margin-top:8px">Criar conta</button></p>`);
}
/* Nos lançamentos manuais escreve-se a conta e a lista filtra. */
const contaTxt = id => { const c = id && g('plano', id); if (!c) return ''; if (numeros(c.entity)) return rot(c); const m = Core.folhasDe(Core.planoDe(db, c.entity)).some(x => x.id !== c.id && x.name === c.name) && Core.maeDe(db, c.entity, c.code); return c.name + (m ? ` (${m.name})` : ''); };
const listaPlano = (e, id) => h`<datalist id="${id}">${Core.folhasDe(Core.planoDe(db, e)).map(c => h`<option value="${contaTxt(c.id)}"></option>`)}</datalist>`;
const contaPor = (e, t) => { t = String(t || '').trim(); if (!t) return null; const F = Core.folhasDe(Core.planoDe(db, e)), i = x => x.toLowerCase() === t.toLowerCase(), c = F.find(c => i(contaTxt(c.id))) || F.find(c => c.code === t.split(/\s/)[0]) || F.find(c => i(c.name)); if (!c) throw new Error('Não encontro essa conta no plano: ' + t); return c.id; };
const ivaT = (v, t) => Math.round(v * t / (100 + t));
const camposIva = (m, t0) => { const t = m ? (m.iva ? TAXAS_IVA.find(t => ivaT(m.amount, t) === m.iva) || 'x' : '0') : t0 || '0'; return h`${campo('IVA incluído', h`<select id="f-ivat" name="ivat">${[['0', 'Não separar IVA'], ...TAXAS_IVA.map(t => [t, t + ' %']), ['x', 'Outro valor']].map(([v, l]) => op1(v, l, t))}</select>`, 'm so-iva')}${campo('Valor do IVA', din('iva', m?.iva), 'm so-ivax')}<p class="dica" id="dica-iva" role="status"></p>`; };
const lerIva = (o, v) => !g('entities', N(o.entity)).iva || o.ivat === '0' ? 0 : o.ivat === 'x' ? dinh(o.iva, 1) : ivaT(v, +o.ivat);
function mudaIva(f, o) { const tem = !!g('entities', N(o.entity)).iva; $$('.so-iva', f).forEach(x => x.hidden = !tem); $$('.so-ivax', f).forEach(x => x.hidden = !tem || o.ivat !== 'x'); let t = ''; try { const v = Core.valor(o.amount), i = v && lerIva(o, v); if (i) t = `Sem IVA ${eur(v - i)}, IVA ${eur(i)}`; } catch {} $('#dica-iva').textContent = t; }
const segEnt = (n, s, leg) => seg(n, E().map(e => [e.id, e.name, e.id]), s, leg);
const fich = (n = 'file') => campo('Fatura (fotografia ou PDF)', inp(n, '', 'type="file" accept="image/*,application/pdf"'));

/* Setinha para trás: 'ecras' guarda os ecrãs por onde se passou; 'janelas' as janelas abertas a partir de outra. */
const ecras = [], janelas = []; let janela = null, nAbrir = 0;
const DO_ECRA = ['vista', 'ent', 'conta', 'cab', 'hab', 'q', 'tipo', 'local', 'nmov', 'mes', 'ano', 'm1', 'm2', 'modo', 'sem', 'soman'], ecra = () => ({ ...Object.fromEntries(DO_ECRA.map(k => [k, S[k]])), y: scrollY });
const qual = x => [x.vista, x.vista === 'movs' && x.conta, x.vista === 'contab' && x.cab, x.vista === 'horas' && x.hab].join('|');
const seta = (a, L) => h`<button type="button" class="ic volta" data-a="${a}" aria-label="Voltar atrás" title="Voltar atrás" ${cru(L.length ? '' : 'hidden')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7"/></svg></button>`;
const setas = () => { for (const [a, L] of [['volta', ecras], ['voltaj', janelas]]) $$(`[data-a="${a}"]`).forEach(b => b.hidden = !L.length); };
/* Corre uma ação e lembra-se de onde se vinha. */
async function navega(a, x) {
  if (a === 'volta' || a === 'voltaj') { await A[a](); return setas(); }
  const antes = ecra(), aberta = folha.open, n = nAbrir; if (!aberta) { janelas.length = 0; janela = null; }
  try { await A[a](...x); } finally {
    if (qual(antes) !== qual(S)) { ecras.push(antes); if (ecras.length > 50) ecras.shift(); }
    if (!folha.open) { janelas.length = 0; janela = null; } else if (n !== nAbrir) { if (aberta && janela) janelas.push(janela); janela = [a, x]; }
    setas();
  }
}
const folha = $('#folha'); let aoEnviar = null, aoMudar = null;
function abrir(titulo, corpo) {
  folha.innerHTML = h`<div class="folha-c">${seta('voltaj', janelas)}<h2 id="folha-t">${titulo}</h2><button class="ic" data-a="fechar" aria-label="Fechar">×</button></div>${corpo}`; aoEnviar = aoMudar = null; nAbrir++;
  if (!folha.open) folha.showModal(); folha.scrollTop = 0;
}
function formulario(titulo, corpo, fn, { botao = 'Guardar', extra = '', muda, doc } = {}) {
  abrir(titulo, h`<form class="f" novalidate>${corpo}${doc && h`<details class="doc" ${cru(guarda.get('doc') ? 'open' : '')}><summary>Contabilidade</summary><div id="doc" role="status"></div></details>`}<p class="erro" role="alert"></p><div class="pe">${extra}<button class="bt p">${botao}</button></div></form>`);
  aoEnviar = fn; aoMudar = (f, alvo) => { muda?.(f, alvo); if (doc) { clearTimeout(tDoc); tDoc = setTimeout(() => mostraDoc(doc), alvo ? 150 : 0); } }; aoMudar($('form', folha));
  $('.doc', folha)?.addEventListener('toggle', ev => { guarda.set('doc', ev.target.open); mostraDoc(doc); }); if (matchMedia('(pointer:fine)').matches) $('form input:not([type=radio],[type=file],[type=checkbox])', folha)?.focus();
}
/* Mostra o lançamento enquanto se preenche: faz a operação numa cópia dos dados e lê o que lá ficou. */
let tDoc;
async function mostraDoc(tipo) {
  const f = $('form', folha), cx = $('#doc'); if (!f || !cx || !cx.parentNode.open) return; const o = ler(f); for (const k of ['desc', 'name']) if (k in o && !o[k].trim()) o[k] = '…';
  let D = [], er = ''; sim = { db: new Core.Repo(db.dump()), mud: [] };
  try { await aoEnviar(o, f); const S = new Set(sim.mud.filter(m => m.row).map(m => m.t + ':' + m.id)); D = Core.documentos(sim.db, x => S.has(x.src) && (tipo !== 'data' || x.d === o.date)); } catch (e) { er = e.message; } finally { sim = null; }
  cx.innerHTML = er ? h`<p class="dim">O lançamento aparece aqui quando os dados estiverem completos.</p>` : D.length ? h`${D.sort((a, b) => a.d.localeCompare(b.d)).map(tabDoc)}` : h`<p class="dim">Isto não gera nenhum lançamento.</p>`;
}
const tabDoc = d => h`<table class="tdoc"><caption>${tag(d.e)} ${dtl(d.d)}</caption><thead><tr><th>Conta</th><th class="v">Débito</th><th class="v">Crédito</th></tr></thead><tbody>${d.linhas.map(l => h`<tr class="${l.v < 0 ? 'cr' : ''}"><td>${l.code && numeros(d.e) && h`<b class="num">${l.code}</b> `}${l.name}</td><td class="v">${l.v > 0 ? eur(l.v) : ''}</td><td class="v">${l.v < 0 ? eur(-l.v) : ''}</td></tr>`)}</tbody></table>`;
const fechar = () => { folha.close(); folha.innerHTML = ''; };
const ler = f => { const o = Object.fromEntries(new FormData(f)); for (const c of $$('input[type=checkbox]', f)) o[c.name] = c.checked; return o; };
const N = s => s ? +s : null, dinh = (s, vazio) => { if (vazio && !String(s).trim()) return 0; const v = Core.valor(s); if (v === null) throw new Error('Valor inválido: ' + (s || 'em branco')); return v; };
const quant = s => { const v = parseFloat(String(s).replace(',', '.')); if (!isFinite(v)) throw new Error('Quantidade inválida.'); return v; };
folha.addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.target, b = $('.pe .p', f); if (b.disabled) return; b.disabled = true; $('.erro', f).textContent = '';
  try { const m = await aoEnviar(ler(f), f); if (m !== false) { fechar(); desenhar(); if (m) aviso(m); } } catch (e) { const p = $('.erro', f); if (p) { p.textContent = e.message; p.scrollIntoView({ block: 'nearest' }); } } finally { b.disabled = false; }
});
folha.addEventListener('input', ev => aoMudar?.($('form', folha), ev.target));
folha.addEventListener('click', ev => { if (ev.target === folha) fechar(); });
function confirmar(titulo, texto, botao, fn) { formulario(titulo, h`<p>${texto}</p>`, fn, { botao }); }

/* Comprei algo: um só formulário para despesas e bens. */
function comprei(kind = 'despesa', pre = {}) {
  const u = guarda.get('compra') || {}, ent = S.ent !== '*' ? S.ent : u.entity && g('entities', u.entity) ? u.entity : ent1(), conta = g('accounts', u.account) ? u.account : conta1(ent);
  formulario('Comprei algo', h`
    ${campo('O que foi', inp('desc', pre.desc, 'autocomplete="off" placeholder="PC, supermercado, toner…"'))}
    ${campo('Valor', din('amount', pre.amount, 'class="grande"'))}
    ${campo('Quem pagou', selContas('account', conta, 'Ainda não está pago'))}
    ${segEnt('entity', ent, 'De quem é')}
    <p class="dica" id="dica" role="status"></p>${camposIva(null, u.ivat)}
    ${seg('kind', [['despesa', 'Despesa'], ['bem', 'Bem para guardar']], kind, 'Tipo de compra')}
    ${cxConta}
    ${campo('Quem usa', sel('user', ord('people'), null, 'Ninguém'), 'm so-bem')}${campo('Onde está', sel('place', ord('places'), null, 'Sem local'), 'm so-bem')}
    ${campo('Data', inp('date', hoje(), 'type="date"'), 'm')}${campo('Pagar até', inp('due', '', 'type="date"'), 'm so-due')}${campo('Garantia até', inp('warranty', '', 'type="date"'), 'm so-bem')}
    ${campo('Perde valor em quantos anos', inp('life', ANOS_BEM, 'inputmode="numeric"'), 'so-bem')}
    ${campo('Fornecedor', inp('party', '', 'list="forn"'), 'm')}${campo('Número de série', inp('serial'), 'm so-bem')}
    ${fich()}${datForn()}`,
    async (o, f) => {
      const a = { ...o, amount: dinh(o.amount), account: N(o.account), entity: N(o.entity), conta: N(o.conta), place: N(o.place), user: N(o.user), life: Math.round(+o.life || 0) };
      if (!o.desc.trim()) throw new Error('Falta dizer o que foi.');
      a.iva = lerIva(o, a.amount);
      a.file = await enviar($('[name=file]', f).files[0]) || null; await op('compra', a); lembra(a.entity, a.kind === 'bem' ? 'B' : 'D', a.conta); guarda.set('compra', { entity: a.entity, account: a.account, ivat: g('entities', a.entity).iva ? o.ivat : u.ivat });
      return a.kind === 'bem' ? 'Compra registada e bem criado' : 'Despesa registada';
    }, { doc: 1, muda(f) {
      const o = ler(f), mostra = (c, s) => $$('.' + c, f).forEach(x => x.hidden = !s); mostra('so-bem', o.kind === 'bem'); mostra('so-due', !o.account);
      mudaIva(f, o); mudaConta(f, N(o.entity), o.kind === 'bem' ? 'B' : 'D');
      $('#dica').innerHTML = frase(N(o.entity), N(o.account), Core.valor(o.amount), -1);
    } });
}
const datForn = () => h`<datalist id="forn">${[...new Set(db.all('moves').map(m => m.party).filter(Boolean))].sort().map(x => h`<option>${x}</option>`)}</datalist>`;
function frase(ent, conta, v, sinal) {
  const p = conta && g('accounts', conta)?.entity, q = v ? eur(Math.abs(v)) : 'este valor';
  if (!conta) return sinal < 0 ? 'Fica na lista de pagamentos por fazer.' : 'Fica na lista de valores por receber.';
  if (p === ent) return ''; return val(sinal < 0 ? h`${tag(ent)} fica a dever ${q} a ${tag(p)}` : h`${tag(p)} fica a dever ${q} a ${tag(ent)}`);
}
/* Despesa ou rendimento simples, e edição de qualquer movimento. */
function movimento(tipo, m) {
  if (m?.type === 'T') return transferencia(m); if (m?.type === 'I') return ivaEstado(m); if (m?.type === 'V') return editaVenda(m);
  const R = tipo === 'R', B = tipo === 'B', ent = m?.entity || (S.ent !== '*' ? S.ent : 1);
  formulario(m ? (R ? 'Editar rendimento' : B ? 'Editar compra do bem' : 'Editar despesa') : 'Recebi dinheiro', h`
    ${campo(R ? 'De quê' : 'O que foi', inp('desc', m?.desc, 'autocomplete="off"'))}${campo('Valor', din('amount', m?.amount, 'class="grande"'))}
    ${campo(R ? 'Onde entrou' : 'Quem pagou', selContas('account', m ? m.account : conta1(ent), R ? 'Ainda não recebi' : 'Ainda não está pago'))}
    ${segEnt('entity', ent, R ? 'De quem é o rendimento' : 'De quem é')}<p class="dica" id="dica" role="status"></p>${camposIva(m, R ? guarda.get('ivaR') : 0)}
    ${cxConta}
    ${campo('Data', inp('date', m?.date || hoje(), 'type="date"'), 'm')}${campo(R ? 'Recebido em' : 'Pago em', inp('paid', m?.paid || '', 'type="date"'), 'm so-paid')}${campo(R ? 'Receber até' : 'Pagar até', inp('due', m?.due || '', 'type="date"'), 'm so-due')}
    ${campo(R ? 'Cliente ou origem' : 'Fornecedor', inp('party', m?.party, 'list="forn"'))}${campo('Notas', h`<textarea id="f-note" name="note">${m?.note}</textarea>`)}${fich()}${m && verFicheiro(m.file)}${datForn()}`,
    async (o, f) => { const file = await enviar($('[name=file]', f).files[0]);
      if (!o.desc.trim()) throw new Error('Falta a descrição.');
      const amount = dinh(o.amount); if (R && g('entities', N(o.entity)).iva) guarda.set('ivaR', o.ivat);
      await op('movimento', { ...o, id: m?.id, type: m?.type || 'R', amount, iva: lerIva(o, amount), conta: N(o.conta), account: N(o.account), entity: N(o.entity), file }); lembra(N(o.entity), tipo, N(o.conta)); return m ? 'Alterações guardadas' : 'Rendimento registado'; },
    { doc: 1, extra: m ? h`${B && h`<button type="button" class="bt" data-a="bem:${m.asset}">Ver bem</button>`}${m.type === 'D' && h`<button type="button" class="bt" data-a="tornarbem:${m.id}">Transformar em bem</button>`}<button type="button" class="bt mau" data-a="apagar:moves:${m.id}">Apagar</button>` : '', muda(f) { const o = ler(f); $$('.so-due', f).forEach(x => x.hidden = !!o.account); $$('.so-paid', f).forEach(x => x.hidden = !o.account || !m); mudaIva(f, o); mudaConta(f, N(o.entity), tipo, B ? g('assets', m.asset).conta : m?.conta); $('#dica').innerHTML = frase(N(o.entity), N(o.account), Core.valor(o.amount), R ? 1 : -1); } });
}
function transferencia(m, pre = {}) {
  const x = m || pre, cb = Core.contaBens(db, m), C = db.all('accounts').filter(c => !c.off && c.tipo === 'dinheiro');
  formulario(m ? 'Editar transferência' : pre.titulo || 'Passei dinheiro', h`
    ${campo('Valor', din('amount', x.amount, 'class="grande"'))}${campo('Saiu de', selContas('account', x.account || conta1(ent1()), null, null, true))}${campo('Entrou em', selContas('to', x.to || C.find(c => c.id !== conta1(ent1()))?.id, null, null, true))}
    <div class="c so-nat">${campo('Motivo', h`<select id="f-nature" name="nature">${Object.entries(NATUREZAS).map(([k, v]) => op1(k, v, x.nature || 'divida'))}</select>`)}</div><p class="dica" id="dica" role="status"></p>
    ${campo('Data', inp('date', x.date || hoje(), 'type="date"'))}${campo('Descrição', inp('desc', x.desc))}`,
    async o => { await op('movimento', { ...o, id: m?.id, type: 'T', amount: dinh(o.amount), account: N(o.account), to: N(o.to) }); return m ? 'Alterações guardadas' : 'Transferência registada'; },
    { doc: 1, extra: m ? h`${cb && h`<button type="button" class="bt" data-a="${cb === 'compra' ? 'tornarbem' : 'tornarvenda'}:${m.id}">${cb === 'compra' ? 'Transformar em bem' : 'É a venda de um bem'}</button>`}<button type="button" class="bt mau" data-a="apagar:moves:${m.id}">Apagar</button>` : '', muda(f) {
      const o = ler(f), p = g('accounts', N(o.account))?.entity, q = g('accounts', N(o.to))?.entity, dif = p !== q; $('.so-nat', f).hidden = !dif;
      const B = Core.balanco(db, '9999-12-31'), d = (B[p]?.ic[q] || 0), v = Core.valor(o.amount) || 0;
      $('#dica').innerHTML = !dif ? '' : o.nature === 'divida' ? val(m ? h`Conta como empréstimo ou reembolso entre ${tag(p)} e ${tag(q)}` : d + v > 0 ? h`${tag(q)} fica a dever ${eur(d + v)} a ${tag(p)}` : d + v < 0 ? h`${tag(p)} ainda fica a dever ${eur(-d - v)} a ${tag(q)}` : h`${tag(p)} e ${tag(q)} ficam sem dívidas entre si`) : val(h`Sai do património de ${tag(p)} e entra no de ${tag(q)}, sem criar dívida`);
    } });
}
function ivaEstado(m, pre = {}) {
  const x = m || pre, ent = x.entity || E().find(e => e.iva)?.id || ent1();
  formulario(m ? 'Editar IVA' : 'IVA com o Estado', h`${seg('recebe', [['0', 'Paguei'], ['1', 'Recebi reembolso']], x.recebe ? 1 : 0, 'O que aconteceu')}${campo('Valor', din('amount', x.amount, 'class="grande"'))}${campo('Conta', selContas('account', x.account || conta1(ent)))}${campo('Data', inp('date', x.date || hoje(), 'type="date"'))}${campo('Descrição', inp('desc', x.desc, 'placeholder="IVA do 4.º trimestre"'))}`,
    async o => { await op('movimento', { id: m?.id, type: 'I', entity: ent, amount: dinh(o.amount), account: N(o.account), date: o.date, desc: o.desc, recebe: o.recebe === '1' }); return 'IVA registado'; }, { doc: 1, extra: m ? h`<button type="button" class="bt mau" data-a="apagar:moves:${m.id}">Apagar</button>` : '' });
}
const editaVenda = m => formulario(m.amount ? 'Editar venda' : 'Editar abate', h`${campo('Valor recebido', din('amount', m.amount, 'class="grande"'))}${campo('Onde entrou', selContas('account', m.account, 'Não houve dinheiro'))}${campo('Data', inp('date', m.date, 'type="date"'))}`,
  async o => { await op('movimento', { id: m.id, date: o.date, desc: m.desc, amount: dinh(o.amount, 1), account: N(o.account), note: m.note }); return 'Alterações guardadas'; }, { doc: 1, extra: h`<button type="button" class="bt" data-a="bem:${m.asset}">Ver bem</button><button type="button" class="bt mau" data-a="apagar:moves:${m.id}">Anular venda</button>` });
function pagar(p) {
  const soE = p.t === 'payroll' && p.parte === 'liquido' ? p.entity : null, pes = p.t === 'payroll' && g('people', g('payroll', p.id).person), dest = soE && pes.entity && pes.entity !== p.entity ? pes.entity : null;
  formulario(p.sinal > 0 ? 'Já recebi' : 'Já paguei', h`<p><b>${p.desc}</b><br><span class="dim">${eur(p.amount)}</span></p>${campo(p.sinal > 0 ? 'Onde entrou' : 'De que conta saiu', selContas('account', conta1(p.entity), null, soE))}${dest && campo('Em que conta entrou', selContas('to', null, null, dest))}
    <p class="dica" id="dica" role="status"></p>${campo('Data', inp('date', hoje(), 'type="date"'))}`,
    async o => { await op('pagar', { t: p.t, id: p.id, ids: p.ids, parte: p.parte, date: o.date, account: N(o.account), to: N(o.to) }); return p.sinal > 0 ? 'Recebimento registado' : 'Pagamento registado'; }, { doc: 'data', botao: 'Registar', muda(f) { $('#dica').innerHTML = frase(p.entity, N(ler(f).account), p.amount, p.sinal); } });
}

/* Bens */
function verBem(id) {
  const b = Core.bem(db, g('assets', id), hoje()), c = b.compra, p = [];
  p.push([b.date, c ? h`Comprado por ${eur(b.custo)}${b.pagou ? h`, pago por ${tag(b.pagou)}` : ', ainda por pagar'}` : h`Registado com o valor de ${eur(b.custo)}`]);
  for (const e of b.ev || []) { if (e.owner) p.push([e.date, h`Passou a ser de ${tag(e.owner)}`]); if (e.place !== undefined) p.push([e.date, 'Foi para: ' + (e.place ? nm('places', e.place) : 'sem local')]); if (e.user !== undefined) p.push([e.date, e.user ? 'Passou a ser usado por ' + nm('people', e.user) : 'Deixou de ter utilizador']); }
  const v = db.all('moves').find(m => m.type === 'V' && m.asset === id); if (v) p.push([v.date, v.amount ? h`Vendido por ${eur(v.amount)}` : 'Abatido']);
  abrir(b.name, h`<div class="corpo"><dl class="ficha"><dt>É de</dt><dd>${tag(b.dono)}</dd><dt>Conta</dt><dd>${rot(g('plano', b.conta)) || '—'}</dd><dt>Quem pagou</dt><dd>${b.pagou ? tag(b.pagou) : c ? 'Por pagar' : 'Já existia'}</dd><dt>Onde está</dt><dd>${v ? '—' : b.local ? nm('places', b.local) : 'Sem local'}</dd><dt>Quem usa</dt><dd>${b.quem ? nm('people', b.quem) : 'Ninguém'}</dd>
    <dt>Valor de compra</dt><dd class="num">${eur(b.custo)}</dd><dt>Valor atual</dt><dd><span class="num">${eur(b.valor)}</span>${b.life ? h` <span class="dim">(perde valor em ${b.life} ${b.life === 1 ? 'ano' : 'anos'})</span>` : ''}</dd>${b.warranty && h`<dt>Garantia</dt><dd>${b.warranty < hoje() ? 'Terminou em ' : 'Até '}${dtl(b.warranty)}</dd>`}${b.serial && h`<dt>N.º de série</dt><dd>${b.serial}</dd>`}${b.note && h`<dt>Notas</dt><dd>${b.note}</dd>`}</dl>
    <div><h2>Histórico</h2><ol class="passos" style="margin-top:12px">${p.map(([d, t]) => h`<li><span class="dim peq">${dtl(d)}</span><br>${t}</li>`)}</ol></div>
    <div class="bts">${!v && h`<button class="bt p" data-a="mover:${id}">Mudar local, uso ou dono</button><button class="bt" data-a="vender:${id}">Vender ou abater</button>`}${verFicheiro(b.file || c?.file)}<button class="bt" data-a="editabem:${id}">Editar ficha</button>${c && h`<button class="bt" data-a="mov:${c.id}">Editar compra</button>`}<button class="bt mau" data-a="apagar:assets:${id}">Apagar</button></div></div>`);
}
function tornarBem(id) {
  const m = g('moves', id), T = m.type === 'T', e = T ? g('accounts', m.to).entity : m.entity;
  formulario('Transformar em bem', h`<p>${T ? 'A transferência' : 'A despesa'} de <b class="num">${eur(m.amount)}</b> de ${dtl(m.date)} passa a compra de um bem. ${T ? h`O valor fica na ficha do bem.` : h`Deixa de contar como gasto em ${rot(g('plano', m.conta))}.`}</p>${campo('Nome do bem', inp('name', m.desc))}
    ${cxConta}${campo('Quem usa', sel('user', ord('people'), null, 'Ninguém'), 'm')}${campo('Onde está', sel('place', ord('places'), null, 'Sem local'), 'm')}
    ${campo('Perde valor em quantos anos', inp('life', T ? 0 : ANOS_BEM, 'inputmode="numeric"'), 'm')}${campo('Garantia até', inp('warranty', '', 'type="date"'), 'm')}<p class="dica">Com 0 anos, o bem mantém o valor.</p>${campo('Número de série', inp('serial'))}`,
    async o => { if (!o.name.trim()) throw new Error('Falta o nome do bem.'); await op('tornarBem', { ...o, id, conta: N(o.conta), user: N(o.user), place: N(o.place), life: Math.round(+o.life || 0) }); return T ? 'Transferência transformada em bem' : 'Despesa transformada em bem'; }, { doc: 1, botao: 'Transformar', muda(f) { mudaConta(f, e, 'B', T ? planoDin(m.to).id : null); } });
}
function tornarVenda(id) {
  const m = g('moves', id), c = g('accounts', m.account), L = db.all('assets').map(a => Core.bem(db, a, m.date)).filter(b => b.date <= m.date && b.dono === c.entity && !db.all('moves').some(x => x.type === 'V' && x.asset === b.id)).sort((a, b) => a.name.localeCompare(b.name));
  if (!L.length) return abrir('Venda de um bem', h`<div class="corpo"><p>Ainda não há nenhum bem de ${tag(c.entity)} comprado até ${dtl(m.date)}.</p><p>Abre primeiro a transferência da compra e escolhe "Transformar em bem". Depois volta aqui.</p></div>`);
  formulario('Venda de um bem', h`<p>Entraram <b class="num">${eur(m.amount)}</b> a ${dtl(m.date)}${m.desc && h`: ${m.desc}`}.</p>${campo('Que bem foi vendido', sel('asset', L, null, 'Escolhe o bem'))}<p class="dica" id="dica" role="status"></p>`,
    async o => { if (!o.asset) throw new Error('Escolhe o bem que foi vendido.'); await op('tornarVenda', { id, asset: N(o.asset) }); return 'Venda ligada ao bem'; },
    { doc: 1, botao: 'Ligar venda', muda(f) { const b = L.find(b => b.id === N(ler(f).asset)), d = b && m.amount - b.valor; $('#dica').innerHTML = !b ? '' : val(h`Valia ${eur(b.valor)}. ${d ? h`${d > 0 ? 'Ganho' : 'Perda'} de ${eur(Math.abs(d))}` : 'Sem ganho nem perda'}`); } });
}
function mover(id) {
  const b = Core.bem(db, g('assets', id), '9999-12-31');
  formulario('Mudar: ' + b.name, h`${campo('Onde está agora', sel('place', ord('places'), b.local, 'Sem local'))}${campo('Quem usa', sel('user', ord('people'), b.quem, 'Ninguém'))}${segEnt('owner', b.dono, 'De quem é')}${cxConta}<p class="dica" id="dica" role="status"></p>${campo('Data', inp('date', hoje(), 'type="date"'))}`,
    async o => { if (N(o.owner) !== b.dono && !o.conta) throw new Error('Falta escolher a conta.'); await op('mover', { id, date: o.date, place: N(o.place), user: N(o.user), owner: N(o.owner), conta: N(o.conta) }); return 'Alteração registada'; },
    { doc: 'data', muda(f) { const n = N(ler(f).owner); mudaConta(f, n, 'B', b.conta); $('#cx-conta', f).hidden = n === b.dono; const x = Core.bem(db, g('assets', id), hoje()); $('#dica').innerHTML = n === b.dono ? '' : val(h`${tag(n)} fica a dever ${eur(x.valor)} a ${tag(b.dono)}, o valor atual do bem`); } });
}
function editaBem(id) {
  const b = id && Core.bem(db, g('assets', id), '9999-12-31'), semCompra = !id || !db.all('moves').some(m => m.type === 'B' && m.asset === id);
  formulario(id ? 'Editar ficha' : 'Bem que já tinha', h`${campo('Nome', inp('name', b?.name))}${semCompra && campo('Valor', din('cost', b?.cost, 'class="grande"'))}${!id && h`${segEnt('owner', ent1(), 'De quem é')}${campo('Desde quando', inp('date', hoje(), 'type="date"'), 'm')}${campo('Onde está', sel('place', ord('places'), null, 'Sem local'), 'm')}${campo('Quem usa', sel('user', ord('people'), null, 'Ninguém'))}`}
    ${cxConta}${campo('Perde valor em quantos anos', inp('life', b?.life || 0, 'inputmode="numeric"'))}${campo('Garantia até', inp('warranty', b?.warranty || '', 'type="date"'), 'm')}${campo('Número de série', inp('serial', b?.serial), 'm')}${campo('Notas', h`<textarea id="f-note" name="note">${b?.note}</textarea>`)}${fich()}`,
    async (o, f) => { const file = await enviar($('[name=file]', f).files[0]); await op('bem', { ...o, id, file, conta: N(o.conta), life: Math.round(+o.life || 0), cost: semCompra ? dinh(o.cost, 1) : undefined, owner: N(o.owner), place: N(o.place), user: N(o.user) }); return id ? 'Ficha guardada' : 'Bem registado'; }, { doc: id ? undefined : 1, muda(f) { mudaConta(f, id ? b.dono : N(ler(f).owner), 'B', b?.conta); } });
}
const vender = id => { const b = Core.bem(db, g('assets', id), hoje()); formulario('Vender ou abater: ' + b.name, h`<p class="dim">Valor atual: ${eur(b.valor)}. Se foi para o lixo ou se perdeu, deixa o valor em branco.</p>${campo('Valor recebido', din('amount', 0, 'class="grande"'))}${campo('Onde entrou', selContas('account', conta1(b.dono)))}${campo('Data', inp('date', hoje(), 'type="date"'))}`,
  async o => { await op('vender', { id, date: o.date, amount: dinh(o.amount, 1), account: N(o.account) }); return 'Saída do bem registada'; }, { doc: 1, botao: 'Registar saída' }); };

/* Horas */
const soma = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, dSem = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7, segunda = d => soma(d, -dSem(d));
const hT = n => String(+(+n).toFixed(2)).replace('.', ','), hL = s => { s = String(s || '').trim().replace(',', '.'); if (!s) return 0; const m = s.match(/^(\d{1,2})[:h](\d{0,2})$/i), v = m ? +m[1] + (+m[2] || 0) / 60 : +s; if (!isFinite(v) || v < 0) throw new Error('Horas inválidas: ' + s); return +v.toFixed(2); };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
let cacheF = {}; /* limpa-se a cada desenho */
const feriado = d => (cacheF[d.slice(0, 4)] ||= Core.feriados(db, d.slice(0, 4)))[d];
const nDias = n => hT(n) + (n === 1 ? ' dia' : ' dias'), feriasDia = (p, d) => { const f = Core.feriasEm(db, p, d); return f && dSem(d) < 5 && !feriado(d) ? f : null; };
const intervalo = f => f.from === f.to ? `${+f.from.slice(8)} ${MES[+f.from.slice(5, 7) - 1]}${f.meio ? ', meio dia' : ''}` : `${+f.from.slice(8)} ${f.from.slice(0, 7) === f.to.slice(0, 7) ? '' : MES[+f.from.slice(5, 7) - 1] + ' '}a ${+f.to.slice(8)} ${MES[+f.to.slice(5, 7) - 1]}${f.from.slice(0, 4) === f.to.slice(0, 4) ? '' : ' ' + f.to.slice(0, 4)}`;
const diaDe = (p, d) => { const L = db.all('hours').filter(x => x.person === p && x.date === d), s = e => +L.filter(x => !!x.extra === e).reduce((a, x) => a + x.hours, 0).toFixed(2); return { date: d, n: s(false), x: s(true), desc: [...new Set(L.map(x => x.desc).filter(Boolean))].join('; ') }; };
const pessoaH = () => g('people', S.pess) || g('people', guarda.get('pessoa')) || ord('people')[0];
const periodo = () => { if (S.modo === 'semana') { const a = S.sem ||= segunda(hoje()); return [...Array(7)].map((_, i) => soma(a, i)); } const f = Core.fimMes(S.mes); return [...Array(+f.slice(8))].map((_, i) => S.mes + '-' + String(i + 1).padStart(2, '0')); };
function totais() {
  const p = pessoaH()?.id, D = periodo().map(d => diaDe(p, d)), n = D.reduce((a, x) => a + x.n, 0), x = D.reduce((a, y) => a + y.x, 0), m = S.modo === 'semana' ? S.sem.slice(0, 7) : S.mes, r = g('people', p), fe = D.reduce((a, y) => { const f = feriasDia(p, y.date); return a + (f ? f.meio ? .5 : 1 : 0); }, 0);
  $('#h-tot').innerHTML = h`<div class="dim">Horas normais<b class="num">${hT(n)} h</b></div><div class="dim">Horas extra<b class="num">${hT(x)} h</b></div><div class="dim">Total<b class="num">${hT(n + x)} h</b></div>${fe ? h`<div class="dim">Férias<b class="num">${nDias(fe)}</b></div>` : ''}${S.modo === 'semana' ? h`<div class="dim">Total em ${dt(m + '-15', { month: 'long' })}<b class="num">${hT(hMes(p, m))} h</b></div>` : ''}${r?.pay === 'hora' && r.rate ? h`<div class="dim">A ${eur(r.rate)} por hora<b class="num">${eur(Math.round((n + x) * r.rate))}</b></div>` : ''}`;
  for (const c of $$('[data-semana]')) { const a = c.dataset.semana, t = [...Array(7)].reduce((s, _, i) => { const d = soma(a, i); if (d.slice(0, 7) !== S.mes) return s; const y = diaDe(p, d); return s + y.n + y.x; }, 0); c.textContent = t ? hT(t) + ' h' : ''; }
}
/* Grava ao sair da célula, sem redesenhar, para não perder o que se está a escrever na seguinte. */
async function gravaDia(d, alvo) {
  const p = pessoaH().id, v = diaDe(p, d), le = (k, f) => { const i = $(`#${k}-${d}`); return i ? f(i.value) : undefined; }, er = $('#h-erro'); er.textContent = '';
  try { const n = le('h', hL) ?? v.n, x = le('x', hL) ?? v.x, desc = le('d', String) ?? v.desc; await op('dias', { person: p, dias: [{ date: d, n, x, desc }] }); if (alvo.dataset.k !== 'd' && document.activeElement !== alvo) alvo.value = alvo.dataset.k === 'x' ? (x ? hT(x) : '') : n ? hT(n) : ''; alvo.closest('.dia-c')?.classList.toggle('tem', n + x > 0); totais(); }
  catch (e) { er.textContent = e.message; if (alvo.dataset.k !== 'd') { const n = alvo.dataset.k === 'x' ? v.x : v.n; alvo.value = n ? hT(n) : ''; } }
}
/* Férias e feriados */
function ferias(id, pre = {}) {
  const x = id ? g('ferias', id) : pre, P = ord('people'); if (!P.length) return base('people');
  formulario(id ? 'Editar férias' : 'Marcar férias', h`${campo('Quem', sel('person', P, x.person || pessoaH()?.id))}${campo('Primeiro dia', inp('from', x.from || hoje(), 'type="date"'), 'm')}${campo('Último dia', inp('to', x.to || x.from || hoje(), 'type="date"'), 'm')}<label class="ck so-meio"><input type="checkbox" name="meio" id="f-meio" ${cru(x.meio ? 'checked' : '')}>Só meio dia</label><p class="dica" id="dica" role="status"></p>${campo('Notas', inp('note', x.note))}`,
    async o => { await op('ferias', { id, person: N(o.person), from: o.from, to: o.to, meio: o.meio, note: o.note }); return id ? 'Férias guardadas' : 'Férias marcadas'; },
    { extra: id ? h`<button type="button" class="bt mau" data-a="apagar:ferias:${id}">Apagar</button>` : '', muda(f, alvo) {
      if (alvo?.name === 'from' && f.to.value < f.from.value) f.to.value = f.from.value; const o = ler(f), um = o.from === o.to; $('.so-meio', f).hidden = !um; let t = '';
      if (o.from && o.to >= o.from && Date.parse(o.to) - Date.parse(o.from) < 367 * 864e5) {
        const D = Core.diasFerias(db, o), k = um && o.meio ? .5 : 1, p = N(o.person), hs = db.all('hours').filter(x => x.person === p && D.includes(x.date)).reduce((a, x) => a + x.hours, 0);
        t = !D.length ? 'Só há fins de semana e feriados neste período.' : `Conta ${nDias(D.length * k)}. ` + [...new Set(D.map(d => d.slice(0, 4)))].map(a => { const r = Core.saldoFerias(db, p, a, hoje(), id).falta - D.filter(d => d.startsWith(a)).length * k; return r < 0 ? `Passa ${nDias(-r)} do direito de ${a}.` : `Em ${a} ficam ${nDias(r)} por marcar.`; }).join(' ') + (hs ? ` Atenção: já há ${hT(hs)} h registadas nestes dias.` : '');
      } $('#dica').textContent = t;
    } });
}
const direito = (p, ano) => formulario(`Direito a férias em ${ano}`, h`<p><b>${nm('people', p)}</b></p>${campo('Dias úteis, com os que passaram do ano anterior', inp('dias', hT(Core.saldoFerias(db, p, ano, hoje()).direito), 'inputmode="decimal" class="grande"'))}`, async o => { await op('direito', { person: p, ano, dias: quant(o.dias) }); return 'Direito a férias guardado'; });
function feriadoF(id) {
  const x = id ? g('feriados', id) : {};
  formulario(id ? 'Editar feriado' : 'Registar feriado', h`${campo('Nome', inp('name', x.name, 'placeholder="Feriado municipal"'))}${campo('Dia', inp('date', x.date || S.ano + hoje().slice(4), 'type="date"'))}<label class="ck"><input type="checkbox" name="anual" id="f-anual" ${cru(id && !x.anual ? '' : 'checked')}>Repete-se todos os anos nesta data</label>`,
    async o => { await op('feriado', { id, name: o.name, date: o.date, anual: o.anual }); return 'Feriado guardado'; }, { extra: id ? h`<button type="button" class="bt mau" data-a="apagar:feriados:${id}">Apagar</button>` : '' });
}
/* Salários */
const hMes = (p, m) => +db.all('hours').filter(x => x.person === p && x.date.startsWith(m)).reduce((s, x) => s + x.hours, 0).toFixed(2);
function salario(id, pessoa) {
  const x = id && g('payroll', id), P = ord('people'); if (!P.length) return base('people'); const p0 = x ? x.person : pessoa || P[0].id, velho = x && Core.antigo(x);
  const pct = (v, t) => Math.round(v * (+t || 0) / 100), sug = p => { const q = g('people', p), gross = q.pay === 'hora' ? Math.round(hMes(p, S.mes) * q.rate) : q.gross; return { gross, sub: q.sub, irs: q.pay === 'hora' ? 0 : q.irs, ss: pct(gross, q.tss), sse: pct(gross, q.tsse) }; };
  const s = x ? { sub: 0, irs: 0, ss: velho ? pct(x.gross, PESSOA.tss) : x.ss, sse: velho ? x.cost - x.gross : x.sse, ...x } : sug(p0); if (velho) s.irs = Math.max(0, x.gross - x.net - s.ss);
  const aberto = x ? [x.paid && ['liquido', 'do líquido'], ...Core.partesEstado(x).filter(q => x[q[2] + '_paid']).map(q => [q[0], { irs: 'do IRS', ss: 'da Segurança Social', sep: 'ao Estado' }[q[0]]])].filter(Boolean) : [], mexido = new Set(x ? ['ss', 'sse'] : []);
  formulario(id ? 'Editar salário' : 'Lançar salário', h`${campo('Quem', sel('person', P, p0))}${campo('Mês', inp('month', x?.month || S.mes, 'type="month"'))}${segEnt('entity', x?.entity || ent1(), 'Quem paga')}
    ${velho && h`<p class="dica">Este salário foi lançado sem separar os impostos. Confirma os valores com o recibo e guarda.</p>`}
    ${campo('Salário bruto', din('gross', s.gross, 'class="grande"'))}${campo('Segurança Social', din('ss', s.ss), 'm')}${campo('IRS', din('irs', s.irs), 'm')}
    <div class="recibo" id="recibo" role="status"></div>${campo('Subsídios sem descontos (alimentação, ajudas)', din('sub', s.sub))}${campo('Segurança Social de quem paga', din('sse', s.sse))}<p class="dica" id="custo" role="status"></p>
    ${aberto.length ? h`<div class="bts">${aberto.map(([k, l]) => h`<button type="button" class="bt" data-a="reabrir:payroll:${id}:${k}">Anular pagamento ${l}</button>`)}</div>` : ''}`,
    async o => { const v = Object.fromEntries(['ss', 'irs', 'sse', 'sub'].map(k => [k, dinh(o[k], 1)])); await op('salario', { id, person: N(o.person), entity: N(o.entity), month: o.month, gross: dinh(o.gross), ...v }); return id ? 'Salário guardado' : 'Salário lançado. Os pagamentos estão na lista'; },
    { doc: 1, extra: id ? h`<button type="button" class="bt mau" data-a="apagar:payroll:${id}">Apagar</button>` : '', muda(f, alvo) {
      const q = g('people', N(f.person.value)), poe = (k, v) => f[k].value = v ? num(v) : '';
      if (!id && alvo?.name === 'person') { const s = sug(q.id); mexido.clear(); for (const k of ['gross', 'sub', 'irs', 'ss', 'sse']) poe(k, s[k]); }
      if (alvo?.name === 'ss' || alvo?.name === 'sse') mexido.add(alvo.name);
      if (alvo?.name === 'gross') { const v = Core.valor(f.gross.value) || 0; if (!mexido.has('ss')) poe('ss', pct(v, q.tss)); if (!mexido.has('sse')) poe('sse', pct(v, q.tsse)); }
      const v = Object.fromEntries(['gross', 'ss', 'irs', 'sub', 'sse'].map(k => [k, Core.valor(f[k].value) || 0])), l = v.gross + v.sub - v.ss - v.irs;
      $('#recibo').innerHTML = h`<span>Bruto</span><b class="num">${eur(v.gross)}</b><span>Segurança Social</span><b class="num">-${eur(v.ss)}</b><span>IRS</span><b class="num">-${eur(v.irs)}</b>${v.sub ? h`<span>Subsídios</span><b class="num">+${eur(v.sub)}</b>` : ''}<strong>Líquido</strong><strong class="num">${eur(l)}</strong>`;
      $('#custo').textContent = `Custo total para quem paga: ${eur(v.gross + v.sub + v.sse)}. Ao Estado vão ${eur(v.ss + v.irs + v.sse)}.`;
    } });
}

/* Contabilidade */
const entC = ent1, pad = n => String(n).padStart(2, '0'), perC = () => [`${S.ano}-${pad(S.m1)}-01`, Core.fimMes(`${S.ano}-${pad(S.m2)}`)];
const saldo = v => v ? `${eur(Math.abs(v))} ${v > 0 ? 'D' : 'C'}` : eur(0);
function verConta(alvo) {
  const [de, ate] = perC(), x = Core.extrato(db, entC(), alvo, de, ate), n = x.linhas.length;
  abrir(x.conta ? nomeClasse(x.conta) : Core.nomeChave(db, alvo), h`<div class="corpo"><p class="dim">${dtl(de)} a ${dtl(ate)}. Saldo anterior: <b class="num">${saldo(x.inicial)}</b></p>${n ? h`<ul class="lista">${x.linhas.slice(-300).reverse().map(l => { const m = [l.src, l.d, entC()].join('|'), c = h`<span class="dim num" style="min-width:52px">${dt(l.d)}</span><span><b>${l.desc}</b><small>Saldo ${saldo(l.ac)}</small></span><span class="v">${eur(Math.abs(l.v))}<small>${l.v > 0 ? 'Débito' : 'Crédito'}</small></span>`; return h`<li><button class="linha" data-a="doc:${m}">${c}</button></li>`; })}</ul>${n > 300 ? h`<p class="dim">Mostra os últimos 300 de ${n}.</p>` : ''}` : h`<p class="dim">Sem movimentos neste período.</p>`}</div>`);
}
/* ---- Categoria de uma conta ----
   É o único sítio que mostra as classes do SNC e os tipos de conta: criar, editar, Bluecoins e CSV usam todos isto. As listas vêm de config.js. */
const nomeCl = (k, e) => { const c = e && db.all('plano').find(c => c.entity === e && c.code === k); return c ? nomeClasse(c) : CLASSES[k] ? Core.nomeClasse(k) : k + ' - Outras contas'; };
/* Uma conta simples também pode ir para uma classe que só exista no plano do contabilista, como a 9. */
const opsClasse = (e, s, todas) => { const K = new Set([...Object.keys(CLASSES), ...(todas ? db.all('plano').filter(c => c.entity === e).map(c => c.code[0]) : [])]); return [...K].map(k => op1(k, nomeCl(k, e), s)); };
const classeDest = d => Core.classeDe(d.split(':')[0]), temDin = t => t in TIPOS_CONTA;
/* O que uma conta com saldo inicial pode ser, dentro de uma classe. Com 'por', cada dívida diz já de que entidade é. */
const tiposDe = (k, por) => Object.entries(TIPOS_CONTA).filter(([, t]) => t.classe === k).flatMap(([t, x]) => t !== 'divida' ? [[t, x.nome]] : por ? E().filter(x => x.id !== por).map(x => ['divida:' + x.id, `Dívida: ${x.name} deve a ${nm('entities', por)}`]) : E().length > 1 ? [[t, x.nome]] : []);
const camposCat = (e, classe, nova) => h`${campo('Categoria', h`<select id="f-classe" name="classe">${opsClasse(e, classe, nova)}</select>`)}<div class="c" id="cx-tipo"></div>`;
/* Ao mudar a categoria, pergunta o que é só se houver mais do que uma hipótese. Uma conta nova também pode não ter saldo inicial. */
function mudaCat(f, tipo, nova) {
  const cx = $('#cx-tipo', f), k = f.classe.value;
  if (cx.dataset.k !== k) {
    const L = tiposDe(k).filter(([t]) => !nova || TIPOS_CONTA[t].criar), T = !nova ? L : L.length ? [...L, ['', 'Outra conta']] : [['', '']]; cx.dataset.k = k; cx.hidden = T.length < 2;
    cx.innerHTML = T.length > 1 ? campo('O que é', h`<select id="f-tipo" name="tipo">${T.map(([t, l]) => op1(t, l, tipo))}</select>`) : h`<input type="hidden" name="tipo" value="${T[0]?.[0] || tipo}">`;
  }
  const t = f.tipo.value; $$('.so-alvo', f).forEach(x => x.hidden = t !== 'divida'); $$('.so-din', f).forEach(x => x.hidden = !temDin(t)); return [k, t];
}
/* Uma classe do SNC mostra sempre o número, mesmo nas entidades que não mostram os das contas. */
const nomeClasse = c => c.code.length === 1 ? `${c.code} - ${c.name}` : rot(c);
/* Contas onde outra pode ficar dentro, com o desenho do plano. */
function opsMae(e, serve, s) {
  const pilha = [], B = Core.dinheiro(db);
  return Core.planoDe(db, e).map(c => { while (pilha.length && !c.code.startsWith(pilha.at(-1))) pilha.pop(); const n = pilha.length; pilha.push(c.code); return [c, n]; }).filter(([c]) => !c.off && !B.has(c.id) && serve(c)).map(([c, n]) => op1(c.id, '\u00a0'.repeat(n * 3) + nomeClasse(c), s));
}
const camposDin = (x, e) => h`<div class="c so-alvo">${segEnt('alvo', x.alvo || E().find(y => y.id !== e)?.id, 'Quem deve')}</div><div class="c so-din">${campo('Saldo inicial', inp('opening', num(x.opening || 0), 'inputmode="decimal"'))}${campo('Nessa data', inp('opening_date', x.opening_date || hoje().slice(0, 4) + '-01-01', 'type="date"'))}</div>`;
const lerDin = o => ({ tipo: o.tipo, alvo: N(o.alvo), opening: dinh(o.opening, 1), opening_date: o.opening_date });
function criaConta(tp = 'D', e = entC()) {
  const num1 = numeros(e), P = Core.planoDe(db, e), raiz = k => P.find(c => c.code === k);
  formulario('Criar conta', h`<p>${tag(e)}</p>${campo('Nome', inp('name', '', 'autocomplete="off"'))}${camposCat(e, Core.classeDe(tp), true)}<div class="c so-mae" id="cx-mae"></div>${num1 && h`<div class="c so-mae">${campo('Código', inp('code', '', 'autocomplete="off"'))}</div>`}${camposDin({}, e)}`, async o => {
    const din = temDin(o.tipo), code = o.code?.trim(); if (o.tipo === 'divida' || (din && !o.mae && !code)) { await op('base', { t: 'accounts', row: { ...lerDin(o), name: o.name, entity: e } }); return 'Conta criada'; }
    const x = await op('conta', { entity: e, name: o.name, mae: N(o.mae) || undefined, classe: o.classe, code: code || undefined, din: din ? lerDin(o) : undefined }); return x.geral ? `Conta criada. O que estava em ${x.mae} passou para ${x.geral}` : 'Conta criada'; },
    { botao: 'Criar', muda(f, alvo) {
      const [k, t] = mudaCat(f, tp, true), din = temDin(t), cx = $('#cx-mae', f); $$('.so-mae', f).forEach(x => x.hidden = t === 'divida');
      if (cx.dataset.t !== k + t) { cx.dataset.t = k + t; const L = t === 'divida' ? [] : opsDentro(e, k, din && t); cx.innerHTML = L.length ? campo('Dentro de', h`<select id="f-mae" name="mae">${L}</select>`) : ''; }
      cx.hidden ||= !cx.innerHTML;
      if (num1 && alvo?.name !== 'code') { const m = g('plano', N(f.mae?.value)) || (!din && raiz(k)); try { f.code.placeholder = m ? Core.codigoLivre(db, e, m, din) : din ? '' : k + '1'; } catch { f.code.placeholder = ''; } }
    } });
}
/* Onde uma conta nova pode ficar. Vazio quando não há o que escolher. */
function opsDentro(e, k, din) {
  const raiz = Core.planoDe(db, e).find(c => c.code === k), mae = din ? Core.maeBanco(db, e, din, '') : raiz, L = opsMae(e, c => c.code[0] === k, mae?.id);
  if (!mae && CLASSES[k] && L.length > (din ? 1 : 0)) return [op1('', din ? 'A app escolhe' : nomeCl(k, e), ''), ...L];
  return (din && !mae) || (L.length === 1 && raiz && CLASSES[k]) ? [] : L;
}
function editaConta(id) {
  if (!id) return criaConta();
  const c = g('plano', id), e = c.entity, d = g('accounts', Core.dinheiro(db).get(id)), num1 = numeros(e), folha1 = Core.folhasDe(Core.planoDe(db, e)).includes(c), mae = Core.maeDe(db, e, c.code), M = new Map(db.all('mapa').filter(m => m.entity === e).map(m => [m.key, m.conta])), K = Core.chaves(db, e).map(([t, L]) => [t, L.filter(k => M.has(k))]), aqui = K.flatMap(([, L]) => L).filter(k => M.get(k) === id);
  const maes = !num1 && folha1 && mae ? opsMae(e, x => x.id !== id && x.code[0] === c.code[0], mae.id) : [];
  formulario('Editar conta', h`${campo('Nome', inp('name', c.name, 'autocomplete="off"'))}${num1 && campo('Código', inp('code', c.code, 'autocomplete="off"'))}
    ${d && camposCat(e, Core.classeDe(d.tipo))}${maes.length > 1 && campo('Dentro de', h`<select id="f-mae" name="mae">${maes}</select>`, 'so-mae')}${d && camposDin(d, e)}${folha1 && h`<label class="ck"><input type="checkbox" name="off" id="f-off" ${cru(c.off ? 'checked' : '')}>Esconder esta conta nas listas</label>`}
    ${folha1 && !d && h`<details class="doc" ${cru(aqui.length ? 'open' : '')}><summary>Lançamentos automáticos</summary>${aqui.length ? h`<p>A app lança aqui sozinha: ${aqui.map(k => Core.nomeChave(db, k)).join(', ')}.</p>` : ''}${campo('Trazer outro para esta conta', h`<select id="f-auto" name="auto">${op1('', 'Nenhum', '')}${K.map(([t, L]) => h`<optgroup label="${t}">${L.filter(k => M.get(k) !== id).map(k => op1(k, `${Core.nomeChave(db, k)} (está em ${rot(g('plano', M.get(k)))})`))}</optgroup>`)}</select>`)}<p class="dica">A mudança vale também para o que já está registado.</p></details>`}`,
    async o => { const x = await op('conta', { id, entity: e, code: num1 ? o.code : undefined, mae: N(o.mae) || undefined, name: o.name, off: folha1 ? o.off : undefined, din: d ? lerDin(o) : undefined }); if (o.auto) await op('ligar', { entity: e, key: o.auto, conta: id }); return x.geral ? `Conta guardada. O que estava em ${x.mae} passou para ${x.geral}` : 'Conta guardada'; },
    { extra: h`<button type="button" class="bt mau" data-a="apagar:plano:${id}">Apagar</button>`, muda(f) { if (d) { mudaCat(f, d.tipo); $$('.so-mae', f).forEach(x => x.hidden = f.classe.value !== c.code[0]); } } }); /* ao mudar de categoria, a app escolhe o sítio */
}
const linhaM = (l = {}) => h`<div class="ml"><input class="ml-c" list="dl-man" autocomplete="off" placeholder="Conta" aria-label="Conta" value="${contaTxt(l.conta)}"><input class="ml-d" inputmode="decimal" autocomplete="off" placeholder="Débito" aria-label="Débito" value="${l.v > 0 ? num(l.v) : ''}"><input class="ml-k" inputmode="decimal" autocomplete="off" placeholder="Crédito" aria-label="Crédito" value="${l.v < 0 ? num(-l.v) : ''}"><button type="button" class="ic" data-a="tiralinha" aria-label="Tirar linha">×</button></div>`;
const somaM = f => $$('.ml', f).reduce((t, x) => [t[0] + (Core.valor($('.ml-d', x).value) || 0), t[1] + (Core.valor($('.ml-k', x).value) || 0)], [0, 0]);
function manual(id, pre) {
  const x = id ? g('manuais', id) : pre || {}, e = x.entity || entC(), L = x.linhas || [{}, {}];
  formulario(id ? 'Editar lançamento' : pre?.titulo || 'Novo lançamento', h`<p>${tag(e)}</p>${campo('Data', inp('date', x.date || hoje(), 'type="date"'), 'm')}${campo('Descrição', inp('desc', x.desc, 'autocomplete="off"'), 'm')}<div id="mls">${L.map(linhaM)}</div>${listaPlano(e, 'dl-man')}<div class="bts"><button type="button" class="bt" data-a="maislinha">Acrescentar linha</button><button type="button" class="bt" data-a="fechadif" id="fdif">Fechar diferença</button></div><div class="recibo" id="mtot" role="status"></div>${campo('Notas', inp('note', x.note))}${fich()}${id && verFicheiro(x.file)}`,
    async (o, f) => {
      const linhas = $$('.ml', f).map((m, i) => ({ t: $('.ml-c', m).value.trim(), d: $('.ml-d', m).value.trim(), k: $('.ml-k', m).value.trim(), i })).filter(l => l.t || l.d || l.k).map(l => { let conta; try { conta = contaPor(e, l.t); } catch (er) { throw new Error(`Linha ${l.i + 1}: ${er.message}`); } return { conta, deb: dinh(l.d, 1), cre: dinh(l.k, 1) }; });
      const file = await enviar($('[name=file]', f).files[0]); await op('manual', { id, entity: e, date: o.date, desc: o.desc, note: o.note, linhas, file }); return id ? 'Lançamento guardado' : 'Lançamento registado'; },
    { extra: id ? h`<button type="button" class="bt mau" data-a="apagar:manuais:${id}">Apagar</button><button type="button" class="bt" data-a="estornar:${id}">Estornar</button>` : '', muda(f, alvo) {
      const v = alvo?.value.trim(); if (v && alvo.matches('.ml-d')) $('.ml-k', alvo.parentNode).value = ''; if (v && alvo.matches('.ml-k')) $('.ml-d', alvo.parentNode).value = '';
      const [d, k] = somaM(f); $('#fdif').disabled = d === k; $('#mtot').innerHTML = h`<span>Débito</span><b class="num">${eur(d)}</b><span>Crédito</span><b class="num">${eur(k)}</b><strong class="${d === k ? '' : 'mau'}">${d === k ? 'Certo' : 'Diferença'}</strong><strong class="num ${d === k ? '' : 'mau'}">${eur(Math.abs(d - k))}</strong>`;
    } });
}
function verDoc(k) {
  const d = Core.documentos(db, x => [x.src, x.d, x.e].join('|') === k)[0]; if (!d) return; const [t, i] = d.src.split(':'), abre = { moves: 'mov', payroll: 'salario', assets: 'bem', amort: 'bem', accounts: 'contadin', manuais: 'manual' }[t];
  abrir(d.desc, h`<div class="corpo">${tabDoc(d)}<div class="bts"><button class="bt p" data-a="${abre}:${i}">${t === 'manuais' ? 'Editar lançamento' : 'Abrir registo'}</button></div></div>`);
}
/* Um só botão para os dois casos: o modelo CSV da app, que acrescenta contas, e o plano do contabilista, que também pode trocar o atual. */
const nomeTipo = t => TIPOS_CONTA[t]?.nome || Core.nomeClasse(Core.classeDe(t));
function importaPlano() {
  const e = entC();
  formulario('Importar contas: ' + nm('entities', e), h`<p>Descarrega o modelo, abre-o no Excel, troca os exemplos pelas tuas contas e escolhe aqui o ficheiro. Cada linha diz a categoria, de ${Object.keys(CLASSES)[0]} a ${Object.keys(CLASSES).at(-1)}. Nos bancos e no dinheiro, preenche também o tipo.</p>${DEMO ? '' : h`<button type="button" class="bt" data-a="csv:modelo" style="justify-self:start">Descarregar modelo (CSV)</button>`}${campo('Ficheiro', inp('pfile', '', 'type="file" accept=".xlsx,.csv,.txt,.xml"'))}${campo('Ou cola aqui, uma conta por linha', h`<textarea id="f-cola" name="cola" rows="4" placeholder="6241 Eletricidade"></textarea>`)}<p class="dica">Também lê o plano do contabilista, com código e nome: Excel (.xlsx), CSV ou SAF-T da contabilidade (.xml).</p>`,
    async (o, f) => {
      const fi = $('[name=pfile]', f).files[0], r = fi ? await lerFicheiro(fi) : { tabelas: [Core.tabela(o.cola)] }; let N;
      for (const t of r.tabelas) if ((N = Core.lerContas(t, hoje()))) break;
      if (N) {
        if (!N.length) throw new Error('O modelo não tem contas preenchidas.');
        formulario('Confirmar contas', h`<p><b>${N.length === 1 ? '1 conta lida' : N.length + ' contas lidas'}</b> para ${tag(e)}.</p><ul class="lista">${N.slice(0, 200).map(c => h`<li style="padding:8px 0"><b>${c.name}</b> <span class="dim">${nomeTipo(c.tipo)}${c.dentro ? ', dentro de ' + c.dentro : ''}${c.opening ? ', ' + eur(c.opening) : ''}</span></li>`)}</ul><p class="dica">As que já existem ficam como estão.</p>`,
          async () => { const r = await op('contasCsv', { entity: e, contas: N }); S.cab = 'plano'; return `${r.n} ${r.n === 1 ? 'conta criada' : 'contas criadas'}${r.existiam ? `, ${r.existiam} já ${r.existiam === 1 ? 'existia' : 'existiam'}` : ''}`; }, { botao: 'Criar contas' });
        return false;
      }
      const C = r.contas || r.tabelas.map(Core.lerPlano).sort((a, b) => b.length - a.length)[0];
      if (!C?.length) throw new Error('Não encontrei contas. Usa o modelo, ou uma lista com código e nome.');
      formulario('Confirmar plano', h`<p><b>${C.length} contas lidas</b> para ${tag(e)}.</p><ul class="lista">${C.slice(0, 6).map(c => h`<li style="padding:8px 0"><b class="num">${c.code}</b> ${c.name}</li>`)}</ul>${seg('modo', [['substituir', 'Trocar o plano atual'], ['juntar', 'Acrescentar']], 'substituir', 'O que fazer')}<p class="dica">Ao trocar, o que já está registado passa para a conta com o mesmo código ou a mais próxima. O que não tiver equivalente fica na conta antiga.</p>`,
        async o => { const r = await op('importarPlano', { entity: e, contas: C, modo: o.modo }); S.cab = 'plano'; return ['Plano importado', r.mudou && `${r.mudou} ${r.mudou === 1 ? 'conta passou' : 'contas passaram'} para a mais próxima`, r.ficou && `${r.ficou} ${r.ficou === 1 ? 'antiga ficou' : 'antigas ficaram'}, por não ter equivalente`].filter(Boolean).join('. '); }, { botao: 'Importar' });
      return false;
    }, { botao: 'Ler contas' });
}
/* Lê .xlsx sem bibliotecas: é um zip com ficheiros XML dentro. */
async function lerXlsx(buf) {
  const D = new DataView(buf), B = new Uint8Array(buf), td = new TextDecoder(); let e = buf.byteLength - 22; while (e >= 0 && D.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('Este ficheiro Excel não se consegue ler. Grava-o como .xlsx ou CSV.');
  const F = {}; for (let i = 0, p = D.getUint32(e + 16, true); i < D.getUint16(e + 10, true); i++) { const n = D.getUint16(p + 28, true); F[td.decode(B.subarray(p + 46, p + 46 + n))] = [D.getUint16(p + 10, true), D.getUint32(p + 20, true), D.getUint32(p + 42, true)]; p += 46 + n + D.getUint16(p + 30, true) + D.getUint16(p + 32, true); }
  const xml = async n => { const [c, t, o] = F[n], i = o + 30 + D.getUint16(o + 26, true) + D.getUint16(o + 28, true), b = B.slice(i, i + t); return new DOMParser().parseFromString(c ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : td.decode(b), 'text/xml'); };
  const el = (r, n) => [...r.getElementsByTagNameNS('*', n)], txts = r => el(r, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''), SS = F['xl/sharedStrings.xml'] ? el(await xml('xl/sharedStrings.xml'), 'si').map(txts) : [], T = [];
  for (const n of Object.keys(F).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()) T.push(el(await xml(n), 'row').map(r => { const L = []; for (const c of el(r, 'c')) { const col = [...(c.getAttribute('r') || '').replace(/\d/g, '')].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1, t = c.getAttribute('t'), v = el(c, 'v')[0]?.textContent ?? ''; let x = t === 's' ? SS[+v] : t === 'inlineStr' ? txts(c) : v; if (!t && /^-?\d{1,3}\.\d{3}$/.test(x)) x += '0'; L[col < 0 ? L.length : col] = x; } return Array.from(L, x => String(x ?? '').trim()); }));
  return T;
}
async function lerFicheiro(f) {
  const b = await f.arrayBuffer(), z = new Uint8Array(b, 0, Math.min(4, b.byteLength));
  if (z[0] === 0x50 && z[1] === 0x4b) return { tabelas: await lerXlsx(b) };
  if (z[0] === 0xd0 && z[1] === 0xcf) throw new Error('É um Excel antigo (.xls). Abre-o e grava como .xlsx ou CSV.');
  let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1252').decode(b); }
  if (/^\ufeff?\s*<\?xml|<AuditFile/.test(s.slice(0, 500))) { const X = new DOMParser().parseFromString(s, 'text/xml'), v = (a, n) => a.getElementsByTagNameNS('*', n)[0]?.textContent.trim() || ''; return { tabelas: [], contas: [...X.getElementsByTagNameNS('*', 'Account')].map(a => ({ code: v(a, 'AccountID'), name: v(a, 'AccountDescription') })).filter(c => c.code) }; }
  return { tabelas: [Core.tabela(s)] };
}

/* Listas base */
const BASES = { accounts: ['Dívidas entre nós', 'dívida'], people: ['Pessoas', 'pessoa'], places: ['Locais', 'local'], entities: ['Entidades', 'entidade'] };
function base(t, id) {
  if (t === 'accounts' && !id && !E().length) t = 'entities';
  const r = id ? g(t, id) : {}, f = { entities: () => id ? h`<label class="ck"><input type="checkbox" name="iva" id="f-eiva" ${cru(r.iva ? 'checked' : '')}>Separar o IVA nas compras e vendas</label><label class="ck"><input type="checkbox" name="numeros" id="f-enum" ${cru(r.numeros ? 'checked' : '')}>Mostrar os números das contas</label>` : h`${seg('tipo', Object.entries(PLANOS).map(([k, p]) => [k, p.nome]), E().length ? 'pessoal' : 'snc', 'O que é')}${seg('plano', Object.entries(INICIOS), 'base', 'Contas para começar')}<p class="dica">“${INICIOS.so}” serve para trazeres as tuas contas do Bluecoins ou de um CSV. Com “${INICIOS.nada}”, crias tu as contas. A app só junta uma, como “IVA a pagar”, quando um registo precisar dela.</p>`, places: () => '',
    accounts: () => h`${camposCat(r.entity, Core.classeDe(r.tipo))}${camposDin(r, r.entity)}<label class="ck"><input type="checkbox" name="off" id="f-off" ${cru(r.off ? 'checked' : '')}>Esconder esta conta nas listas</label>`,
    people: () => h`${campo('De que entidade é', sel('entity', E(), r.entity, 'Nenhuma (trabalhador externo)'))}<p class="dica">Escolhe uma entidade para o salário entrar nas contas dela.</p>${seg('cargo', Object.entries(CARGOS), r.cargo || 'empregado', 'Na empresa é')}${seg('pay', Object.entries(PAGAMENTOS), r.pay || 'fixo', 'Como é pago')}${campo('Valor por hora', din('rate', r.rate), 'so-hora')}${campo('Bruto habitual', din('gross', r.gross), 'm so-fixo')}${campo('IRS habitual', din('irs', r.irs), 'm so-fixo')}${campo('Subsídios sem descontos', din('sub', r.sub), 'm')}${campo('Horas por dia', inp('dia', hT(r.dia || PESSOA.dia), 'inputmode="decimal"'), 'm')}${campo('Dias de férias por ano', inp('ferias', hT(r.ferias ?? PESSOA.ferias), 'inputmode="decimal"'), 'm')}${campo('Segurança Social dela (%)', inp('tss', hT(r.tss ?? PESSOA.tss), 'inputmode="decimal"'), 'm')}${campo('Segurança Social de quem paga (%)', inp('tsse', hT(r.tsse ?? PESSOA.tsse), 'inputmode="decimal"'), 'm')}` }[t];
  formulario((id ? 'Editar ' : 'Criar ') + BASES[t][1], h`${campo('Nome', inp('name', r.name))}${f()}`, async o => {
    const row = { ...o, id }; for (const k of ['opening', 'rate', 'gross', 'irs', 'sub']) if (k in o) row[k] = dinh(o[k], 1); if ('entity' in o) row.entity = N(o.entity); if ('alvo' in o) row.alvo = N(o.alvo); for (const k of ['tss', 'tsse', 'dia', 'ferias']) if (k in o) row[k] = quant(o[k]); if (t === 'accounts') row.entity = r.entity;
    await op('base', { t, row }); return t === 'entities' && !id ? 'Entidade criada' : 'Guardado'; },
    { botao: id ? undefined : 'Criar', extra: id ? h`<button type="button" class="bt mau" data-a="apagar:${t}:${id}">Apagar</button>` : '', muda(f) { if (t === 'accounts') mudaCat(f, r.tipo); const p = ler(f).pay; if (p) { $$('.so-hora', f).forEach(x => x.hidden = p !== 'hora'); $$('.so-fixo', f).forEach(x => x.hidden = p === 'hora'); } } });
}

/* Ecrãs */
const ICO = { painel: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z', movs: 'M4 7h13m-4-4 4 4-4 4M20 17H7m4 4-4-4 4-4', pag: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', bens: 'M4 5h16v11H4zM2 20h20M9 16v4m6-4v4', horas: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', sal: 'M3 7h18v11H3zM12 10.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6zM6.5 12.5h.01M17.5 12.5h.01', contab: 'M5 3h14v18H5zM8 7h8M8 12h2m4 0h2M8 16h2m4 0h2', imp: 'M12 3v12m-5-5 5 5 5-5M4 20h16', def: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5v5M8.5 14.5v5', mais: 'M12 5v14M5 12h14', outros: 'M5 12h.01M12 12h.01M19 12h.01' };
const ico = k => cru(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === 'outros' ? 3.4 : 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICO[k]}"/></svg>`);
const MENU = [['painel', 'Painel'], ['movs', 'Movimentos'], ['pag', 'Pagamentos'], ['bens', 'Bens'], ['horas', 'Horas e férias'], ['sal', 'Salários'], ['contab', 'Contabilidade'], ['imp', 'Importar'], ['def', 'Definições']];
const mesNav = () => h`<div class="mes"><button class="ic" data-a="mes:-1" aria-label="Mês anterior">‹</button><span>${mesNome(S.mes)}</span><button class="ic" data-a="mes:1" aria-label="Mês seguinte">›</button></div>`;
const vazio = (t, a, b) => h`<div class="vazio"><p>${t}</p>${a && h`<button class="bt p" data-a="${a}">${b}</button>`}</div>`;
const sinal = v => (v > 0 ? '+' : '') + eur(v);

const V = {
  painel() {
    const H = hoje(), B = Core.balanco(db, H), L = Core.lancamentos(db, H), m0 = H.slice(0, 7), P = Core.pendentes(db).filter(p => S.ent === '*' || p.entity === S.ent), um = S.ent !== '*';
    const quem = um ? [g('entities', S.ent)] : E(), D = Core.dividas(db, B).filter(d => !um || d.a === S.ent || d.de === S.ent), meses = [...Array(6)].map((_, i) => Core.somaMes(m0, i - 5));
    const R = Core.resultado(db, meses[0] + '-01', H, S.ent, L), top = Math.max(1, ...meses.flatMap(m => [R.mes[m]?.inc || 0, R.mes[m]?.exp || 0])), RM = Core.resultado(db, m0 + '-01', H, S.ent, L);
    /* a mesma conta pode existir em várias entidades: junta pelo nome */
    const porNome = {}; for (const [k, v] of Object.entries(RM.cat)) if (k.startsWith('exp:')) { const n = Core.nomeChave(db, k); porNome[n] = (porNome[n] || 0) + v; }
    const cats = Object.entries(porNome).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), tc = cats[0]?.[1] || 1;
    const contas = db.all('accounts').filter(c => (!um || c.entity === S.ent) && !c.off && TIPOS_CONTA[c.tipo].painel), TC = Object.keys(TIPOS_CONTA); contas.sort((a, b) => a.entity - b.entity || TC.indexOf(a.tipo) - TC.indexOf(b.tipo));
    return h`<div class="campos ${um ? 'um' : ''}">${quem.map(e => { const b = B[e.id], r = Core.resultado(db, m0 + '-01', H, e.id, L); return h`<button class="campo e${cor(e.id)}" data-a="ent:${um ? '*' : e.id}" aria-label="${um ? 'Voltar a ver tudo' : 'Ver só ' + e.name}"><strong>${e.name}</strong><span class="g">${eur0(b.total)}</span><dl><div><dt>Dinheiro</dt><dd>${eur0(b.din)}</dd></div>${b.inv ? h`<div><dt>Investimentos</dt><dd>${eur0(b.inv)}</dd></div>` : ''}<div><dt>Bens</dt><dd>${eur0(b.bens)}</dd></div>${b.pessoas ? h`<div><dt>${b.pessoas > 0 ? 'Devem-me' : 'Devo'}</dt><dd>${eur0(Math.abs(b.pessoas))}</dd></div>` : ''}${um && h`<div><dt>Por receber</dt><dd>${eur0(b.receber)}</dd></div><div><dt>Por pagar</dt><dd>${eur0(-(b.pagar + b.estado + b.ordenados))}</dd></div>`}${um && b.outros ? h`<div><dt>Outras contas</dt><dd>${eur0(b.outros)}</dd></div>` : ''}<div><dt>Este mês</dt><dd>${r.saldo > 0 ? '+' : ''}${eur0(r.saldo)}</dd></div></dl></button>`; })}</div>
    ${D.length ? h`<div class="deve">${D.map(d => h`<div>${tag(d.de)} deve <span class="v">${eur(d.valor)}</span> a ${tag(d.a)}<button class="bt" data-a="acertar:${d.de}:${d.a}:${d.valor}">Acertar</button></div>`)}</div>` : ''}
    <div class="grelha"><section><div class="cab"><h2>Últimos seis meses</h2></div><div class="chave"><span>Entrou</span><span>Gastou</span></div><div class="meses">${meses.map(m => { const x = R.mes[m] || { inc: 0, exp: 0 }; return h`<div title="${mesNome(m)}: entrou ${eur(x.inc)}, gastou ${eur(x.exp)}"><div class="barras"><i style="height:${(Math.max(0, x.inc) / top * 100).toFixed(1)}%"></i><i style="height:${(Math.max(0, x.exp) / top * 100).toFixed(1)}%"></i></div>${dt(m + '-15', { month: 'short' }).replace('.', '')}<br><b class="num">${x.inc - x.exp > 0 ? '+' : ''}${eur0(x.inc - x.exp)}</b></div>`; })}</div></section>
    <section><div class="cab"><h2>Próximos pagamentos</h2><button class="bt" data-a="ir:pag">Ver todos</button></div>${P.length ? h`<ul class="lista">${P.slice(0, 4).map(linhaPend)}</ul>` : vazio('Não há nada por pagar nem por receber.')}</section>
    <section><div class="cab"><h2>Gastos deste mês</h2><b class="num">${eur(RM.exp)}</b></div>${cats.length ? cats.slice(0, 7).map(([n, v]) => h`<div class="cat"><span>${n}</span><b class="num">${eur(v)}</b><u><i style="width:${(v / tc * 100).toFixed(1)}%"></i></u></div>`) : vazio('Ainda não há gastos este mês.')}</section>
    <section><div class="cab"><h2>Contas</h2></div>${contas.length ? '' : vazio('Ainda não há bancos nem dinheiro.', 'criabanco', 'Criar conta bancária')}<ul class="lista">${contas.map(c => h`<li><button class="linha" data-a="conta:${c.id}">${pt(c.entity)}<span><b>${nomeDin(c)}</b>${c.tipo !== 'dinheiro' && h`<small>${TIPOS_CONTA[c.tipo].nome}</small>`}</span><span class="v">${eur(B[c.entity].contas[c.id] || 0)}</span></button></li>`)}</ul></section></div>`;
  },
  movs() {
    const c = S.conta && g('accounts', S.conta), entDe = id => g('accounts', id)?.entity;
    const Mn = db.all('manuais').filter(m => m.linhas.some(l => l.din)).map(m => ({ ...m, type: 'L', amount: m.linhas.reduce((t, l) => t + (l.din && (!S.conta || l.din === S.conta) ? l.v : 0), 0), dins: m.linhas.map(l => l.din) }));
    const T = [...db.all('moves'), ...Mn].filter(m => { if (m.type === 'L') return (S.ent === '*' || m.entity === S.ent) && (!S.conta || m.dins.includes(S.conta)); if (m.type === 'V') return S.ent === '*' || Core.bem(db, g('assets', m.asset), m.date).dono === S.ent || entDe(m.account) === S.ent; return S.ent === '*' || m.entity === S.ent || entDe(m.account) === S.ent || entDe(m.to) === S.ent; });
    const q = S.q.toLowerCase(), M = T.filter(m => (q ? [m.desc, m.party, rot(g('plano', m.type === 'B' ? g('assets', m.asset).conta : m.conta)), m.cat || g('categories', m.category)?.name, num(m.amount)].join(' ').toLowerCase().includes(q) : true) && (!S.tipo || (S.tipo === 'D' ? 'DBI'.includes(m.type) : S.tipo === 'R' ? 'RV'.includes(m.type) : m.type === S.tipo)) && (!c || m.type === 'L' || m.account === c.id || m.to === c.id)).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    const R = !q && !c && !S.tipo ? Core.resultado(db, '', hoje(), S.ent).mes : {}, meses = {}; for (const m of M.slice(0, S.nmov)) ((meses[m.date.slice(0, 7)] ||= {})[m.date] ||= []).push(m);
    return h`<div class="filtros"><input type="search" id="q" placeholder="Procurar" aria-label="Procurar" value="${S.q}"><select id="tipo" aria-label="Tipo">${[['', 'Todos'], ['D', 'Despesas e compras'], ['R', 'Rendimentos'], ['T', 'Transferências']].map(([v, l]) => op1(v, l, S.tipo))}</select>${c && h`<button class="bt" data-a="conta:0">${pt(c.entity)}${nomeDin(c)} ×</button>`}</div>
    <div class="zona">${M.length ? Object.entries(meses).map(([k, D]) => h`<section><div class="mes-t"><h2>${mesNome(k)}</h2>${R[k] ? h`<p class="dim">Entrou <b class="num">${eur(R[k].inc)}</b> · Gastou, com salários <b class="num">${eur(R[k].exp)}</b></p>` : ''}</div>${Object.entries(D).map(([d, L]) => h`<h3 class="dia">${dt(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3><ul class="lista">${L.map(linhaMov)}</ul>`)}</section>`) : vazio(q || c || S.tipo ? 'Nada encontrado.' : 'Sem movimentos.', !q && !c && !S.tipo && 'comprei', 'Registar uma compra')}${M.length > S.nmov ? h`<div class="mais-m"><p class="dim">A mostrar ${S.nmov} de ${M.length} movimentos.</p><button class="bt" id="maismov" data-a="maismov">Mostrar mais</button></div>` : ''}</div>`;
  },
  pag() {
    const H = hoje(), P = Core.pendentes(db).filter(p => S.ent === '*' || p.entity === S.ent), A = P.filter(p => p.sinal < 0), s = L => L.reduce((a, p) => a + p.amount, 0);
    const G = [['Em atraso', A.filter(p => p.due < H)], ['Por pagar', A.filter(p => p.due >= H)], ['Por receber', P.filter(p => p.sinal > 0)]];
    return P.length ? h`<div class="zona">${G.filter(([, L]) => L.length).map(([t, L]) => h`<section style="margin-bottom:28px"><div class="cab"><h2>${t}</h2><b class="num">${eur(s(L))}</b></div><ul class="lista">${L.map(linhaPend)}</ul></section>`)}</div>` : vazio('Não há nada por pagar nem por receber.');
  },
  bens() {
    const H = hoje(), abas = h`<div class="filtros"><select id="local" aria-label="Local">${op1('', 'Todos os locais', S.local)}${ord('places').map(p => op1(p.id, p.name, S.local))}</select><button class="bt" data-a="editabem">Já tinha um bem</button></div>`;
    const T = db.all('assets').map(a => Core.bem(db, a, H)).filter(b => (S.ent === '*' || b.dono === S.ent || b.pagou === S.ent) && (!S.local || b.local === +S.local)), A = T.filter(b => !b.venda).sort((a, b) => b.valor - a.valor), X = T.filter(b => b.venda);
    const li = b => h`<li><button class="linha" data-a="bem:${b.id}">${pt(b.dono)}<span><b>${b.name}</b><small>É de ${nm('entities', b.dono)}${b.pagou && b.pagou !== b.dono ? h` · <b style="display:inline">pago por ${nm('entities', b.pagou)}</b>` : ''}${b.venda ? '' : ' · ' + (b.local ? nm('places', b.local) : 'sem local')}${b.quem && !b.venda ? ' · ' + nm('people', b.quem) : ''}</small></span><span class="v">${eur(b.valor)}<small>custou ${eur(b.custo)}</small></span></button></li>`;
    return h`${abas}<div class="zona">${A.length ? h`<ul class="lista">${A.map(li)}</ul>` : vazio('Ainda não há bens aqui.', 'comprei:bem', 'Comprei um bem')}${X.length ? h`<h3 class="dia">Vendidos ou abatidos</h3><ul class="lista">${X.map(li)}</ul>` : ''}</div>`;
  },
  horas() {
    const p = pessoaH(); if (!p) return vazio('Cria primeiro uma pessoa.', 'base:people', 'Criar pessoa'); S.pess = p.id;
    const abas = h`<div class="filtros"><div class="seg">${[['cal', 'Calendário'], ['ferias', 'Férias'], ['feriados', 'Feriados']].map(([k, l]) => h`<button data-a="hab:${k}" aria-pressed="${S.hab === k}">${l}</button>`)}</div></div>`, A = S.ano;
    const anoNav = h`<div class="mes"><button class="ic" data-a="anoh:-1" aria-label="Ano anterior">‹</button><span class="ano">${A}</span><button class="ic" data-a="anoh:1" aria-label="Ano seguinte">›</button></div>`;
    if (S.hab === 'ferias') {
      const t0 = Date.parse(A + '-01-01'), tot = Date.parse((+A + 1) + '-01-01') - t0, pc = d => (Date.parse(d) - t0) / tot * 100, H = hoje();
      return h`${abas}<div class="filtros">${anoNav}<button class="bt p" data-a="ferias">Marcar férias</button></div><div class="zona">
        <div class="ano-f" aria-hidden="true"><div class="ano-m">${MES.map(m => h`<span>${m}</span>`)}</div>${ord('people').map(x => h`<b>${x.name}</b><div class="faixa-f">${db.all('ferias').filter(f => f.person === x.id && f.from <= A + '-12-31' && f.to >= A + '-01-01').map(f => { const a = Math.max(0, pc(f.from)), b = Math.min(100, pc(soma(f.to, 1))); return h`<i style="left:${a.toFixed(2)}%;width:${(b - a).toFixed(2)}%"></i>`; })}${H.startsWith(A) ? h`<u style="left:${pc(H).toFixed(2)}%"></u>` : ''}</div>`)}</div>
        ${ord('people').map(x => { const s = Core.saldoFerias(db, x.id, A, H), L = db.all('ferias').filter(f => f.person === x.id && f.from.slice(0, 4) <= A && f.to.slice(0, 4) >= A).sort((a, b) => a.from.localeCompare(b.from)); return h`<section class="pes-f"><div class="cab"><h2>${x.name}</h2><button class="bt" data-a="feriasde:${x.id}">Marcar</button></div><div class="resumo" style="padding-inline:0"><button class="lk-b dim" data-a="direito:${x.id}" aria-label="Mudar direito a férias de ${x.name}">Direito (mudar)<b class="num">${hT(s.direito)}</b></button><div class="dim">Gozadas<b class="num">${hT(s.gozadas)}</b></div><div class="dim">Marcadas<b class="num">${hT(s.marcadas)}</b></div><div class="${s.falta < 0 ? 'mau' : 'dim'}">${s.falta < 0 ? 'A mais' : 'Por marcar'}<b class="num">${hT(Math.abs(s.falta))}</b></div></div>
          ${L.length ? h`<ul class="lista">${L.map(f => h`<li><button class="linha" data-a="ferias:${f.id}"><i class="pt fer-p"></i><span><b>${intervalo(f)}</b>${f.note && h`<small>${f.note}</small>`}</span><span class="v">${nDias(Core.diasFerias(db, f).filter(d => d.startsWith(A)).length * (f.meio ? .5 : 1))}</span></button></li>`)}</ul>` : h`<p class="dim">Sem férias marcadas em ${A}.</p>`}</section>`; })}</div>`;
    }
    if (S.hab === 'feriados') return h`${abas}<div class="filtros">${anoNav}<button class="bt p" data-a="feriado">Registar feriado</button></div><div class="zona"><p class="dim" style="margin-bottom:12px;max-width:70ch">Os nacionais aparecem sozinhos em cada ano. Junta o feriado municipal e outros dias em que não se trabalha.</p><ul class="lista">${Core.listaFeriados(db, A).map(f => h`<li><div class="linha frd ${f.off ? 'off' : ''}"><span class="num">${+f.date.slice(8)} ${MES[+f.date.slice(5, 7) - 1]}</span><span><b>${f.name}</b><small>${dt(f.date, { weekday: 'long' })}${f.regra ? '' : f.anual ? ' · todos os anos' : ' · só em ' + A}</small></span>${f.regra ? h`<label class="ck"><input type="checkbox" data-regra="${f.regra}" id="fr-${f.regra}" aria-label="${f.name} é feriado" ${cru(f.off ? '' : 'checked')}></label>` : h`<button class="bt" data-a="feriado:${f.id}">Editar</button>`}</div></li>`)}</ul></div>`;
    const D = periodo(), H = hoje(), sem = S.modo === 'semana', cel = (k, d, v, x = '') => inp0(k, d, v, x), inp0 = (k, d, v, x) => h`<input id="${k}-${d}" data-h="${d}" data-k="${k}" value="${v}" autocomplete="off" ${cru(x)}>`, dn = x => cru(`inputmode="decimal" placeholder="0" ${x}`);
    const cls = d => [dSem(d) > 4 || feriado(d) ? 'fds' : '', feriasDia(p.id, d) ? 'fer' : '', d === H ? 'hoje' : ''].join(' '), nome = d => dt(d, { weekday: 'long', day: 'numeric', month: 'long' });
    const tit = sem ? `${+D[0].slice(8)}${D[0].slice(0, 7) === D[6].slice(0, 7) ? '' : ' ' + MES[+D[0].slice(5, 7) - 1]} a ${+D[6].slice(8)} ${MES[+D[6].slice(5, 7) - 1]} ${D[6].slice(0, 4)}` : mesNome(S.mes);
    const fMes = D.filter(feriado), tF = (d, c = '') => { const f = feriasDia(p.id, d); return f ? h`<button class="fer-t ${c}" data-a="ferias:${f.id}">${f.meio ? '½ férias' : 'Férias'}</button>` : ''; };
    const topo = h`${abas}<div class="filtros"><div class="seg" role="group" aria-label="Vista">${[['semana', 'Semana'], ['mes', 'Mês']].map(([k, l]) => h`<button data-a="modo:${k}" aria-pressed="${S.modo === k}">${l}</button>`)}</div><div class="mes"><button class="ic" data-a="per:-1" aria-label="${sem ? 'Semana anterior' : 'Mês anterior'}">‹</button><span id="h-tit">${tit}</span><button class="ic" data-a="per:1" aria-label="${sem ? 'Semana seguinte' : 'Mês seguinte'}">›</button></div><button class="bt" data-a="per:0">Hoje</button><select id="pess" aria-label="Pessoa">${ord('people').map(x => op1(x.id, x.name, p.id))}</select></div><div class="resumo" id="h-tot"></div><p class="erro zona" id="h-erro" role="alert"></p>`;
    const fundo = h`<div class="filtros" style="padding-top:16px"><button class="bt" data-a="feriasde:${p.id}">Marcar férias</button><button class="bt" data-a="enche">Preencher dias úteis com ${hT(p.dia || 8)} h</button>${sem ? h`<button class="bt" data-a="copiasem">Copiar semana anterior</button>` : ''}<button class="bt mau" data-a="limpah">Limpar ${sem ? 'semana' : 'mês'}</button></div>`;
    if (sem) return h`${topo}<div class="semana">${D.map(d => { const v = diaDe(p.id, d); return h`<section class="dia-c ${cls(d)} ${v.n + v.x ? 'tem' : ''}"><h3>${dt(d, { weekday: 'short' }).replace('.', '')}<b>${+d.slice(8)}</b>${feriado(d) && h`<small>${feriado(d)}</small>`}${tF(d)}</h3><label>Horas${cel('h', d, v.n ? hT(v.n) : '', dn(`class="hh" aria-label="Horas, ${nome(d)}"`))}</label><label>Extra${cel('x', d, v.x ? hT(v.x) : '', dn(`aria-label="Horas extra, ${nome(d)}"`))}</label><label class="dd"><span>Em quê</span>${cel('d', d, v.desc, cru(`placeholder="Em quê" aria-label="Descrição, ${nome(d)}"`))}</label></section>`; })}</div>${fundo}`;
    const ini = segunda(D[0]), linhas = Math.ceil((dSem(D[0]) + D.length) / 7);
    return h`${topo}<div class="cal"><div class="cal-g cal-t">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(x => h`<span>${x}</span>`)}<span class="tot">Semana</span></div>${[...Array(linhas)].map((_, i) => { const a = soma(ini, i * 7); return h`<div class="cal-g">${[...Array(7)].map((_, k) => { const d = soma(a, k); if (d.slice(0, 7) !== S.mes) return h`<div></div>`; const v = diaDe(p.id, d); return h`<label class="dia-c ${cls(d)} ${v.n + v.x ? 'tem' : ''}" title="${feriado(d) || ''}"><span class="n">${+d.slice(8)}${v.x ? h`<em>+${hT(v.x)}</em>` : ''}</span>${cel('h', d, v.n ? hT(v.n) : '', dn(`aria-label="Horas, ${nome(d)}${feriado(d) ? ', feriado' : ''}${feriasDia(p.id, d) ? ', férias' : ''}"`))}${tF(d)}</label>`; })}<button class="tot num" data-semana="${a}" data-a="versem:${a}" aria-label="Abrir semana de ${dt(a)}"></button></div>`; })}</div>${fMes.length ? h`<p class="zona peq" style="padding-block:12px 0"><b>Feriados:</b> ${fMes.map(d => `${+d.slice(8)} ${feriado(d)}`).join(' · ')}</p>` : ''}<p class="zona dim peq" style="padding-block:6px 0">As horas extra e a descrição escrevem-se na vista de semana.</p>${fundo}`;
  },
  sal() {
    const P = db.all('payroll').filter(x => x.month === S.mes && (S.ent === '*' || x.entity === S.ent || g('people', x.person)?.entity === S.ent)), t = f => P.reduce((a, x) => a + f(x), 0), R = Core.recibo;
    if (!db.all('people').length) return vazio('Cria primeiro uma pessoa.', 'base:people', 'Criar pessoa');
    return h`<div class="filtros">${mesNav()}<button class="bt p" data-a="salario">Lançar salário</button></div>${P.length ? h`<div class="resumo">${[['Bruto', t(x => R(x).bruto)], ['IRS', t(x => R(x).irs)], ['Segurança Social', t(x => R(x).ss + (Core.antigo(x) ? 0 : R(x).sse))], ['Líquido', t(x => x.net)], ['Custo total', t(x => x.cost)]].map(([n, v]) => h`<div class="dim">${n}<b class="num">${eur(v)}</b></div>`)}</div>` : ''}
    <div class="zona"><ul class="lista">${ord('people').map(p => { const X = P.filter(y => y.person === p.id); return X.length ? X.map(y => { const r = R(y), v = Core.antigo(y), est = Core.partesEstado(y).filter(q => q[1]); return h`<li><button class="sal" data-a="salario:${y.id}"><span class="sal-n">${pt(y.entity)}<b>${p.name}</b><small>${y.paid ? 'Líquido pago' : 'Líquido por pagar'} · ${est.every(q => y[q[2] + '_paid']) ? 'Estado pago' : 'Estado por pagar'}</small></span><span class="rec">${[['Bruto', r.bruto], ...(v ? [['Descontos por separar', y.net - y.gross]] : [['Segurança Social', -r.ss], ['IRS', -r.irs]]), ['Líquido', y.net]].map(([l, x], i, A) => h`<span class="${i === A.length - 1 ? 'fim' : ''}">${l}<b class="num">${eur(x)}</b></span>`)}</span></button></li>`; }) : S.ent === '*' || p.entity === S.ent ? h`<li><div class="linha"><i class="pt" style="background:var(--line)"></i><span><b>${p.name}</b><small>Por lançar</small></span><button class="bt acao" data-a="novosal:${p.id}">Lançar</button></div></li>` : ''; })}</ul></div>`;
  },
  contab() {
    const e = entC(), num1 = numeros(e), [de, ate] = perC(), M = [...Array(12)].map((_, i) => [i + 1, dt(`2026-${pad(i + 1)}-15`, { month: 'long' })]), anos = [...new Set([hoje().slice(0, 4), S.ano, ...db.all('moves').map(m => m.date.slice(0, 4)), ...db.all('accounts').map(c => c.opening_date.slice(0, 4))])].sort().reverse();
    const sAno = h`<select id="ano" aria-label="Ano">${anos.map(a => op1(a, a, S.ano))}</select>`, abas = h`<div class="filtros"><div class="seg cinco">${[['diario', 'Diário'], ['balancete', 'Balancete'], ['impostos', 'Impostos'], ['plano', 'Plano']].map(([k, l]) => h`<button data-a="cab:${k}" aria-pressed="${S.cab === k}">${l}</button>`)}</div></div>`;
    const sPer = h`${sAno}<select id="m1" aria-label="De">${M.map(([v, l]) => op1(v, l, S.m1))}</select><span>a</span><select id="m2" aria-label="Até">${M.map(([v, l]) => op1(v, l, S.m2))}</select>`;
    if (S.cab === 'diario') {
      const D = Core.documentos(db, x => x.e === e && x.d >= de && (!S.soman || x.src.startsWith('manuais:')), ate);
      return h`${abas}<div class="filtros"><button class="bt p" data-a="manual">Novo lançamento</button>${sPer}<label class="ck"><input type="checkbox" id="soman" ${cru(S.soman ? 'checked' : '')}>Só manuais</label></div><div class="zona">${D.length ? h`<ul class="lista">${D.slice(0, 300).map(d => h`<li><button class="linha dia-l" data-a="doc:${d.k}"><span class="dim num">${dt(d.d)}</span><span><b>${d.desc}</b><small>${[...new Set(d.linhas.filter(l => l.v > 0).map(l => num1 && l.code || l.name))].join(', ')} a ${[...new Set(d.linhas.filter(l => l.v < 0).map(l => num1 && l.code || l.name))].join(', ')}${d.src.startsWith('manuais:') ? ' · manual' : ''}</small></span><span class="v">${eur(d.total)}</span></button></li>`)}</ul>${D.length > 300 ? h`<p class="dim" style="padding-top:12px">Mostra os 300 mais recentes de ${D.length}. Escolhe um período mais curto para veres os outros.</p>` : ''}` : vazio(S.soman ? 'Sem lançamentos manuais neste período.' : 'Sem lançamentos neste período.')}</div>`;
    }
    if (S.cab === 'balancete') {
      const b = Core.balancete(db, e, de, ate), li = (r, a) => h`<tr class="n${r.nivel || 0} ${r.folha === false ? 'pai' : ''}"><td><button data-a="${a}" style="padding-left:${8 + (r.nivel || 0) * 14}px">${num1 && h`<span class="num cod">${r.code || ''}</span>`}<span>${!num1 && r.code?.length === 1 ? nomeClasse(r) : r.name}</span></button></td><td class="v dc">${r.deb ? eur(r.deb) : ''}</td><td class="v dc">${r.cre ? eur(r.cre) : ''}</td><td class="v">${saldo(r.saldo)}</td></tr>`;
      return h`${abas}<div class="filtros">${sPer}${DEMO ? '' : h`<button class="bt" data-a="csv:balancete">Exportar</button>`}</div>
        <div class="zona">${b.linhas.length + b.fora.length ? h`<table class="bal"><thead><tr><th>Conta</th><th class="v dc">Débito</th><th class="v dc">Crédito</th><th class="v">Saldo</th></tr></thead><tbody>${b.linhas.map(r => li(r, 'conta2:' + r.id))}${b.fora.map(r => li({ ...r, code: 'Sem conta' }, 'fora:' + r.key))}</tbody><tfoot><tr><th>Total</th><th class="v dc">${eur(b.total.deb)}</th><th class="v dc">${eur(b.total.cre)}</th><th class="v">${eur(b.total.saldo)}</th></tr></tfoot></table>` : vazio('Sem movimentos neste período.')}</div>`;
    }
    if (S.cab === 'impostos') {
      const I = Core.impostos(db, e, S.ano, hoje()), C = [['irs', 'IRS dos salários'], ['ss', 'Segurança Social do trabalhador'], ['sse', 'Segurança Social da entidade'], ['sep', 'Por separar'], ['ivaV', 'IVA das vendas'], ['ivaC', 'IVA das compras']].map(([k, l]) => [k, l, I.meses.reduce((a, [, m]) => a + m[k], 0)]).filter(c => c[2]), F = [['IRS a entregar', I.falta.irs], ['Segurança Social a entregar', I.falta.ss], ['IRS e Segurança Social por separar', I.falta.sep], [I.falta.iva < 0 ? 'IVA a teu favor' : 'IVA a entregar', Math.abs(I.falta.iva), 1]].filter(x => x[1]);
      return h`${abas}<div class="filtros">${sAno}${g('entities', e).iva ? h`<button class="bt" data-a="iva">Registar IVA pago ou recebido</button>` : ''}</div>${F.length ? h`<div class="resumo">${F.map(([l, v]) => h`<div class="dim">${l}, hoje<b class="num">${eur(v)}</b></div>`)}</div>` : ''}<div class="zona">${C.length ? h`<table class="imposto"><thead><tr><th>Mês</th>${C.map(c => h`<th class="v">${c[1]}</th>`)}</tr></thead><tbody>${I.meses.map(([m, r]) => h`<tr><td>${dt(m + '-15', { month: 'long' })}</td>${C.map(c => h`<td class="v" data-l="${c[1]}">${eur(r[c[0]])}</td>`)}</tr>`)}</tbody><tfoot><tr><th>Total</th>${C.map(c => h`<th class="v" data-l="${c[1]}">${eur(c[2])}</th>`)}</tr></tfoot></table>` : vazio('Sem impostos registados neste ano.')}</div>`;
    }
    const q = S.q.toLowerCase(), pilha = [], B = Core.dinheiro(db), P = Core.planoDe(db, e), F = new Set(Core.folhasDe(P)), escondida = c => F.has(c) ? !!c.off : P.filter(x => F.has(x) && x.code.startsWith(c.code)).every(x => x.off), ha = P.some(c => c.off);
    const L = P.map(c => { while (pilha.length && !c.code.startsWith(pilha.at(-1))) pilha.pop(); const n = pilha.length; pilha.push(c.code); return { ...c, n, pai: !F.has(c), some: escondida(c) }; }).filter(c => (S.escond || !c.some) && (!q || ((num1 ? c.code + ' ' : '') + c.name).toLowerCase().includes(q)));
    const D = db.all('accounts').filter(c => c.entity === e && c.tipo === 'divida');
    return h`${abas}<div class="filtros"><button class="bt p" data-a="editaconta">Criar conta</button><button class="bt" data-a="implano">Importar contas</button><input type="search" id="q" placeholder="Procurar conta" aria-label="Procurar conta" value="${S.q}">${ha && h`<label class="ck"><input type="checkbox" id="escond" ${cru(S.escond ? 'checked' : '')}>Mostrar escondidas</label>`}</div>
      <div class="zona">${P.length ? '' : vazio('Ainda não há contas. Cria a primeira ou importa-as de um CSV.')}<ul class="lista">${L.map(c => { const d = g('accounts', B.get(c.id)); return h`<li><button class="linha pl ${num1 ? '' : 'sn'} ${c.pai ? 'pai' : ''}" data-a="editaconta:${c.id}" style="padding-left:${6 + (q ? 0 : c.n * 16)}px">${num1 && h`<b class="num">${c.code}</b>`}<span>${num1 ? c.name : nomeClasse(c)}${d && TIPOS_CONTA[d.tipo].criar && h` <small>${TIPOS_CONTA[d.tipo].nome}</small>`}${c.some && h` <small>Escondida</small>`}</span></button></li>`; })}</ul>${D.length ? h`<h2 style="margin:24px 0 4px">Dívidas entre nós</h2><ul class="lista">${D.map(c => h`<li><button class="linha pl sn" data-a="base:accounts:${c.id}"><span>${c.name} <small>${nm('entities', c.alvo)} deve</small></span></button></li>`)}</ul>` : ''}</div>`;
  },
  imp() {
    const I = S.imp; if (S.blue) return vBlue();
    if (!I) { const semBanco = !db.all('accounts').some(c => c.tipo === 'dinheiro' && !c.off); return h`<div class="zona" style="max-width:640px;display:grid;gap:16px"><p>Exporta o extrato do banco em Excel ou CSV e escolhe-o aqui. A app sugere a conta do gasto, salta o que já existe e reconhece pagamentos que estavam pendentes. Podes rever tudo antes de gravar.</p>${semBanco ? h`<button class="bt" data-a="criabanco" style="justify-self:start">Criar primeiro uma conta bancária</button>` : h`${campo('Conta', selContas('iconta', conta1(ent1())))}${campo('Ficheiro', inp('icsv', '', 'type="file" accept=".xlsx,.csv,.txt,text/csv"'))}`}<p class="erro" id="ierro" role="alert"></p>${DEMO ? h`<button class="bt p" data-a="impdemo">Experimentar com um extrato fictício</button>` : ''}</div>${DEMO ? '' : h`<div class="zona" style="max-width:640px;display:grid;gap:14px"><h2 style="border-top:1px solid var(--line);padding-top:24px">Vir do Bluecoins</h2><p>Escolhe o backup (.fydb). A app cria as tuas contas, gastos e rendimentos com os nomes que têm lá. Antes de gravar, confirmas o que é cada conta. Podes repetir com um backup mais recente: só entram os movimentos novos.</p>${campo('Backup do Bluecoins', inp('blue', '', 'type="file" accept=".fydb"'))}<p class="erro" id="berro" role="alert"></p>${db.all('moves').some(m => String(m.imp).startsWith('blue:')) ? h`<button class="bt mau" data-a="desfazblue" style="justify-self:start">Desfazer a importação do Bluecoins</button>` : ''}</div>`}`; }
    const nn = I.linhas.filter(l => l.sim).length, EST = { importado: 'Já importado', repetido: 'Já registado à mão' };
    return h`<div class="zona"><p style="margin-bottom:12px">${I.linhas.length} linhas para <b>${nomeDin(g('accounts', I.conta))}</b>.</p><table class="imp"><thead><tr><th></th><th>Data</th><th>Descrição</th><th class="v">Valor</th><th>O que fazer</th></tr></thead><tbody>${I.linhas.map((l, i) => h`<tr><td><input type="checkbox" id="is-${i}" data-is="${i}" aria-label="Importar ${l.desc}" ${cru(l.sim ? 'checked' : '')} ${cru(l.estado === 'importado' ? 'disabled' : '')}></td><td class="num">${dt(l.date)}</td><td>${l.desc}</td><td class="v">${sinal(l.amount)}</td><td>${l.estado === 'pagamento' ? h`<b>Paga: ${l.nome}</b>` : l.estado !== 'novo' && !l.sim ? h`<span class="dim">${EST[l.estado]}</span>` : h`<select id="ic-${i}" data-ic="${i}" aria-label="Conta de ${l.desc}">${opsConta(g('accounts', I.conta).entity, l.amount < 0 ? 'D' : 'R', l.conta, l.conta ? '' : 'Por classificar')}</select>`}</td></tr>`)}</tbody></table>
      <p class="erro" id="ierro" role="alert"></p><div class="pe"><button class="bt" data-a="impfim">Cancelar</button><button class="bt p" data-a="impok" style="flex:0 1 260px" ${cru(nn ? '' : 'disabled')}>Importar ${nn} ${nn === 1 ? 'linha' : 'linhas'}</button></div></div>`;
  },
  def() {
    const L = t => h`<section><div class="cab"><h2>${BASES[t][0]}</h2><button class="bt" data-a="base:${t}">Criar</button></div><ul class="lista">${(t === 'entities' ? E() : ord(t)).map(r => h`<li><button class="linha" data-a="base:${t}:${r.id}" style="min-height:48px">${t === 'entities' ? pt(r.id) : r.entity ? pt(r.entity) : h`<i></i>`}<b>${r.name}</b>${t === 'entities' && h`<small>${r.numeros ? 'Com números nas contas' : 'Sem números nas contas'}</small>`}</button></li>`)}</ul></section>`;
    return h`<div class="grelha" style="padding-top:8px">${L('entities')}<section><div class="cab"><h2>Contas</h2></div><p class="dim" style="margin-bottom:12px">Bancos, gastos, rendimentos e bens estão todos no plano de contas de cada entidade. Lá também podes importar contas de um CSV.</p><div class="bts">${E().map(e => h`<button class="bt" data-a="planode:${e.id}">${pt(e.id)}${e.name}</button>`)}</div></section>${['people', 'places'].map(L)}
      ${DEMO ? '' : h`<section><div class="cab"><h2>Acessos</h2><button class="bt" data-a="user">Criar</button></div><ul class="lista">${users.map(u => h`<li><div class="linha"><i></i><b>${u.name}${u.name === eu ? ' (tu)' : ''}</b>${u.name === eu ? '' : h`<button class="bt mau acao" data-a="deluser:${u.id}">Remover</button>`}</div></li>`)}</ul><div class="bts" style="margin-top:14px"><button class="bt" data-a="senha">Mudar palavra-passe</button><button class="bt" data-a="sair">Sair</button></div></section>
      <section><div class="cab"><h2>Levar os dados</h2></div><p class="dim" style="margin-bottom:12px">Ficheiros CSV que abrem no Excel. ${copia ? 'Última cópia de segurança no servidor: ' + dtl(copia) + '.' : ''} Versão da app: ${vApp}.</p><div class="bts"><button class="bt" data-a="csv:movs">Movimentos</button><button class="bt" data-a="csv:lanc">Lançamentos (débito e crédito)</button><button class="bt" data-a="csv:bens">Bens</button><button class="bt" data-a="csv:tudo">Tudo (JSON)</button></div></section>`}
      <section><div class="cab"><h2>Apagar tudo</h2></div><p class="dim" style="margin-bottom:12px">Apaga todos os dados, incluindo as entidades, e começa do zero.</p><button class="bt mau" data-a="apagartudo">Apagar todos os dados</button></section></div>`;
  },
};
/* Importação do Bluecoins: destino de cada conta, com os totais a mudar à medida que se escolhe. */
function vBlue() {
  const B = S.blue, usadas = B.contas.filter(c => !c.off), antigas = B.contas.filter(c => c.off), T = {}; for (const c of B.contas) T[classeDest(c.dest)] = (T[classeDest(c.dest)] || 0) + c.saldo;
  const li = c => { const k = classeDest(c.dest), D = tiposDe(k, B.entity); return h`<li class="blue"><span><b>${c.nome}</b><small>${eur(c.saldo)} · ${c.n} movimentos, até ${dtl(c.ultimo)}</small></span>${c.existe ? h`<span class="dim">Já importada</span>` : h`<div><select id="bc-${c.blue}" data-bc="${c.blue}" aria-label="Categoria de ${c.nome}">${opsClasse(B.entity, k)}</select>${D.length > 1 ? h`<select id="bd-${c.blue}" data-bd="${c.blue}" aria-label="O que é ${c.nome}">${D.map(([k, l]) => op1(k, l, c.dest))}</select>` : ''}</div><label class="ck"><input type="checkbox" id="bo-${c.blue}" data-bo="${c.blue}" ${cru(c.off ? 'checked' : '')}>Fechada</label>`}</li>`; };
  return h`<div class="zona"><p style="max-width:70ch">${B.movs.length} movimentos e ${B.contas.length} contas. Escolhe a categoria de cada conta. Depois de importar, podes mudá-la no plano de contas.</p>${B.futuros ? h`<p class="dim">${B.futuros} movimentos com data futura ficam de fora.</p>` : ''}
    <div style="margin:16px 0;display:flex;flex-wrap:wrap;gap:12px;align-items:end">${segEnt('bent', B.entity, 'De quem são estas contas')}<button class="bt" data-a="base:entities">Criar entidade</button></div>
    ${B.cats.length ? h`<details class="doc"><summary>${B.cats.length} categorias do Bluecoins passam a contas das classes ${Core.classeDe('D')} e ${Core.classeDe('R')}</summary>${['D', 'R'].map(t => { const l = nomeCl(Core.classeDe(t), B.entity); const L = B.cats.filter(c => c.type === t).map(c => c.nome).sort((a, b) => a.localeCompare(b, 'pt')); return L.length ? h`<p><b>${l}:</b> ${L.join(' · ')}</p>` : ''; })}</details>` : ''}
    <div class="resumo" style="padding-inline:0">${Object.keys(CLASSES).filter(k => T[k]).map(k => h`<div class="dim">${nomeCl(k, B.entity)}<b class="num">${eur(T[k])}</b></div>`)}</div>
    <h2 style="margin:20px 0 6px">Contas em uso</h2><ul class="lista">${usadas.map(li)}</ul>${antigas.length ? h`<details id="b-ant" ${cru(B.ant ? 'open' : '')}><summary>Contas fechadas (${antigas.length}): guardam o histórico, mas não aparecem nas listas</summary><ul class="lista">${antigas.map(li)}</ul></details>` : ''}
    <p class="erro" id="berro" role="alert"></p><div class="pe"><button class="bt" data-a="bluefim">Cancelar</button><button class="bt p" data-a="blueok" style="flex:0 1 260px">Importar</button></div></div>`;
}
function linhaMov(m) {
  if (m.type === 'L') return h`<li><button class="linha" data-a="manual:${m.id}">${pt(m.entity)}<span><b>${m.desc}</b><small>Lançamento manual</small></span><span class="v">${sinal(m.amount)}</span></button></li>`;
  const T = m.type === 'T', a = g('accounts', m.account), b = g('accounts', m.to), e = m.type === 'V' ? Core.bem(db, g('assets', m.asset), m.date).dono : m.entity;
  let v = m.type === 'R' || m.type === 'V' || m.recebe ? m.amount : -m.amount, s, sg = true;
  if (T) { const sai = S.conta ? a.id === S.conta : a.entity === S.ent, entra = S.conta ? b.id === S.conta : b.entity === S.ent; if (sai === entra) { v = m.amount; sg = false; } else v = entra ? m.amount : -m.amount; s = `${nomeDin(a)} → ${nomeDin(b)}` + (m.nature ? ' · ' + NATUREZAS[m.nature] : ''); }
  else { const p = a && a.entity !== e; s = [m.type === 'B' ? MOVIMENTOS.B.nome + ': ' + rot(g('plano', g('assets', m.asset).conta)) : !MOVIMENTOS[m.type].classe ? MOVIMENTOS[m.type].nome : rot(g('plano', m.conta)), m.party, m.iva && 'IVA ' + eur(m.iva)].filter(Boolean).join(' · ');
    s = h`${s}${p ? h` · <b style="display:inline">${m.type === 'R' || m.type === 'V' ? 'recebido por' : 'pago por'} ${nm('entities', a.entity)}</b>` : ''}${!m.paid ? h` · <b style="display:inline">${m.type === 'R' ? 'por receber' : 'por pagar'}</b>` : ''}`; }
  return h`<li><button class="linha" data-a="mov:${m.id}">${T ? h`<span class="pt" style="background:linear-gradient(90deg,var(--e${cor(a.entity)}) 50%,var(--e${cor(b.entity)}) 50%)"></span>` : pt(e)}<span><b>${m.desc || (T ? 'Transferência' : '—')}</b><small>${s}</small></span><span class="v">${sg ? sinal(v) : eur(v)}</span></button></li>`;
}
const linhaPend = p => { const at = p.due < hoje(); return h`<li><div class="linha">${pt(p.entity)}<span><b>${p.desc}</b><small class="${at ? 'mau' : ''}">${p.sinal > 0 ? (at ? 'Devia ter entrado a ' : 'Receber até ') : at ? 'Venceu a ' : 'Pagar até '}${dt(p.due)}${p.t === 'moves' && p.party ? ' · ' + p.party : ''}</small></span><span class="v">${eur(p.amount)}</span><button class="bt acao" data-a="pagar:${p.t}:${p.id}:${p.parte}">${p.sinal > 0 ? 'Já recebi' : 'Já paguei'}</button></div></li>`; };

function desenhar() {
  const atraso = Core.pendentes(db).filter(p => p.due < hoje() && p.sinal < 0).length, foco = document.activeElement?.id, pos = foco === 'q' ? document.activeElement.selectionStart : null, y = scrollY;
  cacheF = {}; if (!V[S.vista]) S.vista = 'painel';
  if (S.ent !== '*' && !g('entities', S.ent)) S.ent = '*'; if (S.conta && !g('accounts', S.conta)) S.conta = null;
  const semTudo = S.vista === 'contab', nada = !E().length, ecraV = nada && S.vista !== 'def' ? () => vazio('Ainda não há entidades. Cria a primeira: a tua empresa, tu ou a tua família.', 'base:entities', 'Criar entidade') : () => V[S.vista]();
  const bt = ([k, l], c = '') => h`<button data-a="ir:${k}" class="${c}" ${cru(S.vista === k ? 'aria-current="page"' : '')}>${ico(k)}${l}${k === 'pag' && atraso ? h`<i aria-label="${atraso} em atraso">${atraso}</i>` : ''}</button>`;
  $('#app').innerHTML = h`<div class="quadro"><nav aria-label="Principal"><b>Contas</b><button class="mais so-pc" data-a="novo">${ico('mais')}Registar</button>${bt(MENU[0])}${bt(MENU[1])}<button class="mais so-tel" data-a="novo" aria-label="Registar">${ico('mais')}</button>${bt(MENU[2])}${MENU.slice(3).map(m => bt(m, 'so-pc'))}<button class="so-tel" data-a="outros" ${cru(MENU.findIndex(m => m[0] === S.vista) > 2 ? 'aria-current="page"' : '')}>${ico('outros')}Mais</button></nav>
    <main>${DEMO ? h`<p class="demo">Demonstração com dados fictícios. Nada do que escreves aqui é gravado.</p>` : ''}<div class="topo"><div class="tit">${seta('volta', ecras)}<h1>${MENU.find(m => m[0] === S.vista)[1]}</h1></div>${nada || ['imp', 'def', 'horas'].includes(S.vista) ? '' : h`<div class="seg" role="group" aria-label="Entidade">${semTudo ? '' : h`<button data-a="ent:*" aria-pressed="${S.ent === '*'}">Tudo</button>`}${E().map(e => h`<button data-a="ent:${e.id}" aria-pressed="${(semTudo ? entC() : S.ent) === e.id}">${pt(e.id)}${e.name}</button>`)}</div>`}</div>${ecraV()}</main></div>`; if ($('#h-tot')) totais();
  if (foco && $('#' + CSS.escape(foco))) { const f = $('#' + CSS.escape(foco)); f.focus({ preventScroll: true }); if (pos !== null) f.setSelectionRange(pos, pos); } scrollTo(0, y);
}
const ir = v => { S.vista = v; S.nmov = 200; S.q = ''; S.conta = null; if (folha.open) fechar(); desenhar(); scrollTo(0, 0); };

const A = {
  volta: () => { const x = ecras.pop(); if (!x) return; const { y, ...e } = x; Object.assign(S, e); if (folha.open) fechar(); desenhar(); scrollTo(0, y); },
  voltaj: () => { janela = janelas.pop(); if (janela) return A[janela[0]](...janela[1]); },
  ir, fechar, comprei, bem: i => verBem(+i), tornarbem: i => tornarBem(+i), tornarvenda: i => tornarVenda(+i), mover: i => mover(+i), vender: i => vender(+i), editabem: i => editaBem(N(i)), base: (t, i) => base(t, N(i)),
  salario: i => salario(N(i)), novosal: i => salario(null, +i), recebi: () => movimento('R'), passei: () => transferencia(),
  mov: i => { const m = g('moves', +i); movimento(m.type, m); }, ent: e => { S.ent = e === '*' ? '*' : +e; desenhar(); if (S.vista === 'painel') scrollTo(0, 0); }, mes: n => { S.mes = Core.somaMes(S.mes, +n); S.q = ''; desenhar(); },
  maismov: () => { S.nmov += 200; desenhar(); },
  conta: i => { S.vista = 'movs'; S.nmov = 200; S.conta = +i || null; S.q = ''; desenhar(); scrollTo(0, 0); },
  novo: () => !E().length ? base('entities') : abrir('Registar', h`<div class="escolhas">${[['comprei', 'Comprei algo', 'Despesa ou bem'], ['recebi', 'Recebi dinheiro', 'Cliente, renda, juros'], ['passei', 'Passei dinheiro', 'Entre contas, reembolsos, conta da casa'], ['verhoras', 'Registar horas', 'Calendário por semana ou mês'], ['ferias', 'Marcar férias', 'Aparecem no calendário'], ['salario', 'Lançar salário', 'Valores do recibo do contabilista']].map(([a, t, s]) => h`<button data-a="${a}">${t}<small>${s}</small></button>`)}</div>`),
  modo: k => { if (k === 'mes') S.mes = (S.sem || hoje()).slice(0, 7); else S.sem = segunda(S.mes === hoje().slice(0, 7) ? hoje() : S.mes + '-01'); S.modo = k; desenhar(); }, versem: a => { S.sem = a; S.modo = 'semana'; desenhar(); },
  per: n => { if (S.modo === 'semana') S.sem = +n ? soma(S.sem, n * 7) : segunda(hoje()); else S.mes = +n ? Core.somaMes(S.mes, +n) : hoje().slice(0, 7); desenhar(); },
  enche: async () => { const p = pessoaH(), D = periodo().map(d => diaDe(p.id, d)).filter(x => { const f = feriasDia(p.id, x.date); return dSem(x.date) < 5 && !feriado(x.date) && (!f || f.meio) && !x.n && !x.x; }); if (!D.length) return aviso('Os dias úteis já estão preenchidos'); await op('dias', { person: p.id, dias: D.map(x => ({ ...x, n: (p.dia || 8) * (feriasDia(p.id, x.date) ? .5 : 1) })) }); desenhar(); aviso(D.length + (D.length === 1 ? ' dia preenchido' : ' dias preenchidos')); },
  copiasem: async () => { const p = pessoaH(), D = periodo().map(d => [diaDe(p.id, d), diaDe(p.id, soma(d, -7))]).filter(([a, b]) => !a.n && !a.x && (b.n || b.x) && !feriado(a.date) && !feriasDia(p.id, a.date)); if (!D.length) return aviso('Não há nada para copiar'); await op('dias', { person: p.id, dias: D.map(([a, b]) => ({ ...b, date: a.date })) }); desenhar(); aviso('Semana copiada'); },
  limpah: () => { const p = pessoaH(), D = periodo(); confirmar('Limpar horas?', h`As horas de <b>${p.name}</b> ${S.modo === 'semana' ? 'nesta semana' : 'em ' + mesNome(S.mes)} vão ser apagadas.`, 'Limpar', async () => { await op('dias', { person: p.id, dias: D.map(date => ({ date })) }); return 'Horas apagadas'; }); },
  hab: k => { S.hab = k; desenhar(); scrollTo(0, 0); }, anoh: n => { S.ano = String(+S.ano + +n); desenhar(); }, ferias: i => ferias(N(i)), feriasde: i => ferias(null, { person: +i, from: S.hab === 'cal' && !periodo().includes(hoje()) ? periodo()[0] : undefined }), direito: p => direito(+p, S.ano), feriado: i => feriadoF(N(i)),
  doc: (...k) => verDoc(k.join(':')), manual: i => manual(N(i)), maislinha: () => { const f = $('form', folha), [d, k] = somaM(f); $('#mls').insertAdjacentHTML('beforeend', linhaM({ v: k - d })); aoMudar(f); $('.ml:last-child .ml-c', f).focus(); }, tiralinha: () => {},
  fechadif: () => { const f = $('form', folha), [d, k] = somaM(f), L = $$('.ml', f), v = m => $('.ml-d', m).value.trim() || $('.ml-k', m).value.trim(); let m = L.find(m => $('.ml-c', m).value.trim() && !v(m)) || L.find(m => !v(m)); if (!m) { $('#mls').insertAdjacentHTML('beforeend', linhaM()); m = $('.ml:last-child', f); } $(d > k ? '.ml-k' : '.ml-d', m).value = num(Math.abs(d - k)); aoMudar(f); if (!$('.ml-c', m).value) $('.ml-c', m).focus(); },
  estornar: i => { const m = g('manuais', +i); manual(null, { titulo: 'Estornar lançamento', entity: m.entity, desc: 'Estorno: ' + m.desc, linhas: m.linhas.map(l => ({ conta: l.conta, v: -l.v })) }); },
  cab: k => { S.cab = k; S.q = ''; desenhar(); }, conta2: i => verConta(+i), fora: (...k) => verConta(k.join(':')), editaconta: i => editaConta(N(i)), criabanco: () => criaConta('dinheiro'), criaconta: (t, e) => criaConta(t, +e), implano: importaPlano, iva: () => ivaEstado(null, { entity: entC(), amount: Math.max(0, Core.impostos(db, entC(), S.ano, hoje()).falta.iva) }),
  contadin: i => { const p = planoDin(+i); p ? editaConta(p.id) : base('accounts', +i); }, planode: e => { S.ent = +e; S.cab = 'plano'; ir('contab'); },
  verhoras: () => { S.hab = 'cal'; ir('horas'); },
  outros: () => abrir('Mais', h`<div class="escolhas">${MENU.slice(3).map(([k, l]) => h`<button data-a="ir:${k}">${l}</button>`)}</div>`),
  acertar: (de, a, v) => transferencia(null, { titulo: 'Acertar contas', amount: +v, account: conta1(+de), to: conta1(+a), nature: 'divida', desc: 'Reembolso' }),
  pagar: (t, i, parte) => pagar(Core.pendentes(db).find(p => p.t === t && p.id === +i && p.parte === parte)),
  reabrir: async (t, i, parte) => { await op('reabrir', { t, id: +i, parte }); fechar(); desenhar(); aviso('Pagamento anulado'); },
  apagar: (t, i) => { const r = g(t, +i), n = (t === 'plano' ? rot(r) : r.name || r.desc || '') || (t === 'payroll' ? 'Salário de ' + nm('people', r.person) : t === 'hours' ? 'Horas de ' + nm('people', r.person) : t === 'ferias' ? `Férias de ${nm('people', r.person)}, ${intervalo(r)}` : 'Este registo'), b = t === 'assets' || r.type === 'B';
    confirmar('Apagar?', h`Vais apagar <b>${n}</b>${b ? ', com a compra e o histórico do bem' : ''}. Não dá para voltar atrás.`, 'Apagar', async () => { await op('apagar', { t, id: +i }); return 'Apagado'; }); },
  bluefim: () => { S.blue = null; desenhar(); },
  blueok: async () => { const B = S.blue, velho = soma(hoje(), -540); $('#berro').textContent = ''; aviso('A importar…');
    try { const r = await op('bluecoins', { entity: B.entity, contas: B.contas.map(({ blue, nome, tipo, dest, off, ini, primeiro }) => ({ blue, nome, tipo, dest, off, ini, primeiro })), cats: B.cats.map(c => ({ ...c, off: c.ultimo < velho })), movs: B.movs }); S.blue = null; S.ent = B.entity; ir('painel'); aviso(`${r.n} movimentos importados${r.existiam ? `, ${r.existiam} já existiam` : ''}`); } catch (e) { $('#aviso').textContent = ''; $('#berro').textContent = e.message; } },
  desfazblue: () => confirmar('Desfazer a importação?', 'Saem todos os movimentos que vieram do Bluecoins, os bens criados a partir deles, e as contas que só eles usavam. O que registaste na app fica.', 'Desfazer', async () => { const r = await op('desfazerBluecoins'); return `${r.n} movimentos retirados` + (r.ficaram ? `. ${r.ficaram} contas ficaram, porque já as usaste` : ''); }),
  impfim: () => { S.imp = null; desenhar(); }, impok: async b => { try { const r = await op('importar', { account: S.imp.conta, rows: S.imp.linhas.filter(l => l.sim).map(({ date, desc, amount, imp, conta, pend }) => ({ date, desc, amount, imp, conta, pend })) }); S.imp = null; ir('movs'); aviso(r.n + (r.n === 1 ? ' linha importada' : ' linhas importadas')); } catch (e) { $('#ierro').textContent = e.message; } },
  impdemo: () => { const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' }); }, i = $('#f-iconta'); i.value = 3; receber(`Conta;PT50 0000\nData mov.;Descrição;Montante;Saldo\n${d(1)};COMPRAS DO MES HIPER;-64,37;2.100,00\n${d(2)};DD MENSALIDADE ESCOLA;-240,00;2.164,37\n${d(2)};FARMACIA CENTRAL;-18,90;2.404,37\n${d(3)};REEMBOLSO SEGURO;75,00;2.423,27`, 3); },
  user: () => formulario('Criar acesso', h`${campo('Nome', inp('nome', '', 'autocomplete="off"'))}${campo('Palavra-passe (10 ou mais caracteres)', inp('senha', '', 'type="password" autocomplete="new-password"'))}<p class="dica">Todos os acessos veem e alteram todas as entidades.</p>`, async o => { users = (await api('POST', 'users', o)).users; return 'Acesso criado'; }, { botao: 'Criar' }),
  deluser: i => confirmar('Remover acesso?', h`<b>${users.find(u => u.id === +i).name}</b> deixa de conseguir entrar.`, 'Remover', async () => { users = (await api('POST', 'users/apagar', { id: +i })).users; return 'Acesso removido'; }),
  senha: () => formulario('Mudar palavra-passe', h`${campo('Atual', inp('atual', '', 'type="password" autocomplete="current-password"'))}${campo('Nova (10 ou mais caracteres)', inp('nova', '', 'type="password" autocomplete="new-password"'))}`, async o => { await api('POST', 'senha', o); return 'Palavra-passe mudada. Os outros aparelhos têm de entrar outra vez'; }),
  apagartudo: () => formulario('Tens a certeza?', h`<p>Vais apagar <b>todos os dados</b>: entidades, ${db.all('moves').length} movimentos, bens, salários, horas, férias, bancos e planos de contas. Os outros utilizadores também os perdem.</p><p class="dica">${DEMO ? 'Nesta demonstração, basta recarregar a página para os dados voltarem.' : 'A app não tem como anular. Antes de apagar, guarda uma cópia na pasta backups do servidor. Os acessos e as palavras-passe ficam.'}</p>${campo('Para confirmar, escreve APAGAR', inp('confirma', '', 'autocomplete="off" autocapitalize="characters"'))}`, async o => {
    await op('apagarTudo', { confirma: o.confirma.trim().toUpperCase() }); for (const k of ['contas', 'compra', 'pessoa']) guarda.set(k, null);
    if (!DEMO) { location.reload(); return false; } Object.assign(S, { ent: '*', conta: null, imp: null, blue: null, pess: null, local: '' }); ecras.length = 0; ir('painel'); return 'Dados apagados'; },
    { botao: 'Apagar tudo', muda(f) { $('.pe .p', f).disabled = f.confirma.value.trim().toUpperCase() !== 'APAGAR'; } }),
  sair: async () => { await api('POST', 'sair', {}); location.reload(); },
  csv: k => {
    const H = hoje(), cel = x => { x = String(x ?? ''); if (/^[=+@\t]|^-(?![\d,]+$)/.test(x)) x = "'" + x; return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }; let R, n = k, tx;
    if (k === 'movs') R = [['Data', 'Tipo', 'Entidade', 'Descrição', 'Fornecedor ou cliente', 'Conta', 'Valor com IVA', 'IVA', 'Pago ou recebido por', 'Para', 'Pago em', 'Notas'], ...db.all('moves').sort((a, b) => a.date.localeCompare(b.date)).map(m => [m.date, MOVIMENTOS[m.type].nome, m.entity ? nm('entities', m.entity) : '', m.desc, m.party, rot(g('plano', m.type === 'B' ? g('assets', m.asset).conta : m.conta)), num(m.amount), m.iva ? num(m.iva) : '', m.account ? nm('accounts', m.account) : '', m.to ? nm('accounts', m.to) : '', m.paid, m.note])];
    if (k === 'lanc') { const res = Object.fromEntries(E().map(e => [e.id, Core.resolver(db, e.id)])); R = [['Data', 'Entidade', 'Conta', 'Nome da conta', 'O que é', 'Débito', 'Crédito', 'Descrição'], ...Core.lancamentos(db, H).sort((a, b) => a.d.localeCompare(b.d)).map(x => { const c = g('plano', res[x.e](x.m || x.a, x.p)); return [x.d, nm('entities', x.e), c?.code || '', c?.name || '', Core.nomeChave(db, x.m || x.a), x.v > 0 ? num(x.v) : '', x.v < 0 ? num(-x.v) : '', Core.origem(db, x)]; })]; }
    if (k === 'balancete') { const b = Core.balancete(db, entC(), ...perC()); n = 'balancete-' + entC(); R = [['Conta', 'Nome', 'Débito', 'Crédito', 'Saldo devedor', 'Saldo credor'], ...[...b.linhas, ...b.fora].map(r => [r.code || '', r.name, num(r.deb), num(r.cre), r.saldo > 0 ? num(r.saldo) : '', r.saldo < 0 ? num(-r.saldo) : ''])]; }
    if (k === 'bens') R = [['Nome', 'Conta', 'De quem é', 'Quem pagou', 'Onde está', 'Quem usa', 'Data', 'Custo', 'Valor atual', 'Garantia', 'N.º de série'], ...db.all('assets').map(a => Core.bem(db, a, H)).map(b => [b.name, rot(g('plano', b.conta)), nm('entities', b.dono), b.pagou ? nm('entities', b.pagou) : '', b.local ? nm('places', b.local) : '', b.quem ? nm('people', b.quem) : '', b.date, num(b.custo), num(b.valor), b.warranty, b.serial])];
    if (k === 'modelo') R = Core.MODELO;
    tx = R ? '\ufeff' + R.map(r => r.map(cel).join(';')).join('\r\n') : JSON.stringify(db.dump(), null, 1);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([tx], { type: R ? 'text/csv' : 'application/json' })); a.download = `contas-${n}-${H}.${R ? 'csv' : 'json'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
};
document.addEventListener('click', async ev => { const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; const [a, ...x] = b.dataset.a.split(':'); if (!Object.hasOwn(A, a)) return; if (a === 'tiralinha') { b.closest('.ml').remove(); return aoMudar($('form', folha)); } b.disabled = true; try { await navega(a, x); } catch (e) { const p = $('.erro', folha); folha.open && p ? p.textContent = e.message : aviso(e.message); } finally { b.disabled = false; } });
document.addEventListener('keydown', ev => { const t = ev.target; if (!t.dataset?.h || !['Enter', 'ArrowDown', 'ArrowUp'].includes(ev.key)) return; ev.preventDefault(); const n = $(`#${t.dataset.k}-${soma(t.dataset.h, (ev.key === 'ArrowUp' ? -1 : 1) * (S.modo === 'mes' && ev.key !== 'Enter' ? 7 : 1))}`); if (n) { n.focus(); n.select(); } else t.blur(); });
let tq; document.addEventListener('input', ev => { if (ev.target.id === 'q') { S.q = ev.target.value; S.nmov = 200; clearTimeout(tq); tq = setTimeout(desenhar, 180); } });
const receber = (t, conta) => propoe(Core.lerCsv(t), conta);
function propoe(l, conta) { if (!l?.length) { $('#ierro').textContent = 'Não encontrei as colunas de data, descrição e valor neste ficheiro.'; return; } S.imp = { conta, linhas: Core.propor(db, conta, l) }; desenhar(); }
document.addEventListener('change', async ev => {
  const t = ev.target;
  if (t.id === 'tipo' || t.id === 'local') { S[t.id] = t.value; desenhar(); }
  if (t.id === 'f-icsv' && t.files[0]) { try { const c = +$('#f-iconta').value, r = await lerFicheiro(t.files[0]); propoe(r.tabelas.map(Core.lerExtrato).find(l => l?.length), c); } catch (e) { $('#ierro').textContent = e.message; } }
  if (['ano', 'm1', 'm2'].includes(t.id)) { S[t.id] = t.id === 'ano' ? t.value : +t.value; if (S.m1 > S.m2) t.id === 'm1' ? S.m2 = S.m1 : S.m1 = S.m2; desenhar(); }
  if (t.id === 'escond') { S.escond = t.checked; desenhar(); }
  if (t.id === 'soman') { S.soman = t.checked; desenhar(); }
  if (t.id === 'pess') { S.pess = +t.value; guarda.set('pessoa', S.pess); desenhar(); }
  if (t.dataset.regra) { try { await op('feriado', { regra: t.dataset.regra, off: !t.checked }); desenhar(); } catch (e) { t.checked = !t.checked; aviso(e.message); } }
  if (t.dataset.h) gravaDia(t.dataset.h, t);
  if (t.id === 'f-blue' && t.files[0]) { const er = $('#berro'); er.textContent = ''; aviso('A ler o backup…'); try { const j = await api('POST', 'bluecoins', t.files[0], 'application/octet-stream'); await carregar(); const e = db.all('accounts').find(c => c.blue)?.entity || (S.ent === '*' ? (E().find(e => e.tipo !== 'snc') || E()[0]).id : S.ent); S.blue = { ...j, entity: e, contas: Core.proporBlue(db, e, j.contas, hoje()).sort((a, b) => Math.abs(b.saldo) - Math.abs(a.saldo)) }; $('#aviso').textContent = ''; desenhar(); scrollTo(0, 0); } catch (e) { $('#aviso').textContent = ''; er.textContent = e.message; } }
  if (t.name === 'bent' && S.blue) { S.blue.entity = +t.value; for (const c of S.blue.contas) if (c.dest === 'divida:' + t.value) c.dest = 'pessoa'; desenhar(); }
  if (t.dataset.bc) { const c = S.blue.contas.find(c => String(c.blue) === t.dataset.bc); c.dest = tiposDe(t.value, S.blue.entity)[0][0]; S.blue.ant = $('#b-ant')?.open; desenhar(); }
  if (t.dataset.bd || t.dataset.bo) { const c = S.blue.contas.find(c => String(c.blue) === (t.dataset.bd || t.dataset.bo)); if (t.dataset.bd) c.dest = t.value; else { S.blue.ant = $('#b-ant')?.open; c.off = t.checked; } desenhar(); }
  if (t.dataset.is) { const l = S.imp.linhas[t.dataset.is]; l.sim = t.checked; desenhar(); }
  if (t.dataset.ic) S.imp.linhas[t.dataset.ic].conta = N(t.value);
});

function entrada(instalar) {
  if (folha.open) fechar(); db = null;
  $('#app').innerHTML = h`<div class="entrar"><div class="faixa" aria-hidden="true"><i class="e1"></i><i class="e2"></i><i class="e3"></i></div><h1>${instalar ? 'Primeira utilização' : 'Contas'}</h1>${instalar && h`<p class="dim">Cria o teu acesso. O código está nos registos (Logs) do contentor no Unraid.</p>`}<form id="entrar" novalidate>${instalar && campo('Código de instalação', inp('codigo', '', 'autocomplete="off"'))}${campo('Nome', inp('nome', '', 'autocomplete="username"'))}${campo(instalar ? 'Palavra-passe (10 ou mais caracteres)' : 'Palavra-passe', inp('senha', '', `type="password" autocomplete="${instalar ? 'new' : 'current'}-password"`))}<p class="erro" role="alert"></p><button class="bt p">${instalar ? 'Criar acesso' : 'Entrar'}</button></form></div>`;
  $('#entrar').addEventListener('submit', async ev => { ev.preventDefault(); const f = ev.target, b = $('button', f); b.disabled = true; try { await api('POST', instalar ? 'instalar' : 'entrar', ler(f)); await comecar(); } catch (e) { $('.erro', f).textContent = e.message; } finally { b.disabled = false; } });
}
async function comecar() { await carregar(); desenhar(); if (location.hash === '#comprei') { history.replaceState(null, '', location.pathname); if (E().length) comprei(); } }
document.addEventListener('toggle', ev => { if (ev.target.id === 'b-ant' && S.blue) S.blue.ant = ev.target.open; }, true);
/* Mostra o que foi registado noutro aparelho. */
const fresco = async () => { if (DEMO || !db || document.hidden || folha.open || S.imp || S.blue || document.activeElement?.matches('main input')) return; try { if ((await api('GET', 'versao')).versao !== versao) { await carregar(); desenhar(); } } catch {} };
document.addEventListener('visibilitychange', fresco); setInterval(fresco, 45000);

if (DEMO) {
  const hot = window.claude?.hot, inicio = d => { db = new Core.Repo(d?.dados || Core.demo(hoje())); db.transacao(() => Core.migrar(db)); S.pess ||= db.all('people').find(p => p.name === 'Rui')?.id; if (d?.S) Object.assign(S, d.S); desenhar(); };
  hot?.snapshot?.(() => ({ dados: db.dump(), S: { ...S, imp: null, blue: null } })); hot?.ready ? hot.ready(inicio) : inicio(hot?.data);
} else comecar().catch(e => { if (!$('#entrar')) $('#app').innerHTML = h`<p class="espera">${e.message}</p>`; });
}
