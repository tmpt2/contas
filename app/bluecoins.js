/* Lê um backup do Bluecoins (.fydb, que é uma base de dados SQLite) e devolve só o que interessa para a importação.
   Os valores vêm em milionésimos e já na moeda principal, mesmo nas contas noutras moedas. */
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const Core = require('./public/core.js');

function lerBluecoins(buf, pasta = os.tmpdir()) {
  const falha = m => { throw new Core.Erro(m); };
  if (buf.toString('latin1', 0, 15) !== 'SQLite format 3') falha('Este ficheiro não é um backup do Bluecoins (.fydb).');
  const dir = fs.mkdtempSync(path.join(pasta, 'bluecoins-')), f = path.join(dir, 'b.db'); let b;
  try {
    fs.writeFileSync(f, buf); b = new DatabaseSync(f, { readOnly: true });
    const q = s => b.prepare(s).all(), cent = v => Math.sign(v) * Math.round(Math.abs(v) / 1e4), hoje = new Date().toISOString().slice(0, 10);
    let T, C, K;
    try {
      C = q('SELECT a.accountsTableID id, a.accountName nome, a.accountHidden oculta, t.accountTypeName tipo FROM ACCOUNTSTABLE a LEFT JOIN ACCOUNTTYPETABLE t ON t.accountTypeTableID = a.accountTypeID');
      K = q('SELECT c.categoryTableID id, c.childCategoryName nome, p.parentCategoryName mae FROM CHILDCATEGORYTABLE c LEFT JOIN PARENTCATEGORYTABLE p ON p.parentCategoryTableID = c.parentCategoryID');
      /* deletedTransaction = 5 são os movimentos apagados que o Bluecoins ainda guarda */
      T = q('SELECT x.transactionsTableID id, x.accountID conta, x.uidPairID par, x.transactionTypeID tipo, x.amount v, x.date d, x.categoryID cat, x.notes nota, i.itemName nome FROM TRANSACTIONSTABLE x LEFT JOIN ITEMTABLE i ON i.itemTableID = x.itemID WHERE coalesce(x.deletedTransaction, 6) <> 5 ORDER BY x.date, x.transactionsTableID');
    } catch { falha('Não reconheço o formato deste backup do Bluecoins.'); }
    const conta = new Map(C.map(c => [c.id, { blue: c.id, nome: c.nome || '?', tipo: c.tipo || '', oculta: !!c.oculta, saldo: 0, n: 0, ultimo: '', primeiro: '', ini: 0 }])), por = new Map(T.map(t => [t.id, t])), feito = new Set(), movs = [], usadas = {};
    const futuro = t => t.d.slice(0, 10) > hoje; let futuros = 0;
    for (const t of T) {
      const c = conta.get(t.conta), v = cent(t.v), d = String(t.d).slice(0, 10); if (futuro(t)) { futuros++; continue; } if (!c || !v) continue;
      c.saldo += v; c.n++; c.primeiro ||= d; c.ultimo = d;
      if (t.tipo === 2) { c.ini += v; continue; } /* saldo inicial */
      const m = { id: t.id, d, v: Math.abs(v), conta: t.conta, desc: t.nome || '', nota: t.nota || '' };
      if (t.tipo === 5) {
        if (feito.has(t.id)) continue; const p = por.get(t.par);
        if (p && p !== t && cent(p.v) === -v && conta.has(p.conta) && !futuro(p)) { feito.add(p.id); movs.push({ ...m, id: Math.min(t.id, p.id), t: 'T', conta: v < 0 ? t.conta : p.conta, para: v < 0 ? p.conta : t.conta }); continue; }
        movs.push({ ...m, t: v < 0 ? 'D' : 'R', cat: null }); continue; /* meia transferência: a outra conta já não existe */
      }
      const tp = v < 0 ? 'D' : 'R', u = usadas[tp + t.cat] ||= { id: t.cat, type: tp, ultimo: '' }; u.ultimo = d; movs.push({ ...m, t: tp, cat: t.cat });
    }
    /* Nome completo da categoria ('Carro: Combustível') e as duas partes, para criar as contas com o mesmo desenho. */
    const sem = x => !x || /^\(/.test(x), nomes = new Map(K.map(k => [k.id, sem(k.nome) ? { nome: 'Por classificar' } : sem(k.mae) || k.mae === k.nome ? { nome: k.nome, mae: k.nome } : { nome: k.mae + ': ' + k.nome, mae: k.mae, filha: k.nome }]));
    return { contas: [...conta.values()].filter(c => c.n), cats: Object.values(usadas).map(u => ({ ...u, ...(nomes.get(u.id) || { nome: 'Por classificar' }) })), movs, futuros };
  } finally { try { b?.close(); } catch {} fs.rmSync(dir, { recursive: true, force: true }); }
}
module.exports = { lerBluecoins };
