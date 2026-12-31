// Spese fisse e fondo d'emergenza: regole e calcoli, funzioni pure.
// Una voce fissa = { id, name, words[] oppure category, every (1, 3, 6, 12 mesi), amount (facoltativo, importo scritto a mano) }.
// La media di ogni voce viene dai movimenti veri, sui mesi in cui è stata pagata: un mese saltato non la abbassa.
import { monthOf, shiftMonth, todayISO, sharedAccountNames, personalFlows, uid } from "./logic.js";

export const EVERY = [[1, "Ogni mese"], [3, "Ogni 3 mesi"], [6, "Ogni 6 mesi"], [12, "Ogni anno"]];
export const everyText = (n) => (EVERY.find((e) => e[0] === n) || EVERY[0])[1].toLowerCase();
const WINDOW = 6;
// spese che di solito arrivano a rate trimestrali: sindacato e cassa disoccupazione
const QUARTERLY = /krifa|a-kasse|fagforening/i;
// categorie intere che sono fisse per natura, e quelle in cui un importo ripetuto è quasi sempre una spesa fissa
const WHOLE = [["Casa", "Affitto e casa"], ["Spesa", "Spesa al supermercato"]];
const SURE = ["Abbonamento", "Utenze", "Trasporti"];
const NEVER = ["Casa", "Spesa", "Cibo", "Viaggi", "Svago", "Shopping"];

// descrizione ridotta alla parte che resta uguale ogni mese
export const noteKey = (n) => (n || "").toLowerCase().split(/ [–—-] | \(/)[0].replace(/https?:\/\/|www\.|\.(dk|com|it|eu|net)\b/g, "").replace(/\d+/g, " ").replace(/\s+/g, " ").trim();
const title = (k) => k.length <= 3 ? k.toUpperCase() : k.replace(/^./, (c) => c.toUpperCase());

// ogni uscita va a una sola voce: vince la parola più lunga, poi la categoria intera
export function assign(state) {
  const items = state.fixed || [], map = new Map(items.map((i) => [i.id, []]));
  state.transactions.forEach((t) => {
    if (t.type !== "out") return;
    const note = (t.note || "").toLowerCase();
    let best = null, len = 0;
    items.forEach((i) => (i.words || []).forEach((w) => { if (w.length > len && note.includes(w)) { best = i; len = w.length; } }));
    best = best || items.find((i) => i.category && i.category === t.category);
    if (best) map.get(best.id).push(t);
  });
  return map;
}

export function fixedStats(state, today = todayISO()) {
  const cur = monthOf(today), shared = sharedAccountNames(state.accounts), share = Math.min(100, Math.max(0, Number(state.settings.homeShare))) / 100;
  const mine = (t) => t.amount * (shared.has(t.account) ? share : 1);
  const all = [...new Set(state.transactions.map((t) => monthOf(t.date)))].filter((k) => k < cur).sort(), months = all.slice(-WINDOW);
  const map = assign(state), perMonth = Object.fromEntries(months.map((k) => [k, 0]));
  const rows = (state.fixed || []).map((item) => {
    const txs = map.get(item.id), every = item.every || 1, by = {};
    txs.forEach((t) => { const k = monthOf(t.date); by[k] = (by[k] || 0) + mine(t); });
    const keys = Object.keys(by).filter((k) => k <= cur).sort(), last = keys[keys.length - 1] || null;
    // mesi interi; se la voce è nuova e c'è solo il mese in corso, vale quello
    const from = every === 1 ? months[0] || cur : shiftMonth(cur, -Math.max(12, every)), closed = keys.filter((k) => k >= from && k < cur), use = closed.length ? closed : keys.filter((k) => k === cur);
    const once = use.length ? use.reduce((a, k) => a + by[k], 0) / use.length : 0, manual = Number(item.amount) > 0;
    const stopped = !manual && (!last || last < shiftMonth(cur, -(every + 1)));
    months.forEach((k) => { perMonth[k] += by[k] || 0; });
    const cat = item.category || (txs[0] && txs[0].category) || "";
    return { item, cat, every, manual, last, stopped, once: manual ? Number(item.amount) : once, monthly: (manual ? Number(item.amount) : once) / every, ids: txs.map((t) => t.id), shared: txs.some((t) => shared.has(t.account)) };
  }).sort((a, b) => b.monthly - a.monthly);
  const active = rows.filter((r) => !r.stopped);
  return { rows: active, stopped: rows.filter((r) => r.stopped), total: active.reduce((a, r) => a + r.monthly, 0), months, perMonth, idsOf: (k) => { const s = new Set([...map.values()].flat().filter((t) => monthOf(t.date) === k).map((t) => t.id)); return [...s]; } };
}

// fondo d'emergenza: voci segnate, più la soglia che resta sempre sul conto principale
export function emergency(state, today = todayISO()) {
  const s = state.settings, parts = [];
  state.accounts.forEach((a) => {
    const main = a.name === s.mainAccount;
    if (a.ef) parts.push([a.name, a.balance || 0]);
    else if (main && s.efBuffer) parts.push([`Soglia su ${a.name}`, Math.max(0, Math.min(a.balance || 0, Number(s.buffer) || 0))]);
    (a.subaccounts || []).forEach((x) => {
      const full = `${a.name} · ${x.name}`;
      if (x.ef) parts.push([x.name, x.balance || 0]);
      else if (full === s.mainAccount && s.efBuffer) parts.push([`Soglia su ${x.name}`, Math.max(0, Math.min(x.balance || 0, Number(s.buffer) || 0))]);
    });
  });
  state.deposits.forEach((d) => { if (d.ef) parts.push([d.name, d.balance || 0]); });
  const have = parts.reduce((a, p) => a + p[1], 0), fixed = fixedStats(state, today).total, need = fixed * (Number(s.efMonths) || 0);
  // confronto onesto: quanto durerebbe spendendo come sempre, non solo le fisse
  const cur = monthOf(today), outs = personalFlows(state.transactions, sharedAccountNames(state.accounts)).filter((f) => f.kind === "out" && monthOf(f.date) < cur), ks = [...new Set(outs.map((f) => monthOf(f.date)))].sort().slice(-WINDOW);
  const real = ks.length ? outs.filter((f) => ks.includes(monthOf(f.date))).reduce((a, f) => a + f.amount, 0) / ks.length : 0;
  return { parts: parts.filter((p) => p[1] > 0), have, fixed, need, months: fixed > 0 ? have / fixed : null, real, realMonths: real > 0 ? have / real : null };
}

// spese che sembrano fisse e non sono ancora in elenco. sure = si possono aggiungere senza chiedere
export function proposals(state, today = todayISO()) {
  const cur = monthOf(today), from = shiftMonth(cur, -WINDOW), taken = new Set([...assign(state).values()].flat().map((t) => t.id)), hidden = new Set(state.fixedHidden || []);
  const outs = state.transactions.filter((t) => t.type === "out" && monthOf(t.date) >= from && monthOf(t.date) <= cur), out = [];
  const has = (c) => (state.fixed || []).some((i) => i.category === c);
  WHOLE.forEach(([category, name]) => { if (!has(category) && new Set(outs.filter((t) => t.category === category).map((t) => monthOf(t.date))).size > 1) out.push({ name, category, every: 1, sure: true }); });
  const groups = [];
  [...outs].filter((t) => !taken.has(t.id) && !NEVER.includes(t.category)).sort((a, b) => (a.date < b.date ? 1 : -1)).forEach((t) => {
    const k = noteKey(t.note), mk = monthOf(t.date);
    const g = groups.find((x) => k && x.keys.has(k)) || groups.find((x) => x.cat === t.category && Math.abs(t.amount - x.amount) <= x.amount * 0.03 && !x.months.has(mk));
    if (g) { if (k) g.keys.add(k); g.months.add(mk); g.list.push(t); }
    else groups.push({ keys: new Set(k ? [k] : []), cat: t.category, amount: t.amount, months: new Set([mk]), list: [t] });
  });
  groups.forEach((g) => {
    const main = [...g.keys][0];
    if (!main || main.length < 3) return;
    const quarterly = QUARTERLY.test(main), med = g.list.map((t) => t.amount).sort((a, b) => a - b)[Math.floor(g.list.length / 2)];
    const steady = new Set(g.list.filter((t) => Math.abs(t.amount - med) <= med * 0.05).map((t) => monthOf(t.date))).size;
    const last = [...g.months].sort().pop();
    if (!quarterly && (steady < 2 || last < shiftMonth(cur, -2))) return;
    // una seconda parola entra solo se trova importi simili: così un acquisto qualsiasi non finisce tra gli abbonamenti
    const words = [...g.keys].filter((w, i) => i === 0 || (w.length >= 4 && outs.filter((t) => (t.note || "").toLowerCase().includes(w)).every((t) => Math.abs(t.amount - med) <= med * 0.15)));
    if (!hidden.has(main)) out.push({ name: title(main), words, every: quarterly ? 3 : 1, amountSeen: med, sure: quarterly || SURE.includes(g.cat) });
  });
  return out;
}
export const toItem = ({ name, words, category, every, amount }) => ({ id: uid(), name, ...(category ? { category } : { words: words || [] }), every: every || 1, ...(Number(amount) > 0 ? { amount: Number(amount) } : {}) });

// primo avvio della funzione: l'elenco parte già compilato con le spese riconosciute nei movimenti
export function seedFixed(state) {
  if (Array.isArray(state.fixed)) return state;
  const base = { ...state, fixed: [] }, home = state.settings.home.includes("fisse") ? state.settings.home : state.settings.home.flatMap((k) => (k === "mese" ? [k, "fisse"] : [k]));
  return {
    ...base, fixed: proposals(base).filter((p) => p.sure).map(toItem),
    settings: { ...state.settings, home: home.includes("fisse") ? home : [...home, "fisse"] },
    deposits: state.deposits.map((d) => (d.ef === undefined ? { ...d, ef: /emergenza/i.test(d.name) } : d)),
    accounts: state.accounts.map((a) => ({ ...a, subaccounts: (a.subaccounts || []).map((x) => (x.ef === undefined ? { ...x, ef: /emergenza/i.test(x.name) } : x)) })),
  };
}
