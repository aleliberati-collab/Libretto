// Movimenti: elenco per mese, analisi, aggiunta e modifica, import CSV, categorie e regole.
import * as L from "./logic.js";
import * as M from "./mutate.js";
import { Columns } from "./charts.jsx";
import { Fisse } from "./fisse.jsx";
import { Icon, CatIcon, Money, Sheet, Seg, Field, Switch, numText } from "./parts.jsx";
const { useState, useEffect, useMemo } = React;
const { fmt } = L;

export function TxRow({ t, onOpen }) {
  const cat = t.type === "transfer" ? "Trasferimento" : t.category;
  return (
    <button className="tx" onClick={() => onOpen(t.id)}>
      <CatIcon cat={cat} />
      <span className="tx-t"><b>{t.note || cat}</b><small>{t.type === "transfer" ? `${L.shortAcc(t.account)} → ${L.shortAcc(t.toAccount)}` : `${t.note ? cat + " · " : ""}${L.shortAcc(t.account)}`}</small></span>
      <span className={"tx-v " + t.type}>{t.type === "in" ? "+" : t.type === "out" ? "−" : ""}{fmt(t.amount)}</span>
    </button>
  );
}

const NONE = { conto: "", categoria: "", tipo: "" };
export function Movimenti({ state, focus, openTx, openSheet, clearFocus, commit }) {
  const [view, setView] = useState((focus && focus.view) || "elenco");
  const last = state.transactions.reduce((m, t) => (t.date > m ? t.date : m), "");
  const now = L.monthOf(L.todayISO());
  const [mk, setMk] = useState((focus && focus.month) || (last && L.monthOf(last) < now ? L.monthOf(last) : now));
  const [q, setQ] = useState(""), [f, setF] = useState(NONE), [pick, setPick] = useState(false), [cap, setCap] = useState(80);
  const ids = focus && focus.ids ? new Set(focus.ids) : null;
  useEffect(() => { if (focus && focus.view) setView(focus.view); if (focus && focus.month) setMk(focus.month); if (focus && focus.ids) setView("elenco"); }, [focus]);
  useEffect(() => setCap(80), [q, f, mk, focus]);
  const txt = q.trim().toLowerCase(), wide = !!(txt || ids || f.conto || f.categoria || f.tipo);
  const months = [...new Set(state.transactions.map((t) => L.monthOf(t.date)))].sort();
  const first = months[0] || now, end = [now, months[months.length - 1] || now].sort()[1];
  const list = state.transactions.filter((t) =>
    (ids ? ids.has(t.id) : wide || L.monthOf(t.date) === mk) && (!txt || `${t.note} ${t.category} ${t.account} ${t.toAccount || ""} ${Math.round(t.amount)}`.toLowerCase().includes(txt)) &&
    (!f.conto || t.account === f.conto || t.toAccount === f.conto) && (!f.categoria || t.category === f.categoria) && (!f.tipo || t.type === f.tipo));
  const sum = (k) => list.filter((t) => t.type === k).reduce((a, t) => a + t.amount, 0);
  const chips = Object.entries(f).filter(([, v]) => v);
  return (
    <div className="page">
      <div className="row tools">
        <Seg label="Vista" value={view} onChange={setView} options={[["elenco", "Elenco"], ["analisi", "Analisi"], ["fisse", "Fisse"]]} />
        <button className="btn line" onClick={() => openSheet("import")} aria-label="Importa CSV"><Icon name="upload" size={18} /> CSV</button>
      </div>
      {view === "fisse" ? <Fisse state={state} commit={commit} onOpen={(ids, label) => openSheet("focus", { tab: "movimenti", ids, label })} /> : view === "analisi" ? <Analisi state={state} mk={mk} setMk={setMk} onOpen={(ids, label) => openSheet("focus", { tab: "movimenti", ids, label })} /> : (
        <>
          <div className="row search">
            <label className="searchbox"><Icon name="search" size={19} /><input id="cerca" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca in tutti i mesi" aria-label="Cerca nei movimenti" /></label>
            <button className={"ico box" + (chips.length ? " on" : "")} onClick={() => setPick(true)} aria-label="Filtri"><Icon name="filter" /></button>
          </div>
          {(ids || chips.length > 0) && (
            <div className="chips">
              {ids && <button className="chip on" onClick={clearFocus}>{focus.label} <Icon name="x" size={15} /></button>}
              {chips.map(([k, v]) => <button key={k} className="chip on" onClick={() => setF({ ...f, [k]: "" })}>{k === "tipo" ? { out: "Uscite", in: "Entrate", transfer: "Trasferimenti" }[v] : k === "conto" ? L.shortAcc(v) : v} <Icon name="x" size={15} /></button>)}
            </div>
          )}
          {wide ? <p className="found">{list.length === 1 ? "1 movimento" : `${list.length} movimenti`}{sum("out") > 0 && <> · uscite <b>{fmt(sum("out"))}</b></>}{sum("in") > 0 && <> · entrate <b>{fmt(sum("in"))}</b></>}</p>
            : <div className="monthnav">
                <button className="ico" disabled={mk <= first} onClick={() => setMk(L.shiftMonth(mk, -1))} aria-label="Mese prima"><Icon name="prev" /></button>
                <div><b>{L.monthName(mk)}</b><small>uscite {fmt(sum("out"))} · entrate {fmt(sum("in"))}</small></div>
                <button className="ico" disabled={mk >= end} onClick={() => setMk(L.shiftMonth(mk, 1))} aria-label="Mese dopo"><Icon name="next" /></button>
              </div>}
          {list.length === 0 && <div className="empty"><b>{wide ? "Nessun movimento trovato" : `Nessun movimento a ${L.monthName(mk, false)}`}</b><p>{wide ? "Prova con un'altra parola o togli un filtro." : "Aggiungine uno con il + oppure importa l'estratto conto."}</p></div>}
          {L.groupByDay(list.slice(0, cap)).map(([day, items]) => {
            const d = items.reduce((a, t) => a + (t.type === "in" ? t.amount : t.type === "out" ? -t.amount : 0), 0);
            return <section className="day" key={day}><h3><span>{L.dayLabel(day)}</span>{d !== 0 && <span>{L.fmtSigned(d)}</span>}</h3>{items.map((t) => <TxRow key={t.id} t={t} onOpen={openTx} />)}</section>;
          })}
          {list.length > cap && <button className="btn line wide" onClick={() => setCap(cap + 120)}>Mostra altri {Math.min(120, list.length - cap)}</button>}
          <button className="link" onClick={() => openSheet("categorie")}>Categorie e regole</button>
        </>
      )}
      {pick && (
        <Sheet title="Filtri" onClose={() => setPick(false)}>
          <Field label="Conto"><select id="f-conto" value={f.conto} onChange={(e) => setF({ ...f, conto: e.target.value })}><option value="">Tutti</option>{L.accountNames(state.accounts).map((a) => <option key={a}>{a}</option>)}</select></Field>
          <Field label="Categoria"><select id="f-cat" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}><option value="">Tutte</option>{[...new Set([...state.categoriesOut, ...state.categoriesIn])].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Tipo"><select id="f-tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="">Tutti</option><option value="out">Uscite</option><option value="in">Entrate</option><option value="transfer">Trasferimenti</option></select></Field>
          <div className="row end"><button className="btn line" onClick={() => setF(NONE)}>Azzera</button><button className="btn" onClick={() => setPick(false)}>Mostra {list.length}</button></div>
        </Sheet>
      )}
    </div>
  );
}

// ---------- analisi: le colonne dei mesi fanno anche da selettore ----------
export function catTotals(flows, mk) { const o = {}; flows.filter((f) => L.monthOf(f.date) === mk).forEach((f) => { o[f.category] = (o[f.category] || 0) + f.amount; }); return o; }
function Analisi({ state, mk, setMk, onOpen }) {
  const [what, setWhat] = useState("out");
  const shared = L.sharedAccountNames(state.accounts);
  const flows = what === "casa" ? state.transactions.filter((t) => t.type === "out" && shared.has(t.account)) : L.personalFlows(state.transactions, shared).filter((f) => f.kind === what);
  const now = L.monthOf(L.todayISO()), all = [...new Set(flows.map((f) => L.monthOf(f.date)))].sort();
  const end = [now, all[all.length - 1] || now].sort()[1], span = all.length ? all[0] : now;
  const cols = []; for (let k = end; k >= span && cols.length < 6; k = L.shiftMonth(k, -1)) cols.unshift(k);
  const tot = (k) => Object.values(catTotals(flows, k)).reduce((a, v) => a + v, 0);
  const cur = cols.includes(mk) ? mk : cols[cols.length - 1];
  const past = all.filter((k) => k < now && k !== cur).slice(-6);
  const now_ = catTotals(flows, cur), avg = {};
  past.forEach((k) => Object.entries(catTotals(flows, k)).forEach(([c, v]) => { avg[c] = (avg[c] || 0) + v / past.length; }));
  const rows = Object.entries(now_).sort((a, b) => b[1] - a[1]), top = Math.max(...rows.map((r) => r[1]), ...rows.map((r) => avg[r[0]] || 0), 1);
  const total = tot(cur), mean = Object.values(avg).reduce((a, v) => a + v, 0);
  return (
    <>
      <Seg label="Cosa guardare" value={what} onChange={setWhat} options={[["out", "Le tue uscite"], ["in", "Entrate"], ...(shared.size ? [["casa", "Conto di casa"]] : [])]} />
      <div className="cols-w"><Columns name="Totale per mese" tone={what === "in" ? "in" : "out"} data={cols.map((k) => ({ k, v: tot(k) }))} sel={cur} onSel={setMk} mean={past.length > 1 ? mean : 0} />{past.length > 1 && <p className="keys"><span><i className="k dash" />media degli altri mesi <b>{fmt(mean)}</b></span></p>}</div>
      <div className="head cat-h"><h2>{L.monthName(cur).replace(/^./, (c) => c.toUpperCase())}</h2>{past.length > 1 && cur !== now && total > 0 && <span className="note">{fmt(Math.abs(total - mean))} {total > mean ? "sopra" : "sotto"} la media</span>}</div>
      {rows.length === 0 && <div className="empty"><b>Niente da analizzare</b><p>Non ci sono movimenti di questo tipo a {L.monthName(cur, false)}.</p></div>}
      <div className="bars">
        {rows.map(([c, v]) => (
          <button key={c} onClick={() => onOpen(flows.filter((f) => f.category === c && L.monthOf(f.date) === cur).map((f) => f.id), `${c}, ${L.monthName(cur, false)}`)}>
            <CatIcon cat={c} /><span className="bar-t"><span><b>{c}</b><b>{fmt(v)}</b></span><span className="track"><i style={{ width: `${(v / top) * 100}%`, background: L.catColor(c) }} />{avg[c] > 0 && <u style={{ left: `${(avg[c] / top) * 100}%` }} />}</span></span>
          </button>
        ))}
      </div>
      {rows.length > 0 && past.length > 0 && <p className="note">La tacca segna la media degli altri mesi. Tocca una categoria per vedere i movimenti.</p>}
    </>
  );
}

// ---------- aggiungi o modifica: lo stesso foglio ----------
export function TxSheet({ state, tx, onSave, onDelete, onClose }) {
  const accounts = L.accountNames(state.accounts), ext = Object.keys(L.EXTERNAL_TARGETS);
  // categorie più usate per prime: il tocco giusto è quasi sempre in prima riga
  const rank = useMemo(() => { const n = {}; state.transactions.slice(0, 200).forEach((t) => { n[t.category] = (n[t.category] || 0) + 1; }); return (l) => [...l].sort((a, b) => (n[b] || 0) - (n[a] || 0)); }, []);
  const lastAcc = (state.transactions.find((t) => t.type === "out" && t.source !== "csv") || {}).account;
  const [d, setD] = useState(tx || { type: "out", date: L.todayISO(), account: accounts.includes(lastAcc) ? lastAcc : accounts[0], category: rank(state.categoriesOut)[0], note: "" });
  const [amt, setAmt] = useState(tx ? numText(tx.amount) : ""), [err, setErr] = useState(""), [more, setMore] = useState(!!tx);
  const up = (p) => { setD((x) => ({ ...x, ...p })); setErr(""); };
  const cats = d.type === "in" ? state.categoriesIn : state.categoriesOut;
  const targets = [...accounts, ...ext].filter((a) => a !== d.account);
  const setType = (type) => up(type === "transfer" ? { type, category: "Trasferimento", toAccount: d.toAccount || targets[0] } : { type, category: rank(type === "in" ? state.categoriesIn : state.categoriesOut)[0] });
  const save = (e) => {
    e.preventDefault();
    const n = L.parseNum(amt);
    if (!(n > 0)) return setErr("Scrivi un importo maggiore di zero.");
    if (!L.parseDate(d.date)) return setErr("Scegli una data.");
    if (d.type === "transfer" && (!d.toAccount || d.toAccount === d.account)) return setErr("Scegli un conto di arrivo diverso da quello di partenza.");
    const { toAccount, ...rest } = d;
    onSave({ ...rest, ...(d.type === "transfer" ? { toAccount } : {}), amount: L.r2c(n) });
  };
  const opts = (l) => l.map((a) => <option key={a} value={a}>{a}</option>);
  return (
    <Sheet title={tx ? "Modifica movimento" : "Nuovo movimento"} onClose={onClose}>
      <form onSubmit={save}>
        <Seg label="Tipo" value={d.type} onChange={setType} options={[["out", "Uscita"], ["in", "Entrata"], ["transfer", "Trasferimento"]]} />
        <label className="amount"><input id="tx-importo" autoFocus={!tx} inputMode="decimal" autoComplete="off" placeholder="0" value={amt} onChange={(e) => { setAmt(e.target.value); setErr(""); }} aria-label="Importo in DKK" /><span>DKK</span></label>
        {d.type !== "transfer" && <div className="chips wrap">{rank(cats).map((c) => <button type="button" key={c} className="chip cat" aria-pressed={d.category === c} style={{ "--c": L.catColor(c) }} onClick={() => up({ category: c })}>{c}</button>)}</div>}
        <Field label={d.type === "transfer" ? "Da" : "Conto"}><select id="tx-conto" value={d.account} onChange={(e) => up({ account: e.target.value })}>{opts(accounts.includes(d.account) ? accounts : [d.account, ...accounts])}</select></Field>
        {d.type === "transfer" && <Field label="A"><select id="tx-verso" value={d.toAccount} onChange={(e) => up({ toAccount: e.target.value })}>{opts(targets.includes(d.toAccount) ? targets : [d.toAccount, ...targets])}</select></Field>}
        {more ? <><Field label="Data"><input id="tx-data" type="date" value={d.date} onChange={(e) => up({ date: e.target.value })} /></Field><Field label="Nota"><input id="tx-nota" type="text" value={d.note || ""} placeholder="facoltativa" onChange={(e) => up({ note: e.target.value })} /></Field></> : <button type="button" className="link" onClick={() => setMore(true)}>Aggiungi data o nota</button>}
        {tx && tx.noBalance && <p className="note">Importato senza toccare i saldi: modificarlo non li cambia.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn wide" type="submit">{tx ? "Salva modifiche" : "Salva movimento"}</button>
        {tx && <button type="button" className="btn wide danger" onClick={onDelete}>Elimina movimento</button>}
      </form>
    </Sheet>
  );
}

export function Categorie({ state, commit, onClose }) {
  const [tab, setTab] = useState("out"), [name, setName] = useState(""), [word, setWord] = useState(""), [cat, setCat] = useState(state.categoriesOut[0]);
  const list = tab === "out" ? state.categoriesOut : state.categoriesIn;
  const X = ({ onClick, label, disabled }) => <button className="ico" onClick={onClick} disabled={disabled} aria-label={label}><Icon name="trash" size={19} /></button>;
  return (
    <Sheet title="Categorie e regole" onClose={onClose} tall>
      <Seg label="Elenco" value={tab} onChange={setTab} options={[["out", "Uscite"], ["in", "Entrate"], ["rules", "Regole CSV"]]} />
      {tab !== "rules" ? (
        <>
          <form className="row add" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (n) { commit("Categoria aggiunta", (s) => M.addCategory(s, tab, n)); setName(""); } }}><input id="nuova-cat" type="text" value={name} placeholder="Nuova categoria" aria-label="Nuova categoria" onChange={(e) => setName(e.target.value)} /><button className="btn">Aggiungi</button></form>
          {list.map((c) => <div className="line-row" key={c}><CatIcon cat={c} /><b>{c}</b><X label={`Elimina ${c}`} disabled={list.length <= 1} onClick={() => commit(`${c} eliminata`, (s) => M.deleteCategory(s, tab, c))} /></div>)}
          <p className="note">I movimenti già registrati tengono la loro categoria anche se la elimini qui.</p>
        </>
      ) : (
        <>
          <p className="note">Se la descrizione contiene la parola, l'import propone la categoria. Le regole nascono da sole quando correggi una riga.</p>
          <form className="rule-add" onSubmit={(e) => { e.preventDefault(); const w = word.trim().toLowerCase(); if (w) { commit("Regola aggiunta", (s) => M.addRules(s, [{ match: w, category: cat }])); setWord(""); } }}><input id="regola-parola" type="text" value={word} placeholder="Parola" aria-label="Parola" onChange={(e) => setWord(e.target.value)} /><select id="regola-cat" value={cat} aria-label="Categoria" onChange={(e) => setCat(e.target.value)}>{state.categoriesOut.map((c) => <option key={c}>{c}</option>)}</select><button className="btn">Aggiungi</button></form>
          {state.rules.map((r) => <div className="line-row" key={r.match}><b>{r.match}</b><span>{r.category}</span><X label={`Elimina la regola ${r.match}`} onClick={() => commit("Regola eliminata", (s) => ({ ...s, rules: s.rules.filter((x) => x.match !== r.match) }))} /></div>)}
          {(state.transferRules || []).map((r) => <div className="line-row" key={"t" + r.match}><b>{r.match}</b><span>verso {L.shortAcc(r.to)}</span><X label={`Elimina la regola ${r.match}`} onClick={() => commit("Regola eliminata", (s) => ({ ...s, transferRules: s.transferRules.filter((x) => x.match !== r.match) }))} /></div>)}
        </>
      )}
    </Sheet>
  );
}

// ---------- import CSV: file → controllo delle sole righe dubbie → fatto ----------
export function readRows({ rows, cols, account, state }) {
  const { categoriesOut, categoriesIn, rules, settings } = state, transferRules = state.transferRules || [];
  const options = [...L.accountNames(state.accounts), ...Object.keys(L.EXTERNAL_TARGETS)], own = options.map(L.shortName);
  // doppioni: ogni movimento esistente può "coprire" una sola riga del CSV
  const used = new Set();
  const findDup = (date, type, abs, extId) => {
    if (extId) { const same = state.transactions.find((t) => t.extId === extId); if (same) { used.add(same.id); return { level: "imported", tx: same }; } }
    const d0 = new Date(date); let near = null;
    for (const t of state.transactions) {
      if (used.has(t.id)) continue;
      const dec = (t.type === "out" || t.type === "transfer") && t.account === account, inc = (t.type === "in" && t.account === account) || (t.type === "transfer" && t.toAccount === account);
      if (type === "out" ? !dec : !inc) continue;
      const days = Math.abs(new Date(t.date) - d0) / 86400000, diff = Math.abs(t.amount - abs);
      if (days <= 1 && diff < 0.01) { used.add(t.id); return { level: "exact", tx: t }; }
      if (!near && days <= 3 && diff <= Math.max(1, abs * 0.015)) near = t;
    }
    if (near) { used.add(near.id); return { level: "near", tx: near }; }
    return null;
  };
  const out = [];
  rows.forEach((r, idx) => {
    const at = (k) => (cols[k] >= 0 ? String(r[cols[k]] || "").trim() : "");
    const date = L.parseDate(r[cols.date]), amount = L.parseNum(r[cols.amount]);
    if (!date || isNaN(amount) || amount === 0) return;
    if (/REVERTED|DECLINED|FAILED|ANNULL|RIFIUT|STORNO|PENDING|IN SOSPESO/.test(at("state").toUpperCase())) return;
    const fee = cols.fee >= 0 ? Math.abs(L.parseNum(r[cols.fee])) || 0 : 0, currency = cols.currency >= 0 ? at("currency").toUpperCase() : "DKK";
    let rate = 1, fx = "", odd = false;
    if (currency && currency !== "DKK") { if (currency === "EUR") { rate = settings.eurDkk; fx = ` (${Math.abs(amount).toFixed(2)} EUR)`; } else { fx = ` (${currency}: verificare il cambio)`; odd = true; } }
    const type = amount > 0 ? "in" : "out", abs = Math.round((Math.abs(amount) + (type === "out" ? fee : 0)) * rate * 100) / 100;
    const title = at("desc"), desc = at("note") ? `${title} – ${at("note")}` : title, extId = at("extId");
    const isTransfer = L.looksLikeTransfer(at("kind").toUpperCase(), title, own);
    // Lunar: l'estratto include anche il lato in arrivo dei giroconti tra i tuoi sottoconti (ID con "#"): già contato dalla riga in uscita
    const echo = type === "in" && extId.includes("#");
    const dup = findDup(date, type, abs, extId) || (echo ? { level: "internal" } : null);
    const category = L.suggestCategory(desc, type, rules, categoriesOut, categoriesIn, settings.salaryKeyword), tr = isTransfer || echo;
    const other = tr ? L.guessOther(title, account, options, transferRules) : options.find((o) => o !== account);
    const doubt = odd || (dup && dup.level === "near") || (!dup && (tr || category === "Altro"));
    out.push({ key: idx, date, type, amount: abs, desc, note: (desc + fx).slice(0, 60), extId, category, suggested: category, dup, doubt: !!doubt, kind: tr ? "transfer" : "normal", other, suggestedOther: other, action: dup ? "skip" : "import" });
  });
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function CsvImport({ state, commit, onClose }) {
  const accounts = L.accountNames(state.accounts), { categoriesOut, categoriesIn } = state, options = [...accounts, ...Object.keys(L.EXTERNAL_TARGETS)];
  const [step, setStep] = useState("file"), [file, setFile] = useState(null), [cols, setCols] = useState({}), [account, setAccount] = useState(accounts.includes(state.settings.mainAccount) ? state.settings.mainAccount : accounts[0]);
  const [items, setItems] = useState([]), [err, setErr] = useState(""), [all, setAll] = useState(false), [bal, setBal] = useState(state.settings.csvBalances !== false);
  const build = (f, c, a) => {
    if (c.date < 0 || c.amount < 0) { setErr("Indica almeno le colonne con data e importo."); return setStep("map"); }
    const out = readRows({ rows: f.rows, cols: c, account: a, state });
    if (!out.length) { setErr("Nessun movimento valido con queste colonne."); return setStep("map"); }
    setItems(out); setErr(""); setAll(!out.some((i) => i.doubt)); setStep("review");
  };
  const read = (e) => {
    const fl = e.target.files[0]; if (!fl) return;
    const r = new FileReader();
    r.onload = () => {
      const g = L.parseCSV(String(r.result));
      if (g.length < 2) return setErr("Il file non contiene righe leggibili.");
      const c = L.guessColumns(g[0]), hit = accounts.find((a) => !a.includes(" · ") && fl.name.toLowerCase().includes(a.toLowerCase())), f = { name: fl.name, header: g[0], rows: g.slice(1) };
      setFile(f); setCols(c); if (hit) setAccount(hit);
      hit ? build(f, c, hit) : setStep("map");
    };
    r.readAsText(fl); e.target.value = "";
  };
  const set = (key, p) => setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const go = items.filter((i) => i.action === "import"), skipped = items.length - go.length, doubts = items.filter((i) => i.doubt), shown = all ? items : doubts;
  const tot = (fn) => go.filter(fn).reduce((a, i) => a + i.amount, 0);
  const confirm = () => {
    const txs = go.map((i) => {
      const b = { date: i.date, amount: i.amount, note: i.note, source: "csv", ...(i.extId ? { extId: i.extId } : {}), ...(bal ? {} : { noBalance: true }) };
      return i.kind === "transfer" ? { ...b, type: "transfer", account: i.type === "out" ? account : i.other, toAccount: i.type === "out" ? i.other : account, category: "Trasferimento" } : { ...b, type: i.type, account, category: i.category };
    });
    // una correzione fatta qui diventa una regola per i prossimi import
    const learn = (fix, val) => { const o = {}; go.filter(fix).forEach((i) => { const k = L.ruleKeyFor(i.desc); if (k && !o[k]) o[k] = val(i); }); return Object.entries(o); };
    const rules = learn((i) => i.kind === "normal" && i.type === "out" && i.category !== i.suggested, (i) => i.category).map(([match, category]) => ({ match, category }));
    const tr = learn((i) => i.kind === "transfer" && i.other !== i.suggestedOther, (i) => i.other).map(([match, to]) => ({ match, to })), n = rules.length + tr.length;
    commit(`${txs.length} movimenti importati${n ? `, ${n} ${n === 1 ? "regola imparata" : "regole imparate"}` : ""}`, (s) => M.setSettings(M.addTransferRules(M.addRules(M.addTxs(s, txs, bal), rules), tr), { csvBalances: bal }));
    onClose();
  };
  const why = (d) => ({ internal: "Giroconto interno, già contato dalla riga in uscita", imported: "Già importato", exact: "Già presente" })[d.level] || `Forse già presente: ${L.dateLabel(d.tx.date)}, ${fmt(d.tx.amount)} ${d.tx.note || ""}`;
  return (
    <Sheet title="Importa estratto conto" onClose={onClose} tall>
      {step === "file" && <><p className="lead">Scarica l'estratto in formato CSV dall'app della banca e sceglilo qui. I movimenti già presenti vengono saltati da soli.</p><label className="btn wide"><Icon name="upload" size={19} /> Scegli il file CSV<input className="vh" type="file" accept=".csv,text/csv,text/plain" onChange={read} /></label></>}
      {step === "map" && (
        <>
          <p className="note">{file.name}, {file.rows.length} righe.</p>
          <Field label="Di quale conto è l'estratto?"><select id="csv-conto" value={account} onChange={(e) => setAccount(e.target.value)}>{accounts.map((a) => <option key={a}>{a}</option>)}</select></Field>
          <details open={!!err}><summary>Colonne riconosciute</summary>{[["date", "Data"], ["amount", "Importo"], ["desc", "Descrizione"], ["note", "Nota"], ["fee", "Commissione"], ["currency", "Valuta"], ["state", "Stato"], ["kind", "Tipo"], ["extId", "ID transazione"]].map(([k, l]) => <Field key={k} label={l}><select id={"csv-" + k} value={cols[k]} onChange={(e) => setCols({ ...cols, [k]: +e.target.value })}><option value={-1}>nessuna</option>{file.header.map((h, i) => <option key={i} value={i}>{h || `Colonna ${i + 1}`}</option>)}</select></Field>)}</details>
          <button className="btn wide" onClick={() => build(file, cols, account)}>Continua</button>
        </>
      )}
      {step === "review" && (
        <>
          <p className="lead"><b>{go.length} da importare</b> su {L.shortAcc(account)}: uscite {fmt(tot((i) => i.type === "out" && i.kind === "normal"))}, entrate {fmt(tot((i) => i.type === "in" && i.kind === "normal"))}, trasferimenti {fmt(tot((i) => i.kind === "transfer"))} DKK.{skipped > 0 && ` ${skipped} saltati.`} <button className="link in" onClick={() => setStep("map")}>Cambia conto o colonne</button></p>
          <Seg label="Righe" value={all ? "all" : "doubt"} onChange={(k) => setAll(k === "all")} options={[["doubt", `Da controllare (${doubts.length})`], ["all", `Tutte (${items.length})`]]} />
          {shown.length === 0 && <div className="empty"><b>Niente da controllare</b><p>Tutte le righe sono state riconosciute.</p></div>}
          {shown.map((i) => (
            <div className={"csv" + (i.action === "skip" ? " off" : "")} key={i.key}>
              <div><b>{i.desc || "Senza descrizione"}</b><span className={"tx-v " + (i.kind === "transfer" ? "transfer" : i.type)}>{i.kind === "transfer" ? "" : i.type === "in" ? "+" : "−"}{fmt(i.amount)}</span></div>
              <small>{L.dateLabel(i.date)}{i.dup ? ` · ${why(i.dup)}` : ""}</small>
              <div className="csv-c">
                <select aria-label="Tipo" value={i.kind} disabled={i.action === "skip"} onChange={(e) => set(i.key, { kind: e.target.value })}><option value="normal">{i.type === "in" ? "Entrata" : "Spesa"}</option><option value="transfer">{i.type === "in" ? "Arriva da" : "Va verso"}</option></select>
                {i.kind === "transfer" ? <select aria-label="Conto" value={i.other} disabled={i.action === "skip"} onChange={(e) => set(i.key, { other: e.target.value })}>{options.filter((o) => o !== account).map((o) => <option key={o} value={o}>{L.shortAcc(o)}</option>)}</select>
                  : <select aria-label="Categoria" value={i.category} disabled={i.action === "skip"} onChange={(e) => set(i.key, { category: e.target.value })}>{(i.type === "in" ? categoriesIn : categoriesOut).map((c) => <option key={c}>{c}</option>)}</select>}
                <button className="chip" aria-pressed={i.action === "import"} onClick={() => set(i.key, { action: i.action === "import" ? "skip" : "import" })}>{i.action === "import" ? "Importa" : "Salta"}</button>
              </div>
            </div>
          ))}
          <div className="dock"><Switch label="Aggiorna anche i saldi" note="Spento: i movimenti entrano, i saldi li correggi tu." on={bal} onChange={setBal} /><button className="btn wide" disabled={!go.length} onClick={confirm}>Importa {go.length} movimenti</button></div>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </Sheet>
  );
}
