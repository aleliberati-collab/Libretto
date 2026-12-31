// Libretto: tutte le modifiche ai dati, come funzioni pure stato → stato.
// Le usano sia l'interfaccia sia il coach: così una modifica del coach passa dalle stesse regole di una fatta a mano.
import {
  uid, r2c, todayISO, applyTx, accountNames, accountExists, fmt, monthOf, shiftMonth, monthName, dateLabel,
  sharedAccountNames, personalFlows, EXTERNAL_TARGETS, INVEST_BUCKETS, shortAcc,
} from "./logic.js";
import { toItem, EVERY, everyText, fixedStats } from "./fisse.js";

const byDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

export const addTxs = (s, txs, updateBalances = true) => {
  let st = { accounts: s.accounts, investments: s.investments };
  const full = txs.map((t) => ({ ...t, id: uid() }));
  if (updateBalances) full.forEach((t) => { st = applyTx(st, t, 1); });
  return { ...s, ...st, transactions: [...full, ...s.transactions].sort(byDate) };
};
export const deleteTx = (s, id) => {
  const tx = s.transactions.find((t) => t.id === id);
  if (!tx) return s;
  const st = tx.noBalance ? {} : applyTx(s, tx, -1);
  return { ...s, ...st, transactions: s.transactions.filter((t) => t.id !== id) };
};
export const updateTx = (s, id, patch) => {
  const oldTx = s.transactions.find((t) => t.id === id);
  if (!oldTx) return s;
  const newTx = { ...oldTx, ...patch };
  let st = { accounts: s.accounts, investments: s.investments };
  if (!oldTx.noBalance) { st = applyTx(st, oldTx, -1); st = applyTx(st, newTx, 1); }
  return { ...s, ...st, transactions: s.transactions.map((t) => (t.id === id ? newTx : t)).sort(byDate) };
};
export const addCategory = (s, kind, name) => {
  const key = kind === "in" ? "categoriesIn" : "categoriesOut";
  return s[key].includes(name) ? s : { ...s, [key]: [...s[key], name] };
};
export const deleteCategory = (s, kind, name) => {
  const key = kind === "in" ? "categoriesIn" : "categoriesOut";
  return s[key].length <= 1 ? s : { ...s, [key]: s[key].filter((c) => c !== name) };
};
// una regola nuova sulla stessa parola sostituisce la vecchia
export const addRules = (s, rules) => {
  const words = new Set(rules.map((r) => r.match.toLowerCase()));
  return rules.length ? { ...s, rules: [...rules, ...s.rules.filter((r) => !words.has(r.match.toLowerCase()))] } : s;
};
export const addTransferRules = (s, rules) => {
  const words = new Set(rules.map((r) => r.match.toLowerCase()));
  return rules.length ? { ...s, transferRules: [...rules, ...(s.transferRules || []).filter((r) => !words.has(r.match.toLowerCase()))] } : s;
};
export const setSettings = (s, patch) => ({ ...s, settings: { ...s.settings, ...patch } });

// ---------- spese fisse ----------
export const addFixed = (s, p) => ({ ...s, fixed: [...(s.fixed || []), toItem(p)] });
export const updateFixed = (s, id, p) => ({ ...s, fixed: s.fixed.map((x) => (x.id === id ? { ...toItem(p), id } : x)) });
export const deleteFixed = (s, id) => { const x = s.fixed.find((i) => i.id === id); return { ...s, fixed: s.fixed.filter((i) => i.id !== id), fixedHidden: [...(s.fixedHidden || []), ...(x && x.words && x.words.length ? x.words : x && x.inside ? [x.group] : [])] }; };
export const hideFixed = (s, key) => ({ ...s, fixedHidden: [...(s.fixedHidden || []), key] });

// ---------- voci del patrimonio: conti, sottoconti, depositi, investimenti ----------
// ref = { kind: "account" | "sub" | "deposit" | "invest", id, parent }
export function listItems(s) {
  const out = [];
  s.accounts.forEach((a) => {
    out.push({ ref: { kind: "account", id: a.id }, name: a.name, full: a.name, value: a.balance || 0, goal: !!a.goal, shared: !!a.shared, ef: !!a.ef });
    (a.subaccounts || []).forEach((x) => out.push({ ref: { kind: "sub", id: x.id, parent: a.id }, name: x.name, full: `${a.name} · ${x.name}`, value: x.balance || 0, goal: !!x.goal, shared: !!x.shared, ef: !!x.ef }));
  });
  s.deposits.forEach((d) => out.push({ ref: { kind: "deposit", id: d.id }, name: d.name, full: d.name, value: d.balance || 0, goal: !!d.goal, ef: !!d.ef, rate: d.rate, end: d.end || "" }));
  s.investments.forEach((i) => out.push({ ref: { kind: "invest", id: i.id }, name: i.label, full: i.label, value: i.value || 0, goal: !!i.goal, bucket: i.bucket, date: i.date }));
  return out;
}
export const sameRef = (a, b) => a && b && a.kind === b.kind && a.id === b.id;
export const findItem = (s, ref) => listItems(s).find((x) => sameRef(x.ref, ref));

// rinominare un conto aggiorna anche movimenti, regole e piano: prima restavano appesi al vecchio nome
function renameRefs(s, from, to) {
  const fix = (n) => (n === from ? to : n && n.startsWith(from + " · ") ? to + n.slice(from.length) : n);
  const set = { ...s.settings };
  ["mainAccount", "investAccount", "extraAccount", "tradingAccount"].forEach((k) => { set[k] = fix(set[k]); });
  return {
    ...s, settings: set,
    transactions: s.transactions.map((t) => (fix(t.account) !== t.account || fix(t.toAccount) !== t.toAccount ? { ...t, account: fix(t.account), ...(t.toAccount ? { toAccount: fix(t.toAccount) } : {}) } : t)),
    transferRules: (s.transferRules || []).map((r) => ({ ...r, to: fix(r.to) })),
  };
}
export function updateItem(s, ref, patch) {
  const cur = findItem(s, ref);
  if (!cur) return s;
  let st = s;
  if (patch.name && patch.name !== cur.name && (ref.kind === "account" || ref.kind === "sub")) {
    st = renameRefs(s, cur.full, ref.kind === "sub" ? cur.full.slice(0, cur.full.length - cur.name.length) + patch.name : patch.name);
  }
  const map = (o, val, nam) => {
    const x = { ...o };
    if (patch.value !== undefined) x[val] = r2c(patch.value);
    if (patch.name) x[nam] = patch.name;
    ["goal", "ef", "shared", "rate", "end", "bucket"].forEach((k) => { if (patch[k] !== undefined) x[k] = patch[k]; });
    return x;
  };
  if (ref.kind === "account") return { ...st, accounts: st.accounts.map((a) => (a.id === ref.id ? map(a, "balance", "name") : a)) };
  if (ref.kind === "sub") return { ...st, accounts: st.accounts.map((a) => (a.id === ref.parent ? { ...a, subaccounts: a.subaccounts.map((x) => (x.id === ref.id ? map(x, "balance", "name") : x)) } : a)) };
  if (ref.kind === "deposit") return { ...st, deposits: st.deposits.map((d) => (d.id === ref.id ? map(d, "balance", "name") : d)) };
  return { ...st, investments: st.investments.map((i) => (i.id === ref.id ? { ...map(i, "value", "label"), ...(patch.value !== undefined ? { date: todayISO() } : {}) } : i)) };
}
export function deleteItem(s, ref) {
  if (ref.kind === "account") return { ...s, accounts: s.accounts.filter((a) => a.id !== ref.id) };
  if (ref.kind === "sub") return { ...s, accounts: s.accounts.map((a) => (a.id === ref.parent ? { ...a, subaccounts: a.subaccounts.filter((x) => x.id !== ref.id) } : a)) };
  if (ref.kind === "deposit") return { ...s, deposits: s.deposits.filter((d) => d.id !== ref.id) };
  return { ...s, investments: s.investments.filter((i) => i.id !== ref.id) };
}
export function addItem(s, kind, v) {
  const id = uid();
  if (kind === "account") return { ...s, accounts: [...s.accounts, { id, name: v.name, balance: v.value || 0, goal: !!v.goal, ef: !!v.ef, shared: !!v.shared, subaccounts: [] }] };
  if (kind === "sub") return { ...s, accounts: s.accounts.map((a) => (a.id === v.parent ? { ...a, subaccounts: [...(a.subaccounts || []), { id, name: v.name, balance: v.value || 0, goal: !!v.goal, ef: !!v.ef, shared: !!v.shared }] } : a)) };
  if (kind === "deposit") return { ...s, deposits: [...s.deposits, { id, name: v.name, balance: v.value || 0, rate: v.rate || 0, end: v.end || "", note: "", goal: !!v.goal, ef: !!v.ef }] };
  return { ...s, investments: [...s.investments, { id, bucket: v.bucket || INVEST_BUCKETS[0].key, label: v.name, value: v.value || 0, goal: !!v.goal, date: todayISO() }] };
}

// ---------- schede personalizzate della Home ----------
export const CARD_METRICS = { spesa: "Uscite", entrate: "Entrate", conteggio: "Numero di movimenti", risparmio: "Risparmio" };
export const CARD_PERIODS = { mese: "questo mese", mese_scorso: "mese scorso", media: "media mensile", anno: "ultimi 12 mesi" };
export function cardValue(s, card, today = todayISO()) {
  const flows = personalFlows(s.transactions, sharedAccountNames(s.accounts));
  const acc = new Map(s.transactions.map((t) => [t.id, t.account]));
  const mk = monthOf(today);
  const past = [...new Set(flows.map((f) => monthOf(f.date)))].filter((k) => k < mk).sort().slice(-6);
  const inPeriod = (f) => { const k = monthOf(f.date); return card.periodo === "mese_scorso" ? k === shiftMonth(mk, -1) : card.periodo === "media" ? past.includes(k) : card.periodo === "anno" ? k > shiftMonth(mk, -12) : k === mk; };
  const txt = (card.testo || "").toLowerCase();
  const hit = flows.filter((f) => inPeriod(f) && (!card.categoria || f.category === card.categoria) && (!txt || (f.note || "").toLowerCase().includes(txt)) && (!card.conto || acc.get(f.id) === card.conto));
  const sum = (k) => hit.filter((f) => f.kind === k).reduce((a, f) => a + f.amount, 0);
  let v = card.misura === "entrate" ? sum("in") : card.misura === "conteggio" ? hit.length : card.misura === "risparmio" ? sum("in") - sum("out") : sum("out");
  if (card.periodo === "media" && past.length) v /= past.length;
  return { value: v, ids: hit.map((f) => f.id) };
}

// ---------- operazioni proposte dal coach ----------
export const HOME_SECTIONS = { dafare: "Da fare", mese: "Questo mese", fisse: "Spese fisse", schede: "Le tue schede", coach: "Coach", patrimonio: "Obiettivo", spese: "Spese per categoria", casa: "Conto di casa" };
const SETTING_LABELS = {
  goalName: "Nome dell'obiettivo", goal: "Obiettivo", pacPct: "PAC, % del netto", extraPct: "Extra, % del netto", trading: "Trading al mese", buffer: "Soglia sul conto principale",
  saxoPct: "Quota Saxo, %", eurDkk: "Cambio EUR/DKK", mainAccount: "Conto stipendio", investAccount: "Conto investimenti", extraAccount: "Conto Extra", tradingAccount: "Conto trading",
  glide: "Regola azioni/obbligazioni", bondPct: "Obbligazioni oggi, %", bondFrom: "Regola età, dal mese", coachNote: "Note per il coach",
  homeShare: "La tua quota delle spese di casa, %", efMonths: "Fondo d'emergenza, mesi",
};
const NUM = { goal: [1, 1e9], pacPct: [0, 100], extraPct: [0, 100], trading: [0, 1e6], buffer: [0, 1e7], saxoPct: [0, 100], eurDkk: [1, 20], bondPct: [0, 100], homeShare: [0, 100], efMonths: [1, 24] };
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(new Date(d + "T12:00:00"));
const clip = (t, n) => String(t == null ? "" : t).slice(0, n);

// Controlla le operazioni una per una e prepara l'anteprima. Non scrive nulla: restituisce lo stato risultante.
// Se una sola operazione è sbagliata, l'intera proposta viene rifiutata (con il motivo), mai applicata a metà.
export function planOps(state, ops) {
  const lines = [], errors = [];
  let s = state;
  const item = (nome) => {
    const n = clip(nome, 120).trim().toLowerCase(), all = listItems(s);
    const m = all.filter((x) => x.full.toLowerCase() === n);
    const k = m.length ? m : all.filter((x) => x.name.toLowerCase() === n);
    if (k.length !== 1) throw k.length ? `"${nome}" è ambiguo: usa il nome completo` : `voce "${nome}" inesistente`;
    return k[0];
  };
  const conto = (n, ext) => { if (accountExists(s, n) || (ext && EXTERNAL_TARGETS[n])) return n; throw `conto "${n}" inesistente`; };
  const cat = (c, tipo) => { const l = tipo === "in" ? s.categoriesIn : s.categoriesOut; if (l.includes(c)) return c; throw `categoria "${c}" inesistente per ${tipo === "in" ? "le entrate" : "le uscite"}`; };
  const amount = (v) => { const n = Number(v); if (!(n > 0) || n > 1e8) throw `importo non valido: ${v}`; return r2c(n); };
  const TIPI = { uscita: "out", entrata: "in", trasferimento: "transfer" };
  const txName = (t) => `${t.note || t.category}, ${dateLabel(t.date)}`;
  (Array.isArray(ops) ? ops : []).slice(0, 60).forEach((o, i) => {
    try {
      const op = o && o.op;
      if (op === "movimento_modifica") {
        const ids = Array.isArray(o.ids) ? o.ids : [];
        if (!ids.length) throw "mancano gli id dei movimenti";
        ids.forEach((id) => {
          const t = s.transactions.find((x) => x.id === id);
          if (!t) throw `movimento ${id} inesistente`;
          const p = {};
          const type = o.tipo ? TIPI[o.tipo] : t.type;
          if (!type) throw `tipo "${o.tipo}" non valido`;
          if (type !== t.type) p.type = type;
          if (o.data !== undefined) { if (!isDate(o.data)) throw `data non valida: ${o.data}`; p.date = o.data; }
          if (o.importo !== undefined) p.amount = amount(o.importo);
          if (o.nota !== undefined) p.note = clip(o.nota, 80);
          if (o.conto !== undefined) p.account = conto(o.conto);
          if (type === "transfer") { p.category = "Trasferimento"; p.toAccount = conto(o.verso || t.toAccount, true); if (p.toAccount === (p.account || t.account)) throw "un trasferimento deve cambiare conto"; }
          else if (o.categoria !== undefined || type !== t.type) p.category = cat(o.categoria, type);
          const show = { type: "tipo", date: "data", amount: "importo", note: "nota", account: "conto", toAccount: "verso", category: "categoria" };
          const diff = Object.keys(p).filter((k) => p[k] !== t[k]);
          if (!diff.length) return;
          s = updateTx(s, id, p);
          const val = (k, v) => (k === "amount" ? `${fmt(v)} DKK` : k === "type" ? ({ out: "uscita", in: "entrata", transfer: "trasferimento" })[v] : k === "account" || k === "toAccount" ? shortAcc(v || "") : v || "nessuna");
          lines.push({ what: `${txName(t)} · ${fmt(t.amount)} DKK`, from: diff.map((k) => val(k, t[k])).join(", "), to: diff.map((k) => `${show[k] === "categoria" ? "" : show[k] + " "}${val(k, p[k])}`).join(", ") });
        });
      } else if (op === "movimento_aggiungi") {
        const type = TIPI[o.tipo];
        if (!type) throw `tipo "${o.tipo}" non valido`;
        const date = o.data || todayISO();
        if (!isDate(date)) throw `data non valida: ${o.data}`;
        const t = { date, type, amount: amount(o.importo), account: conto(o.conto || s.settings.mainAccount), note: clip(o.nota, 80), source: "coach" };
        if (type === "transfer") { t.toAccount = conto(o.verso, true); t.category = "Trasferimento"; if (t.toAccount === t.account) throw "un trasferimento deve cambiare conto"; }
        else t.category = cat(o.categoria, type);
        s = addTxs(s, [t]);
        lines.push({ what: `Nuovo movimento: ${txName(t)}`, to: `${type === "in" ? "+" : type === "out" ? "−" : ""}${fmt(t.amount)} DKK · ${type === "transfer" ? `${shortAcc(t.account)} → ${shortAcc(t.toAccount)}` : `${t.category} · ${shortAcc(t.account)}`}` });
      } else if (op === "movimento_elimina") {
        const ids = Array.isArray(o.ids) ? o.ids : [];
        if (!ids.length) throw "mancano gli id dei movimenti";
        ids.forEach((id) => { const t = s.transactions.find((x) => x.id === id); if (!t) throw `movimento ${id} inesistente`; s = deleteTx(s, id); lines.push({ what: txName(t), from: `${fmt(t.amount)} DKK`, to: "eliminato", danger: true }); });
      } else if (op === "saldo") {
        const x = item(o.nome), v = Number(o.valore);
        if (!isFinite(v) || o.valore === null || o.valore === "") throw `valore non valido per ${o.nome}`;
        s = updateItem(s, x.ref, { value: v });
        lines.push({ what: x.name, from: `${fmt(x.value)} DKK`, to: `${fmt(v)} DKK` });
      } else if (op === "voce_rinomina") {
        const x = item(o.nome), n = clip(o.nuovo, 60).trim();
        if (!n || n.includes(" · ")) throw "nome nuovo non valido";
        s = updateItem(s, x.ref, { name: n });
        lines.push({ what: "Rinomina", from: x.name, to: n });
      } else if (op === "voce_obiettivo") {
        const x = item(o.nome);
        s = updateItem(s, x.ref, { goal: !!o.conta });
        lines.push({ what: x.name, from: x.goal ? "conta per l'obiettivo" : "fuori dall'obiettivo", to: o.conta ? "conta per l'obiettivo" : "fuori dall'obiettivo" });
      } else if (op === "categoria_aggiungi") {
        const n = clip(o.nome, 30).trim();
        if (!n) throw "nome categoria mancante";
        s = addCategory(s, o.tipo === "entrata" ? "in" : "out", n);
        lines.push({ what: "Nuova categoria", to: n });
      } else if (op === "regola_aggiungi") {
        const w = clip(o.parola, 40).trim().toLowerCase();
        if (w.length < 2) throw "parola della regola troppo corta";
        const c = cat(o.categoria, "out");
        s = addRules(s, [{ match: w, category: c }]);
        lines.push({ what: `Nei prossimi import, "${w}"`, to: c });
      } else if (op === "impostazione") {
        const k = o.chiave;
        if (!SETTING_LABELS[k]) throw `impostazione "${k}" non modificabile`;
        let v = o.valore;
        if (NUM[k]) { v = Number(v); if (!(v >= NUM[k][0] && v <= NUM[k][1])) throw `valore fuori dai limiti per ${SETTING_LABELS[k]}`; }
        else if (/Account$/.test(k)) v = conto(v);
        else if (k === "glide") { if (v !== "fasi" && v !== "eta") throw "glide accetta solo fasi o eta"; }
        else if (k === "bondFrom") { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw "bondFrom vuole AAAA-MM"; }
        else v = clip(v, k === "coachNote" ? 1500 : 60);
        const old = s.settings[k];
        s = setSettings(s, { [k]: v });
        const say = (x) => (k === "glide" ? (x === "eta" ? "regola età" : "a fasi di capitale") : NUM[k] ? new Intl.NumberFormat("it-IT").format(x) : clip(x, 80) || "vuoto");
        lines.push({ what: SETTING_LABELS[k], from: say(old), to: say(v) });
      } else if (op === "home") {
        const l = [...new Set(Array.isArray(o.sezioni) ? o.sezioni : [])];
        if (!l.length || l.some((x) => !HOME_SECTIONS[x])) throw `sezioni valide: ${Object.keys(HOME_SECTIONS).join(", ")}`;
        const old = s.settings.home;
        s = setSettings(s, { home: l });
        lines.push({ what: "Sezioni della Home", from: old.map((x) => HOME_SECTIONS[x]).join(", "), to: l.map((x) => HOME_SECTIONS[x]).join(", ") });
      } else if (op === "scheda_aggiungi") {
        const c = { id: uid(), titolo: clip(o.titolo, 40).trim(), misura: o.misura || "spesa", periodo: o.periodo || "mese" };
        if (!c.titolo) throw "titolo della scheda mancante";
        if (!CARD_METRICS[c.misura]) throw `misure valide: ${Object.keys(CARD_METRICS).join(", ")}`;
        if (!CARD_PERIODS[c.periodo]) throw `periodi validi: ${Object.keys(CARD_PERIODS).join(", ")}`;
        if (o.categoria) { if (![...s.categoriesOut, ...s.categoriesIn, "Quota casa"].includes(o.categoria)) throw `categoria "${o.categoria}" inesistente`; c.categoria = o.categoria; }
        if (o.testo) c.testo = clip(o.testo, 40);
        if (o.conto) c.conto = conto(o.conto);
        if (Number(o.riferimento) > 0) c.riferimento = Number(o.riferimento);
        s = { ...s, cards: [...s.cards.filter((x) => x.titolo.toLowerCase() !== c.titolo.toLowerCase()), c] };
        if (!s.settings.home.includes("schede")) s = setSettings(s, { home: [...s.settings.home, "schede"] });
        const v = cardValue(s, c).value;
        lines.push({ what: `Nuova scheda in Home: ${c.titolo}`, to: `${fmt(v)}${c.misura === "conteggio" ? "" : " DKK"} · ${CARD_PERIODS[c.periodo]}` });
      } else if (op === "fissa_aggiungi") {
        const p = { name: clip(o.nome, 40).trim(), every: Number(o.ogni) || 1 };
        if (!p.name) throw "nome della spesa fissa mancante";
        if (!EVERY.some((e) => e[0] === p.every)) throw "ogni accetta 1, 3, 6 o 12 mesi";
        if (o.categoria) p.category = cat(o.categoria, "out"); else p.words = (Array.isArray(o.parole) ? o.parole : [o.parole]).map((w) => clip(w, 40).trim().toLowerCase()).filter((w) => w.length > 1);
        if (o.importo !== undefined) p.amount = amount(o.importo);
        if (!p.category && !p.words.length && !p.amount) throw "servono parole, categoria o importo";
        const old = (s.fixed || []).find((x) => x.name.toLowerCase() === p.name.toLowerCase());
        if (old) { p.group = old.group; if (old.inside && p.amount) p.inside = true; }
        s = old ? updateFixed(s, old.id, p) : addFixed(s, p);
        const S = fixedStats(s), r = [...S.rows, ...S.stopped].find((x) => x.item.name === p.name);
        lines.push({ what: `Spesa fissa: ${p.name}`, to: r.stopped ? "nessun movimento recente" : `${fmt(r.monthly)} DKK al mese · ${everyText(p.every)}` });
      } else if (op === "fissa_elimina") {
        const x = (s.fixed || []).find((i) => i.name.toLowerCase() === clip(o.nome, 40).trim().toLowerCase());
        if (!x) throw `spesa fissa "${o.nome}" inesistente`;
        s = deleteFixed(s, x.id);
        lines.push({ what: x.name, to: "tolta dalle spese fisse", danger: true });
      } else if (op === "scheda_elimina") {
        const c = s.cards.find((x) => x.titolo.toLowerCase() === clip(o.titolo, 40).trim().toLowerCase());
        if (!c) throw `scheda "${o.titolo}" inesistente`;
        s = { ...s, cards: s.cards.filter((x) => x !== c) };
        lines.push({ what: `Scheda ${c.titolo}`, to: "tolta dalla Home", danger: true });
      } else throw `operazione "${op}" sconosciuta`;
    } catch (e) { errors.push(`Operazione ${i + 1}: ${typeof e === "string" ? e : "non valida"}`); }
  });
  if (!lines.length && !errors.length) errors.push("Nessuna modifica: i dati sono già così");
  return { next: errors.length ? state : s, lines, errors };
}
