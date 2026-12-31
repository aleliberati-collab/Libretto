// Spese fisse e fondo d'emergenza: regole e calcoli, funzioni pure.
// Una voce fissa = { id, name, words[] oppure category, every (1, 3, 6, 12 mesi), amount (facoltativo, importo scritto a mano) }.
// La media di ogni voce viene dai movimenti veri, sui mesi in cui è stata pagata: un mese saltato non la abbassa.
import { monthOf, shiftMonth, todayISO, sharedAccountNames, personalFlows, uid } from "./logic.js";

export const EVERY = [[1, "Ogni mese"], [3, "Ogni 3 mesi"], [6, "Ogni 6 mesi"], [12, "Ogni anno"]];
export const everyText = (n) => (EVERY.find((e) => e[0] === n) || EVERY[0])[1].toLowerCase();
const WINDOW = 6;
// le voci dell'elenco, sempre in quest'ordine: [chiave, nome, categoria per icona e colore, parole che la riconoscono]
export const GROUPS = [
  ["affitto", "Affitto", "Casa"], ["luce", "Elettricità", "Utenze", /elettric|corrente|\bluce\b|norlys|ørsted|andel energi/i], ["wifi", "Wifi", "Utenze", /wi-?fi|internet|fibra|hiper|fastspeed/i],
  ["telefono", "Abbonamenti telefono", "Abbonamento", /telef|telia|iliad|telenor|telmore|lebara|vodafone|\btim\b|wind|mobil(?!epay)/i], ["streaming", "Abbonamenti streaming", "Svago", /netflix|prime video|disney|hbo|spotify|youtube|discovery|viaplay|dazn/i],
  ["palestra", "Abbonamento palestra", "Salute", /palestra|gym|fitness/i], ["trasporti", "Trasporti", "Trasporti"], ["spesa", "Spesa supermercato", "Spesa"], ["vari", "Abbonamenti vari", "Abbonamento"],
];
const guess = (t) => (GROUPS.find((g) => g[3] && g[3].test(t)) || ["vari"])[0];
// spese che di solito arrivano a rate trimestrali: sindacato e cassa disoccupazione
const QUARTERLY = /krifa|a-kasse|fagforening/i;
// categorie intere che sono fisse per natura, e quelle in cui un importo ripetuto è quasi sempre una spesa fissa
const WHOLE = [["Casa", "Affitto, riscaldamento e acqua", "affitto"], ["Spesa", "Spesa supermercato", "spesa"], ["Trasporti", "Trasporti", "trasporti"]];
const SURE = ["Abbonamento", "Utenze"];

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
    // "ultimo importo": per chi ha cambiato prezzo (un affitto salito) la media dei mesi vecchi sarebbe sbagliata.
    // Vale il pagamento più grande dell'ultimo mese; se il mese in corso è appena iniziato e parziale, quello prima
    const big = (k) => Math.max(...txs.filter((t) => monthOf(t.date) === k).map(mine)), prev = keys[keys.length - 2];
    const latest = !last ? 0 : prev && last === cur && big(last) < big(prev) * 0.5 ? big(prev) : big(last);
    const once = item.latest ? latest : use.length ? use.reduce((a, k) => a + by[k], 0) / use.length : 0, manual = Number(item.amount) > 0;
    const stopped = !manual && (!last || last < shiftMonth(cur, -(every + 1)));
    months.forEach((k) => { perMonth[k] += by[k] || 0; });
    const cat = item.category || (txs[0] && txs[0].category) || "";
    return { item, cat, every, manual, last, stopped, once: manual ? Number(item.amount) : once, monthly: (manual ? Number(item.amount) : once) / every, ids: txs.map((t) => t.id), shared: txs.filter((t) => shared.has(t.account)).length > txs.length / 2 };
  });
  // elettricità e wifi pagati dentro l'affitto: l'importo è quello di tutta la casa, conta la tua quota e si toglie dall'affitto.
  // Così il totale non cambia: si vede solo da cosa è fatto.
  const rent = rows.find((r) => r.item.group === "affitto" && !r.item.inside && !r.stopped);
  rows.filter((r) => r.item.inside).forEach((r) => {
    const want = ((Number(r.item.amount) || 0) * share) / r.every;
    r.inside = true; r.stopped = false; r.cat = "Utenze"; r.monthly = rent ? Math.min(want, rent.monthly) : want; r.once = r.monthly * r.every;
    if (rent) { rent.monthly -= r.monthly; rent.cut = true; }
  });
  rows.sort((a, b) => b.monthly - a.monthly);
  const active = rows.filter((r) => !r.stopped);
  const groups = GROUPS.map(([key, name, cat]) => { const l = active.filter((r) => (r.item.group || "vari") === key); return { key, name, cat, rows: l, monthly: l.reduce((a, r) => a + r.monthly, 0) }; });
  return { groups, rows: active, stopped: rows.filter((r) => r.stopped), total: active.reduce((a, r) => a + r.monthly, 0), months, perMonth, idsOf: (k) => { const s = new Set([...map.values()].flat().filter((t) => monthOf(t.date) === k).map((t) => t.id)); return [...s]; } };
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

// spese ricorrenti che rientrano nelle voci e non sono ancora in elenco
export function proposals(state, today = todayISO()) {
  const cur = monthOf(today), from = shiftMonth(cur, -WINDOW), taken = new Set([...assign(state).values()].flat().map((t) => t.id)), hidden = new Set(state.fixedHidden || []);
  const outs = state.transactions.filter((t) => t.type === "out" && monthOf(t.date) >= from && monthOf(t.date) <= cur), out = [];
  const has = (c) => (state.fixed || []).some((i) => i.category === c);
  WHOLE.forEach(([category, name, group]) => { if (!has(category) && new Set(outs.filter((t) => t.category === category).map((t) => monthOf(t.date))).size > 1) out.push({ name, category, group, every: 1, latest: group === "affitto" }); });
  if ((has("Casa") || out.some((p) => p.category === "Casa"))) [["luce", "Elettricità"], ["wifi", "Wifi"]].forEach(([group, name]) => { if (!(state.fixed || []).some((i) => i.group === group) && !hidden.has(group)) out.push({ name, group, words: [], every: 1, inside: true }); });
  const groups = [];
  [...outs].filter((t) => !taken.has(t.id) && SURE.includes(t.category)).sort((a, b) => (a.date < b.date ? 1 : -1)).forEach((t) => {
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
    if (!hidden.has(main)) out.push({ name: title(main), words, group: guess([...g.keys].join(" ")), every: quarterly ? 3 : 1, amountSeen: med });
  });
  return out;
}
export const toItem = ({ name, words, category, every, amount, group, inside, latest }) => ({ id: uid(), name, group: group || guess(`${name} ${(words || []).join(" ")}`), ...(inside ? { inside: true } : {}), ...(latest ? { latest: true } : {}), ...(category ? { category } : { words: words || [] }), every: every || 1, ...(Number(amount) > 0 ? { amount: Number(amount) } : {}) });

// primo avvio della funzione: l'elenco parte già compilato con le spese riconosciute nei movimenti
export function seedFixed(state) {
  if (Array.isArray(state.fixed)) return state;
  const base = { ...state, fixed: [] }, home = state.settings.home.includes("fisse") ? state.settings.home : state.settings.home.flatMap((k) => (k === "mese" ? [k, "fisse"] : [k]));
  return {
    ...base, fixed: proposals(base).map(toItem),
    settings: { ...state.settings, home: home.includes("fisse") ? home : [...home, "fisse"] },
    deposits: state.deposits.map((d) => (d.ef === undefined ? { ...d, ef: /emergenza/i.test(d.name) } : d)),
    accounts: state.accounts.map((a) => ({ ...a, subaccounts: (a.subaccounts || []).map((x) => (x.ef === undefined ? { ...x, ef: /emergenza/i.test(x.name) } : x)) })),
  };
}

// file di sole spese fisse: cambia elenco, quota e mesi del fondo, mai movimenti e saldi
export const isFixedFile = (raw) => !!raw && raw.tipo === "libretto-spese-fisse" && Array.isArray(raw.voci);
export function applyFixedFile(state, raw) {
  const n = (v, lo, hi, old) => (Number(v) >= lo && Number(v) <= hi ? Number(v) : old), s = state.settings;
  const fixed = raw.voci.slice(0, 60).filter((v) => v && v.name).map((v) => toItem({ ...v, name: String(v.name).slice(0, 40), words: (v.words || []).map((w) => String(w).toLowerCase()), group: GROUPS.some((g) => g[0] === v.group) ? v.group : undefined, every: EVERY.some((e) => e[0] === v.every) ? v.every : 1 }));
  return { ...state, fixed, settings: { ...s, homeShare: n(raw.quota, 0, 100, s.homeShare), efMonths: n(raw.mesi, 1, 24, s.efMonths) } };
}
