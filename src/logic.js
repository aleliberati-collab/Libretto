// Libretto: regole e calcoli, senza interfaccia. Funzioni pure: stesso ingresso, stesso risultato.
import { seedFixed } from "./fisse.js";

const DEFAULT_CATEGORIES_OUT = ["Casa", "Cibo", "Trasporti", "Viaggi", "Svago", "Salute", "Altro", "Utenze", "Spesa", "Shopping", "Abbonamento"];
const DEFAULT_CATEGORIES_IN = ["Stipendio", "RSU/Bonus", "Rimborso", "Altro", "Interessi"];
const CAT_COLORS = {
  Casa: "#008A7E", Spesa: "#6B9A1E", Cibo: "#EB6A14", Trasporti: "#6A4FCF", Viaggi: "#3B82D6", Svago: "#C93A6B",
  Salute: "#D8453E", Utenze: "#C99700", Shopping: "#A44BB0", Abbonamento: "#4A6B8A", Altro: "#8A7A66",
  Stipendio: "#008A7E", "RSU/Bonus": "#008A7E", Rimborso: "#6B9A1E", Interessi: "#3B82D6",
  Trasferimento: "#74807F", "Quota casa": "#2F9C93",
};
// tavolozza per categorie personalizzate, assegnata in modo stabile via hash del nome
const CUSTOM_PALETTE = ["#008A7E", "#EB6A14", "#6A4FCF", "#C99700", "#C93A6B", "#3B82D6", "#6B9A1E", "#A44BB0", "#4A6B8A", "#8A7A66"];
function catColor(cat) {
  if (CAT_COLORS[cat]) return CAT_COLORS[cat];
  let hash = 0;
  for (let i = 0; i < cat.length; i++) hash = (hash * 31 + cat.charCodeAt(i)) >>> 0;
  return CUSTOM_PALETTE[hash % CUSTOM_PALETTE.length];
}
const INVEST_BUCKETS = [
  { key: "saxo", label: "Saxo" },
  { key: "revolut_pac", label: "Revolut PAC (solo ETF)" },
  { key: "satellite", label: "Satellite azioni" },
  { key: "company_stock", label: "Azioni aziendali (ESPP/RSU)" },
  { key: "crypto", label: "Crypto satellite" },
];
// solo questi bucket contano per l'obiettivo: satelliti, azioni aziendali e crypto restano sempre esclusi
const GOAL_BUCKETS = ["saxo", "revolut_pac"];
// destinazioni esterne dei trasferimenti: il valore del bucket collegato cresce subito dell'importo versato
const EXTERNAL_TARGETS = { "Saxo (broker)": "saxo", "Revolut (broker)": "revolut_pac" };
// conti di casa (cointestato): le loro spese sono della coppia e non entrano nelle tue statistiche;
// conta come tua spesa solo la quota che versi (trasferimento verso il conto di casa → "Quota casa")
const SHARED_RE = /cointestat|fælles|faelles|joint/i;
// glide-path a soglie di capitale: azionario / difensivo (bond + oro).
// Valori di esempio: quelli reali stanno nelle Impostazioni (e nel backup), mai nel codice.
// Ogni fase: { to: soglia superiore in DKK (null = ultima fase), eq: % azionario }
const DEFAULT_PHASES = [
  { to: 200000, eq: 70 },
  { to: 350000, eq: 55 },
  { to: null, eq: 40 },
];
const DEFAULT_SETTINGS = {
  goalName: "Obiettivo",
  goal: 500000,
  phases: DEFAULT_PHASES,
  salaryKeyword: "",
  pacPct: 20,
  extraPct: 10,
  trading: 0,
  buffer: 20000,
  saxoPct: 50,
  eurDkk: 7.46,
  mainAccount: "Conto principale",
  investAccount: "Conto principale · Investimenti",
  extraAccount: "Conto principale · Extra",
  tradingAccount: "Conto principale · Trading",
  // ripartizione azioni/obbligazioni: "fasi" (soglie di capitale) o "eta" (+1 punto di obbligazioni ogni aprile)
  glide: "fasi",
  bondPct: 40,
  bondFrom: "",
  // Home: sezioni mostrate, in ordine
  home: ["mese", "patrimonio", "dafare", "schede", "coach"],
  // spese fisse: la tua parte delle spese del conto di casa; fondo d'emergenza: mesi da coprire e se conta la soglia del conto
  homeShare: 50,
  efMonths: 4,
  efBuffer: true,
  coachNote: "",
  coachAuto: false,
};
// trasforma le fasi salvate nelle impostazioni in intervalli { n, from, to, eq }
function phasesOf(settings) {
  const raw = Array.isArray(settings && settings.phases) && settings.phases.length ? settings.phases : DEFAULT_PHASES;
  let from = 0;
  return raw.map((p, i) => {
    const last = i === raw.length - 1;
    const to = last || p.to == null ? Infinity : Number(p.to) || 0;
    const out = { n: i + 1, from, to, eq: Number(p.eq) || 0 };
    from = to;
    return out;
  });
}
const DEFAULT_RULES = [
  ["rema", "Spesa"], ["bilka", "Spesa"], ["lidl", "Spesa"], ["netto", "Spesa"], ["føtex", "Spesa"], ["fotex", "Spesa"],
  ["meny", "Spesa"], ["coop", "Spesa"], ["365discount", "Spesa"], ["torvehallerne", "Spesa"],
  ["dsb", "Trasporti"], ["rejsekort", "Trasporti"], ["taxi", "Trasporti"], ["uber", "Trasporti"],
  ["netflix", "Abbonamento"], ["amazon", "Abbonamento"], ["prime", "Abbonamento"], ["discovery", "Abbonamento"], ["spotify", "Abbonamento"],
  ["iliad", "Utenze"], ["lunar plus", "Utenze"],
  ["decathlon", "Shopping"],
  ["telia", "Abbonamento"], ["gym", "Abbonamento"], ["affitto", "Casa"], ["husleje", "Casa"],
].map(([match, category]) => ({ match, category }));

// raggruppa i movimenti per giorno mantenendo l'ordine della lista
function groupByDay(list) {
  const out = [];
  list.forEach((t) => {
    const last = out[out.length - 1];
    if (last && last[0] === t.date) last[1].push(t);
    else out.push([t.date, [t]]);
  });
  return out;
}
function dayLabel(iso) {
  const today = todayISO();
  const n = new Date(); const y = localISO(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1));
  if (iso === today) return "Oggi";
  if (iso === y) return "Ieri";
  const d = new Date(iso + "T12:00:00");
  if (isNaN(d)) return iso;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}
const fmtSigned = (n) => (Math.round(n) === 0 ? "0" : (n > 0 ? "+" : "−") + new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(Math.abs(Math.round(n))));
const fmt = (n) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(Math.round(n || 0));
// data locale (mai toISOString: dopo mezzanotte in Danimarca darebbe il giorno prima)
const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayISO = () => localISO(new Date());
const uid = () => Math.random().toString(36).slice(2, 10);
const r2c = (n) => Math.round(n * 100) / 100;

// porta qualsiasi stato (salvato o importato da backup) alla versione corrente senza perdere dati
function migrate(parsed) {
  if (!parsed.categoriesOut) parsed.categoriesOut = DEFAULT_CATEGORIES_OUT;
  if (!parsed.categoriesIn) parsed.categoriesIn = DEFAULT_CATEGORIES_IN;
  if (parsed.lastBackupDate === undefined) parsed.lastBackupDate = null;
  parsed.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
  // chi non ha mai toccato la Home passa al nuovo ordine, con i grafici in testa
  if (parsed.settings.home.join() === "dafare,mese,schede,coach,patrimonio") parsed.settings.home = DEFAULT_SETTINGS.home;
  if (!parsed.rules) parsed.rules = DEFAULT_RULES;
  // regole imparate per la destinazione dei trasferimenti nell'import CSV: { match, to }
  if (!parsed.transferRules) parsed.transferRules = [];
  if (!parsed.rulesV2) {
    const have = new Set(parsed.rules.map((r) => r.match.toLowerCase()));
    parsed.rules = [...parsed.rules, ...DEFAULT_RULES.filter((r) => !have.has(r.match))];
    parsed.rulesV2 = true;
  }
  parsed.transactions = parsed.transactions || [];
  parsed.investments = parsed.investments || [];
  // il vecchio nome interno del bucket azioni aziendali diventa neutro
  parsed.investments = parsed.investments.map((i) => (i.bucket === "tesla" + "_espp" ? { ...i, bucket: "company_stock" } : i));
  parsed.accounts = parsed.accounts || [];
  parsed.deposits = parsed.deposits || [];
  if (!parsed.investments.some((i) => i.bucket === "company_stock")) {
    parsed.investments.push({ id: uid(), bucket: "company_stock", label: "Azioni aziendali", value: 0, date: todayISO() });
  }
  if (!parsed.investments.some((i) => i.bucket === "satellite")) {
    parsed.investments.push({ id: uid(), bucket: "satellite", label: "Satellite azioni", value: 0, date: todayISO() });
  }
  // "conta per l'obiettivo" è una scelta per ogni posizione; in partenza vale la vecchia regola fissa (Saxo + Revolut)
  parsed.investments = parsed.investments.map((i) => (i.goal === undefined ? { ...i, goal: GOAL_BUCKETS.includes(i.bucket) } : i));
  if (!Array.isArray(parsed.cards)) parsed.cards = [];
  // flag "conta per l'obiettivo": i depositi partono esclusi, si attiva con 🏠
  parsed.deposits = parsed.deposits.map((d) => (d.goal === undefined ? { ...d, goal: false } : d));
  parsed.accounts = parsed.accounts.map((a) => ({
    ...a,
    goal: a.goal === undefined ? false : a.goal,
    shared: a.shared === undefined ? SHARED_RE.test(a.name) : a.shared,
    subaccounts: (a.subaccounts || []).map((s) => {
      let x = s.goal === undefined ? { ...s, goal: s.name === "Investimenti" } : s;
      if (x.shared === undefined) x = { ...x, shared: SHARED_RE.test(x.name) };
      return x;
    }),
  }));
  // sottoconto Trading sotto Lunar per l'accantonamento mensile del capitale di trading
  if (!parsed.tradingSubCreated) {
    parsed.accounts = parsed.accounts.map((a) =>
      a.name === "Lunar" && !(a.subaccounts || []).some((s) => s.name === "Trading")
        ? { ...a, subaccounts: [...(a.subaccounts || []), { id: uid(), name: "Trading", balance: 0, goal: false }] }
        : a
    );
    parsed.tradingSubCreated = true;
  }
  // migrazione una tantum: applica retroattivamente ai saldi i movimenti inseriti prima dell'aggiornamento automatico
  if (!parsed.balancesReconciled && parsed.transactions.length > 0) {
    let st = { accounts: parsed.accounts, investments: parsed.investments };
    parsed.transactions.forEach((t) => { st = applyTx(st, t, 1); });
    parsed.accounts = st.accounts;
    parsed.investments = st.investments;
  }
  parsed.balancesReconciled = true;
  // pulizia una tantum dei picchi errati nello storico
  if (!parsed.historyCleaned && parsed.netWorthHistory) {
    const h = parsed.netWorthHistory;
    parsed.netWorthHistory = h.filter((p, i) => {
      if (i === 0 || i === h.length - 1) return true;
      const prev = h[i - 1].value, next = h[i + 1].value;
      const spike = p.value > prev * 1.2 && p.value > next * 1.2;
      const dip = p.value < prev * 0.8 && p.value < next * 0.8;
      return !(spike || dip);
    });
    parsed.historyCleaned = true;
  }
  // senza movimenti non c'è niente da riconoscere: si riprova quando arrivano
  return parsed.transactions.length ? seedFixed(parsed) : parsed;
}

const seedState = () => migrate({
  accounts: [
    { id: uid(), name: "Revolut", balance: 0, subaccounts: [] },
    { id: uid(), name: "Lunar", balance: 0, subaccounts: [] },
  ],
  deposits: [],
  transactions: [],
  investments: [
    { id: uid(), bucket: "saxo", label: "Saxo (ETF)", value: 0, date: todayISO() },
    { id: uid(), bucket: "revolut_pac", label: "Revolut PAC (ETF)", value: 0, date: todayISO() },
    { id: uid(), bucket: "crypto", label: "Crypto satellite", value: 0, date: todayISO() },
  ],
  netWorthHistory: [],
});

function accountNames(accounts) {
  const names = [];
  accounts.forEach((a) => {
    names.push(a.name);
    (a.subaccounts || []).forEach((s) => names.push(`${a.name} · ${s.name}`));
  });
  return names;
}
function totalAccountBalance(accounts) {
  return accounts.reduce((sum, a) => {
    const subTotal = (a.subaccounts || []).reduce((s, sub) => s + (sub.balance || 0), 0);
    return sum + (a.balance || 0) + subTotal;
  }, 0);
}
function totalDeposits(deposits) {
  return deposits.reduce((s, d) => s + (d.balance || 0), 0);
}
function getBalance(accounts, accountName) {
  const sepIdx = accountName.indexOf(" · ");
  if (sepIdx === -1) {
    const a = accounts.find((x) => x.name === accountName);
    return a ? a.balance || 0 : 0;
  }
  const a = accounts.find((x) => x.name === accountName.slice(0, sepIdx));
  const s = a && (a.subaccounts || []).find((x) => x.name === accountName.slice(sepIdx + 3));
  return s ? s.balance || 0 : 0;
}
// applica una variazione (positiva o negativa) al saldo del conto/sottoconto identificato per nome
// il nome può essere "Revolut" (conto principale) o "Revolut · Risparmio viaggi" (sottoconto)
function applyBalanceDelta(accounts, accountName, delta) {
  const sepIdx = accountName.indexOf(" · ");
  if (sepIdx === -1) {
    return accounts.map((a) => (a.name === accountName ? { ...a, balance: r2c((a.balance || 0) + delta) } : a));
  }
  const parentName = accountName.slice(0, sepIdx);
  const subName = accountName.slice(sepIdx + 3);
  return accounts.map((a) => {
    if (a.name !== parentName) return a;
    return {
      ...a,
      subaccounts: (a.subaccounts || []).map((sub) =>
        sub.name === subName ? { ...sub, balance: r2c((sub.balance || 0) + delta) } : sub
      ),
    };
  });
}
// effetto di un movimento su conti e investimenti; sign = 1 applica, sign = -1 annulla
function applyTx(st, tx, sign) {
  const amt = tx.amount * sign;
  if (tx.type === "transfer") {
    let accounts = applyBalanceDelta(st.accounts, tx.account, -amt);
    let investments = st.investments;
    const bucket = EXTERNAL_TARGETS[tx.toAccount];
    if (bucket) {
      let done = false;
      investments = investments.map((i) => {
        if (!done && i.bucket === bucket) { done = true; return { ...i, value: r2c((i.value || 0) + amt) }; }
        return i;
      });
    } else if (tx.toAccount) {
      accounts = applyBalanceDelta(accounts, tx.toAccount, amt);
    }
    return { accounts, investments };
  }
  const delta = tx.type === "in" ? amt : -amt;
  return { accounts: applyBalanceDelta(st.accounts, tx.account, delta), investments: st.investments };
}
function sharedAccountNames(accounts) {
  const names = new Set();
  accounts.forEach((a) => {
    if (a.shared) names.add(a.name);
    (a.subaccounts || []).forEach((s) => { if (s.shared) names.add(`${a.name} · ${s.name}`); });
  });
  return names;
}
// converte i movimenti in flussi personali: uscite/entrate sui tuoi conti + quota versata al conto di casa
function personalFlows(transactions, shared) {
  const out = [];
  transactions.forEach((t) => {
    if (t.type === "in" && !shared.has(t.account)) out.push({ id: t.id, date: t.date, kind: "in", category: t.category, amount: t.amount, note: t.note });
    else if (t.type === "out" && !shared.has(t.account)) out.push({ id: t.id, date: t.date, kind: "out", category: t.category, amount: t.amount, note: t.note });
    else if (t.type === "transfer" && !shared.has(t.account) && shared.has(t.toAccount)) out.push({ id: t.id, date: t.date, kind: "out", category: "Quota casa", amount: t.amount, note: "Quota casa" });
  });
  return out;
}
function houseFlows(transactions, shared) {
  return transactions.filter((t) => t.type === "out" && shared.has(t.account)).map((t) => ({ date: t.date, kind: "out", category: t.category, amount: t.amount }));
}

function goalAccountNames(accounts) {
  const names = [];
  accounts.forEach((a) => {
    if (a.goal) names.push(a.name);
    (a.subaccounts || []).forEach((s) => { if (s.goal) names.push(`${a.name} · ${s.name}`); });
  });
  return names;
}
function goalCapitalOf(state) {
  const inv = state.investments.filter((i) => (i.goal === undefined ? GOAL_BUCKETS.includes(i.bucket) : i.goal)).reduce((a, i) => a + (i.value || 0), 0);
  const dep = state.deposits.filter((d) => d.goal).reduce((a, d) => a + (d.balance || 0), 0);
  let cash = 0;
  state.accounts.forEach((a) => {
    if (a.goal) cash += a.balance || 0;
    (a.subaccounts || []).forEach((s) => { if (s.goal) cash += s.balance || 0; });
  });
  return { inv, dep, cash, total: inv + dep + cash };
}
function totalNetWorth(state) {
  const cash = totalAccountBalance(state.accounts);
  const dep = totalDeposits(state.deposits);
  const invest = (state.investments || []).reduce((a, i) => a + (i.value || 0), 0);
  return cash + dep + invest;
}
function phaseOf(capital, phases) {
  return phases.find((p) => capital >= p.from && capital < p.to) || phases[phases.length - 1];
}

// ---------- CSV (estratti conto Revolut / Lunar) ----------
function detectDelimiter(line) {
  const counts = { ";": 0, ",": 0, "\t": 0 };
  let inQ = false;
  for (const ch of line) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && counts[ch] !== undefined) counts[ch]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}
function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || "";
  const delim = detectDelimiter(firstLine);
  const rows = [];
  let row = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}
function parseNum(s) {
  if (s === undefined || s === null) return NaN;
  let t = String(s).replace(/[\s ]/g, "").replace(/[−–]/g, "-").replace(/[^0-9,.\-]/g, "");
  if (!t) return NaN;
  const lastC = t.lastIndexOf(","), lastD = t.lastIndexOf(".");
  if (lastC > -1 && lastD > -1) {
    if (lastC > lastD) t = t.replace(/\./g, "").replace(",", ".");
    else t = t.replace(/,/g, "");
  } else if (lastC > -1) {
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (lastD > -1 && /^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, "");
  }
  return parseFloat(t);
}
function parseDate(s) {
  if (!s) return null;
  const t = String(s).trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
const COLUMN_HINTS = {
  date: ["completed date", "data di completamento", "bogføringsdato", "dato", "date", "data", "started date", "data di inizio", "rentedato"],
  desc: ["titel", "title", "description", "descrizione", "tekst", "text", "beskrivelse", "modtager", "merchant"],
  note: ["note", "notat"],
  extId: ["transaktions-id", "transaction id", "transaktionsid"],
  amount: ["amount", "importo", "beløb", "belob"],
  fee: ["fee", "costo", "commissione", "gebyr"],
  currency: ["currency", "valuta"],
  state: ["state", "stato", "status"],
  kind: ["type", "tipo"],
};
function guessColumns(header) {
  const h = header.map((x) => x.trim().toLowerCase());
  const pick = (hints) => {
    for (const hint of hints) {
      const idx = h.findIndex((x) => x === hint);
      if (idx > -1) return idx;
    }
    for (const hint of hints) {
      const idx = h.findIndex((x) => x.includes(hint));
      if (idx > -1) return idx;
    }
    return -1;
  };
  const out = {};
  Object.entries(COLUMN_HINTS).forEach(([k, hints]) => { out[k] = pick(hints); });
  return out;
}
function suggestCategory(desc, type, rules, categoriesOut, categoriesIn, salaryKeyword) {
  const d = (desc || "").toLowerCase();
  if (type === "in") {
    const kw = (salaryKeyword || "").trim().toLowerCase();
    if (/løn|salary|stipendio/.test(d) || (kw && d.includes(kw))) return "Stipendio";
    if (/mobilepay/.test(d) && categoriesIn.includes("Rimborso")) return "Rimborso";
    if (/rente|interest|interessi/.test(d)) return categoriesIn.includes("Interessi") ? "Interessi" : "Altro";
    return categoriesIn.includes("Altro") ? "Altro" : categoriesIn[0];
  }
  const r = rules.find((x) => d.includes(x.match.toLowerCase()));
  if (r && categoriesOut.includes(r.category)) return r.category;
  return categoriesOut.includes("Altro") ? "Altro" : categoriesOut[0];
}
const RULE_STOP = new Set(["casa", "comune", "della", "delle", "dello", "degli", "food", "shop", "store", "www", "sas", "srl", "spa", "asd", "aps", "the", "and", "via", "piazza", "societa", "società", "mobilepay", "betaling", "card", "payment", "pagamento", "revolut", "lunar", "italia", "italy", "danmark"]);
const MONTHS_RE = /gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|june|july|august|september|october|november|december|januar|februar|marts|maj|juni|juli|oktober/g;
function ruleKeyFor(desc) {
  const words = (desc || "").toLowerCase().replace(MONTHS_RE, " ").replace(/[^a-zà-ÿæøå0-9 ]/gi, " ").split(/\s+/).filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !RULE_STOP.has(w));
  return words[0] || null;
}
// nome breve di un conto: "Lunar · Da Investire" → "da investire"
const shortName = (o) => o.split(" · ").pop().trim().toLowerCase();
function looksLikeTransfer(kindRaw, desc, ownNames = []) {
  if (/\bløn|\brenter?\b|interest|interessi/i.test(desc)) return false;
  if (/TRANSFER|TOPUP|TOP-UP|EXCHANGE|TRASFERIMENTO|RICARICA|CAMBIO|OVERFØRSEL|OVERFORSEL/.test(kindRaw)) return true;
  const d = (desc || "").toLowerCase();
  // la descrizione nomina uno dei tuoi conti o sottoconti → è un giroconto
  if (ownNames.some((n) => n.length >= 4 && d.includes(n))) return true;
  return /overførsel|overforsel|transfer to|transfer from|top-up|\brevolut\b|investi|savings|extra cash|trading|sweep|conto corrente|stipendio|\d+\s*%/i.test(desc);
}
// destinazione proposta per un trasferimento: nome del conto nella descrizione → regole imparate → parole chiave
function guessOther(desc, account, options, transferRules = []) {
  const d = (desc || "").toLowerCase();
  const valid = (o) => o && o !== account && options.includes(o);
  const byName = options
    .filter((o) => o !== account && shortName(o).length >= 4)
    .sort((a, b) => shortName(b).length - shortName(a).length)
    .find((o) => d.includes(shortName(o)));
  if (byName) return byName;
  const learned = transferRules.find((r) => d.includes(r.match.toLowerCase()) && valid(r.to));
  if (learned) return learned.to;
  const pick = (re) => options.find((o) => o !== account && re.test(o));
  return (/revolut/.test(d) && (options.includes("Revolut") && account !== "Revolut" ? "Revolut" : pick(/revolut/i)))
    || (/investi|savings|sweep|stipendio|\bpac\b/.test(d) && pick(/investi/i))
    || (/extra/.test(d) && pick(/extra/i))
    || (/trading/.test(d) && pick(/trading/i))
    || (/saxo/.test(d) && pick(/saxo/i))
    || (/lunar|conto corrente/.test(d) && pick(/^lunar$/i))
    || options.find((o) => o !== account);
}

// conto o sottoconto esistente?
const accountExists = (state, name) => accountNames(state.accounts).includes(name);
const shortAcc = (name) => (name || "").split(" · ").pop();
const monthOf = (iso) => (iso || "").slice(0, 7);
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const monthName = (mk, withYear = true) => { const [y, m] = mk.split("-"); return MONTHS[+m - 1] + (withYear ? " " + y : ""); };
const shiftMonth = (mk, n) => { const [y, m] = mk.split("-").map(Number); return localISO(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
const dateLabel = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? " " + y : ""}`; };

// ripartizione azioni/difensivo in vigore oggi, secondo la regola scelta nelle impostazioni
function targetMix(state, today = todayISO()) {
  const s = state.settings;
  if (s.glide === "eta") {
    const from = s.bondFrom || monthOf(today);
    const aprils = (mk) => { const [y, m] = mk.split("-").map(Number); return y * 1 + (m >= 4 ? 1 : 0); };
    const bond = Math.min(100, Math.max(0, Number(s.bondPct) + aprils(monthOf(today)) - aprils(from)));
    const [y, m] = today.split("-").map(Number);
    return { mode: "eta", eq: 100 - bond, next: { eq: 100 - bond - 1, when: `aprile ${m >= 4 ? y + 1 : y}` } };
  }
  const phases = phasesOf(s), cap = goalCapitalOf(state).total, p = phaseOf(cap, phases), nx = phases.find((x) => x.n === p.n + 1);
  return { mode: "fasi", eq: p.eq, phase: p, phases, next: nx ? { eq: nx.eq, when: `a ${fmt(nx.from)} DKK`, missing: Math.max(0, nx.from - cap) } : null };
}

// il piano di questo mese è già stato registrato?
const planDone = (state, mk) => state.transactions.some((t) => t.type === "transfer" && monthOf(t.date) === mk && /^(PAC|Extra) .*\d{4}-\d{2}$/.test(t.note || "") && t.note.endsWith(mk));

export {
  DEFAULT_CATEGORIES_OUT, DEFAULT_CATEGORIES_IN, CAT_COLORS, CUSTOM_PALETTE, catColor, INVEST_BUCKETS, GOAL_BUCKETS, EXTERNAL_TARGETS, SHARED_RE, DEFAULT_PHASES, DEFAULT_SETTINGS, phasesOf, DEFAULT_RULES, groupByDay, dayLabel, fmtSigned, fmt, localISO, todayISO, uid, r2c, migrate, seedState, accountNames, totalAccountBalance, totalDeposits, getBalance, applyBalanceDelta, applyTx, sharedAccountNames, personalFlows, houseFlows, goalAccountNames, goalCapitalOf, totalNetWorth, phaseOf, detectDelimiter, parseCSV, parseNum, parseDate, COLUMN_HINTS, guessColumns, suggestCategory, RULE_STOP, MONTHS_RE, ruleKeyFor, shortName, looksLikeTransfer, guessOther, accountExists, shortAcc, monthOf, MONTHS, monthName, shiftMonth, daysBetween, dateLabel, targetMix, planDone,
};
