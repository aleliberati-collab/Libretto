// Libretto: struttura dell'app e pagine Oggi, Patrimonio, Piano, Impostazioni.
import * as L from "./logic.js";
import * as M from "./mutate.js";
import { tips, todos } from "./tips.js";
import { inClaude, localStore, claudeStore } from "./store.js";
import { apiKey, MODELS } from "./coach.js";
import { Icon, CatIcon, Money, Sheet, Seg, Field, Switch, numText } from "./parts.jsx";
import { WealthChart, PaceChart, Columns, Ring, RANGES, inRange, ticks, short } from "./charts.jsx";
import { Movimenti, TxSheet, Categorie, CsvImport, catTotals } from "./movimenti.jsx";
import { Coach, Tip, loadChat } from "./coach.jsx";
import { FisseHome } from "./fisse.jsx";
import { isFixedFile, applyFixedFile } from "./fisse.js";
const { useState, useEffect, useRef } = React;
const { fmt } = L;

const store = inClaude ? claudeStore() : localStore();
const NAV = [["oggi", "Oggi", "home"], ["movimenti", "Movimenti", "list"], ["coach", "Coach", "coach"], ["patrimonio", "Patrimonio", "wealth"], ["piano", "Piano", "plan"]];
const pctText = (n) => `${Math.floor(n)}%`;

function App() {
  const [state, setState] = useState(undefined); // undefined = sto leggendo, null = primo avvio
  const [problem, setProblem] = useState(null), [tab, setTab] = useState("oggi"), [focus, setFocus] = useState(null), [sheet, setSheet] = useState(null), [toast, setToast] = useState(null);
  const [chat, setChat] = useState(loadChat), [first, setFirst] = useState(""), [saveErr, setSaveErr] = useState(null);
  const ref = useRef(state), undo = useRef([]), tt = useRef(0);
  ref.current = state;

  useEffect(() => {
    store.start({ data: (s) => { setProblem(null); undo.current = []; setState(s); }, error: (msg, dead) => { if (ref.current === undefined || dead) setProblem({ msg, dead }); } });
    const out = () => document.visibilityState === "hidden" && store.flush();
    document.addEventListener("visibilitychange", out);
    return () => document.removeEventListener("visibilitychange", out);
  }, []);
  useEffect(() => { if (state) store.save(state, setSaveErr); }, [state]);
  // un punto al giorno nello storico del patrimonio, aggiornato a ogni modifica di quel giorno
  useEffect(() => {
    if (!state) return;
    const date = L.todayISO(), value = L.r2c(L.totalNetWorth(state)), h = state.netWorthHistory || [], l = h[h.length - 1];
    if (l && l.date === date && Math.abs(l.value - value) < 0.5) return;
    setState((s) => ({ ...s, netWorthHistory: l && l.date === date ? [...h.slice(0, -1), { date, value }] : [...h, { date, value }] }));
  }, [state]);

  const say = (msg, back) => { clearTimeout(tt.current); setToast({ msg, back }); tt.current = setTimeout(() => setToast(null), back ? 7000 : 4000); };
  // ogni modifica passa da qui: si salva, si annuncia e si può annullare
  const commit = (msg, fn) => {
    const prev = ref.current, next = fn(prev);
    if (next === prev) return;
    undo.current = [...undo.current.slice(-19), prev];
    ref.current = next; setState(next);
    if (msg) say(msg, true);
  };
  const back = () => { const p = undo.current.pop(); if (p) { ref.current = p; setState(p); say("Annullato"); } };
  const go = (t) => {
    if (!t) return;
    if (t.action === "backup") return backup();
    if (t.tab) { setTab(t.tab); setFocus(t.ids || t.month || t.view ? t : null); window.scrollTo(0, 0); }
    if (t.open) setSheet({ name: t.open });
  };
  const openSheet = (name, arg) => { setToast(null); name === "focus" ? go(arg) : setSheet({ name, arg }); };

  // backup: su Android condivisione verso Drive; altrove (e dentro Claude) scarica il file
  const backup = async () => {
    const text = JSON.stringify(ref.current, null, 2), base = `${L.todayISO()}_libretto`, done = (msg = "Backup salvato") => { setState((s) => ({ ...s, lastBackupDate: L.todayISO() })); say(msg); };
    try {
      if (inClaude) { const d = await window.claude.use("downloads"); if (!d) return say("Qui non si possono salvare file"); await d.save({ filename: base + ".json", data: new Blob([text], { type: "application/json" }) }); return done(); }
      // Chrome per Android rifiuta i .json al momento dell'invio (canShare dice comunque sì): si condivide un .txt
      // con lo stesso contenuto. Se la condivisione fallisce, il file viene scaricato.
      const txt = new File([text], base + ".txt", { type: "text/plain" });
      if (navigator.canShare && navigator.canShare({ files: [txt] })) {
        try { await navigator.share({ files: [txt], title: "Backup Libretto" }); return done(); }
        catch (e) { if (e && e.name === "AbortError") return; }
      }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = base + ".json";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); done("Backup scaricato in Download");
    } catch (e) { if (!e || (e.name !== "AbortError" && !/declin|cancel/.test(e.code || ""))) say("Backup non riuscito, riprova"); }
  };
  const restore = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      let s; try { const raw = JSON.parse(r.result); if (isFixedFile(raw) && ref.current) { setSheet(null); setTab("movimenti"); setFocus({ view: "fisse" }); return commit("Spese fisse impostate", (x) => applyFixedFile(x, raw)); } if (!Array.isArray(raw.transactions) || !Array.isArray(raw.accounts)) throw 0; s = L.migrate(raw); } catch (x) { return say("Questo file non è un backup di Libretto"); }
      setSheet(null); if (ref.current) commit("Backup ripristinato", () => s); else { setState(s); say("Backup ripristinato"); }
    };
    r.readAsText(f); e.target.value = "";
  };

  const bar = toast && <div className="toast" role="status"><span>{toast.msg}</span>{toast.back && <button onClick={back}>Annulla</button>}</div>;
  if (problem && !state) return <div className="start"><h1>Libretto</h1><p>{problem.msg}</p>{problem.dead && !inClaude && <label className="btn">Ripristina un backup<input className="vh" type="file" accept=".json,.txt,application/json,text/plain" onChange={restore} /></label>}{bar}</div>;
  if (state === undefined) return <div className="start"><h1>Libretto</h1><p>Apro i tuoi dati…</p></div>;
  if (state === null) return (
    <div className="welcome"><div className="wel-top"><h1>Libretto</h1><p>Conti, investimenti e obiettivo in un colpo d'occhio, con un coach che legge i tuoi numeri.</p></div>
      <div className="wel-act"><label className="btn wide">Ho già un backup<input className="vh" type="file" accept=".json,.txt,application/json,text/plain" onChange={restore} /></label><button className="btn wide line" onClick={() => setState(L.seedState())}>Parto da zero</button><p className="note">{inClaude ? "I dati restano nell'archivio privato di questa pagina, visibile solo a te." : "I dati restano su questo telefono."}</p></div>{bar}</div>
  );

  const page = { state, commit, go, openSheet };
  const title = NAV.find((n) => n[0] === tab)[1];
  return (
    <div className={"app " + tab}>
      {tab === "oggi" ? <Hero state={state} go={go} onSettings={() => openSheet("settings")} /> : <header className="top"><h1>{title}</h1><button className="ico" onClick={() => openSheet("settings")} aria-label="Impostazioni"><Icon name="gear" /></button></header>}
      <main>
        {(saveErr || problem) && <p className="err bar" role="alert">{saveErr || problem.msg}</p>}
        {tab === "oggi" && <Oggi {...page} ask={(q) => { setFirst(q); setTab("coach"); window.scrollTo(0, 0); }} />}
        {tab === "movimenti" && <Movimenti state={state} focus={focus} clearFocus={() => setFocus(null)} openTx={(id) => openSheet("tx", id)} openSheet={openSheet} commit={commit} />}
        {tab === "coach" && <Coach state={state} getState={() => ref.current} commit={commit} chat={chat} setChat={setChat} first={first} clearFirst={() => setFirst("")} onGo={go} onSettings={() => openSheet("settings")} />}
        {tab === "patrimonio" && <Patrimonio {...page} />}
        {tab === "piano" && <Piano {...page} />}
      </main>
      {(tab === "oggi" || tab === "movimenti") && <button className="fab" onClick={() => openSheet("tx")} aria-label="Nuovo movimento"><Icon name="plus" size={27} w={2.2} /></button>}
      <nav className="nav" aria-label="Sezioni">{NAV.map(([k, l, i]) => <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => { setFocus(null); setTab(k); window.scrollTo(0, 0); }}><Icon name={i} size={23} /><span>{l}</span></button>)}</nav>
      {bar}
      {sheet && sheet.name === "tx" && (() => {
        const tx = sheet.arg && state.transactions.find((t) => t.id === sheet.arg), close = () => setSheet(null);
        return <TxSheet key={sheet.arg || "new"} state={state} tx={tx} onClose={close} onSave={(d) => { commit(tx ? "Movimento aggiornato" : `${d.type === "in" ? "Entrata" : d.type === "out" ? "Uscita" : "Trasferimento"} di ${fmt(d.amount)} DKK salvata`.replace("Trasferimento di", "Trasferimento da").replace(/^(Trasferimento.*) salvata$/, "$1 salvato"), (s) => (tx ? M.updateTx(s, tx.id, d) : M.addTxs(s, [d]))); close(); }} onDelete={() => { commit("Movimento eliminato", (s) => M.deleteTx(s, tx.id)); close(); }} />;
      })()}
      {sheet && sheet.name === "import" && <CsvImport state={state} commit={commit} onClose={() => setSheet(null)} />}
      {sheet && sheet.name === "categorie" && <Categorie state={state} commit={commit} onClose={() => setSheet(null)} />}
      {sheet && sheet.name === "item" && <ItemSheet state={state} arg={sheet.arg} commit={commit} onClose={() => setSheet(null)} />}
      {sheet && sheet.name === "saldi" && <Saldi state={state} commit={commit} onClose={() => setSheet(null)} />}
      {sheet && sheet.name === "settings" && <Impostazioni state={state} commit={commit} backup={backup} restore={restore} onCats={() => setSheet({ name: "categorie" })} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ---------- Oggi ----------
function Hero({ state, onSettings }) {
  const [range, setRange] = useState("6m"), [sel, setSel] = useState(null);
  const pts = inRange(state.netWorthHistory || [], range), ok = pts.length > 1, net = L.totalNetWorth(state);
  const cur = ok && sel !== null ? pts[Math.min(sel, pts.length - 1)] : null, val = cur ? cur.value : net, diff = ok ? val - pts[0].value : 0;
  return (
    <header className="hero">
      <div className="hero-top"><h1>Patrimonio</h1><button className="ico" onClick={onSettings} aria-label="Impostazioni"><Icon name="gear" /></button></div>
      <p className="hero-n">{fmt(val)}<small> DKK</small></p>
      <p className="hero-s">{ok ? <><b>{diff < 0 ? "−" : "+"}{fmt(Math.abs(diff))}</b> {cur ? `al ${L.dateLabel(cur.date)}` : `dal ${L.dateLabel(pts[0].date)}`}</> : "Oggi"}</p>
      <WealthChart points={pts} sel={sel} onSel={setSel} height={216} edge={16} />
      {ok && <Seg label="Periodo" value={range} onChange={(k) => { setRange(k); setSel(null); }} options={RANGES} />}
    </header>
  );
}
function Goal({ state }) {
  const cap = L.goalCapitalOf(state).total, goal = Number(state.settings.goal) || 0, pct = goal > 0 ? Math.min(100, (cap / goal) * 100) : 0;
  const stops = goal > 0 ? ticks(0, goal, 3).filter((v) => v > 0 && v <= goal * 0.9) : [];
  return (
    <section className="goal"><Head>{state.settings.goalName || "Obiettivo"}</Head>
      <div className="goal-n"><b>{pctText(pct)}</b><span>{fmt(cap)}<small> di {fmt(goal)} DKK</small></span></div>
      <div className="goal-bar" role="img" aria-label={`${pctText(pct)} dell'obiettivo`}><i style={{ width: `${pct}%` }} />{stops.map((v) => <u key={v} style={{ left: `${(v / goal) * 100}%` }} />)}</div>
      <div className="goal-x">{[...stops, goal].map((v) => <span key={v} style={{ left: `${goal ? (v / goal) * 100 : 100}%` }}>{short(v)}</span>)}</div>
      <p className="note">{pct >= 100 ? "Traguardo raggiunto." : `Mancano ${fmt(goal - cap)} DKK.`}</p></section>
  );
}
const Head = ({ children, action, onAction }) => <div className="head"><h2>{children}</h2>{action && <button className="link in" onClick={onAction}>{action}</button>}</div>;

function Oggi({ state, go, ask }) {
  const mk = L.monthOf(L.todayISO()), shared = L.sharedAccountNames(state.accounts), flows = L.personalFlows(state.transactions, shared);
  // se il mese è ancora vuoto mostro l'ultimo con dati, dicendolo
  const keys = flows.map((f) => L.monthOf(f.date)).filter((k) => k <= mk).sort(), show = keys.length ? keys[keys.length - 1] : mk;
  const mine = flows.filter((f) => L.monthOf(f.date) === show), S = (k) => mine.filter((f) => f.kind === k).reduce((a, f) => a + f.amount, 0), inc = S("in"), out = S("out");
  const T = todos(state, { backupDays: inClaude ? 30 : 14 }), tip = tips(state).find((t) => t.id !== "stale");
  const cats = Object.entries(catTotals(flows.filter((f) => f.kind === "out"), show)).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const house = state.transactions.filter((t) => t.type === "out" && shared.has(t.account) && L.monthOf(t.date) === mk).reduce((a, t) => a + t.amount, 0), quota = mine.filter((f) => f.category === "Quota casa").reduce((a, f) => a + f.amount, 0);
  const sec = {
    dafare: T.length > 0 && <section key="dafare" className="todo"><Head>Da fare</Head>{T.map((t) => <button key={t.id} onClick={() => go(t.go)}><i /><span><b>{t.head}</b><small>{t.sub}</small></span><Icon name="next" size={18} /></button>)}</section>,
    mese: <section key="mese"><Head action="Analisi" onAction={() => go({ tab: "movimenti", view: "analisi", month: show })}>{`Uscite di ${L.monthName(show, false)}`}</Head>
      <PaceChart outs={flows.filter((f) => f.kind === "out")} mk={show} today={L.todayISO()} />
      <div className="duo"><div><i className="k in" /><span>Entrate</span><b>{fmt(inc)}</b></div><div><i className="k out" /><span>Uscite</span><b>{fmt(out)}</b></div><div><span>{inc >= out ? "Restano" : "In rosso di"}</span><b className={inc >= out ? "pos" : "neg"}>{fmt(Math.abs(inc - out))}</b></div></div>
      {show !== mk && <p className="note">{L.monthName(mk, false).replace(/^./, (c) => c.toUpperCase())} non ha ancora movimenti: questo è l'ultimo mese con dati.</p>}</section>,
    fisse: <FisseHome key="fisse" state={state} go={go} />,
    schede: state.cards.length > 0 && <section key="schede" className="cards">{state.cards.map((c) => { const r = M.cardValue(state, c), over = c.riferimento && r.value > c.riferimento; return <button key={c.id} onClick={() => go({ tab: "movimenti", ids: r.ids, label: c.titolo })}><span>{c.titolo}</span><b>{c.misura === "conteggio" ? fmt(r.value) : <Money v={r.value} />}</b>{c.riferimento ? <div className={"track" + (over ? " over" : "")}><i style={{ width: `${Math.min(100, (r.value / c.riferimento) * 100)}%` }} /></div> : null}<small>{M.CARD_PERIODS[c.periodo]}{c.riferimento ? `, su ${fmt(c.riferimento)}` : ""}</small></button>; })}</section>,
    coach: <section key="coach" className="ask-home"><Head action="Apri" onAction={() => go({ tab: "coach" })}>Coach</Head>{tip && <Tip t={tip} onGo={go} />}<form onSubmit={(e) => { e.preventDefault(); const v = e.target.elements.q.value.trim(); v ? ask(v) : go({ tab: "coach" }); }}><input id="home-domanda" name="q" type="text" autoComplete="off" placeholder="Chiedi al coach" aria-label="Chiedi al coach" /><button className="ico fill" aria-label="Invia"><Icon name="send" size={20} /></button></form></section>,
    patrimonio: <Goal key="patrimonio" state={state} />,
    spese: cats.length > 0 && <section key="spese"><Head>Dove vanno le uscite</Head><div className="bars">{cats.map(([c, v]) => <button key={c} onClick={() => go({ tab: "movimenti", ids: mine.filter((f) => f.kind === "out" && f.category === c).map((f) => f.id), label: `${c}, ${L.monthName(show, false)}` })}><CatIcon cat={c} /><span className="bar-t"><span><b>{c}</b><b>{fmt(v)}</b></span><span className="track"><i style={{ width: `${(v / cats[0][1]) * 100}%`, background: L.catColor(c) }} /></span></span></button>)}</div></section>,
    casa: shared.size > 0 && <section key="casa"><Head>Conto di casa</Head><div className="kv"><span>Spese della coppia</span><b>{fmt(house)}</b></div><div className="kv"><span>La tua quota versata</span><b>{fmt(quota)}</b></div></section>,
  };
  return <div className="page">{state.settings.home.map((k) => sec[k])}</div>;
}

// ---------- Patrimonio ----------
// colore fisso per ogni voce e ordine fisso: i vicini si distinguono sempre, anche per chi confonde i colori
const PARTS = [["saxo", 1], ["revolut_pac", 2], ["company_stock", 3], ["satellite", 4], ["crypto", 5]];
// variazione mese per mese: ultimo valore del mese meno ultimo valore del mese prima
function monthly(h) {
  const last = {}; h.forEach((p) => { last[L.monthOf(p.date)] = p.value; });
  const ks = Object.keys(last).sort();
  return ks.map((k, i) => ({ k, end: last[k], v: i ? last[k] - last[ks[i - 1]] : 0 }));
}
function Patrimonio({ state, openSheet }) {
  const mm = monthly(state.netWorthHistory || []), moves = mm.slice(1).slice(-6), [pick, setPick] = useState(null);
  const all = M.listItems(state), inv = all.filter((x) => x.ref.kind === "invest"), acc = all.filter((x) => x.ref.kind === "account" || x.ref.kind === "sub"), dep = all.filter((x) => x.ref.kind === "deposit");
  const sum = (l) => l.reduce((a, x) => a + x.value, 0), net = sum(all), cap = L.goalCapitalOf(state).total;
  const parts = [...PARTS.map(([k, n]) => ({ k, label: L.INVEST_BUCKETS.find((b) => b.key === k).label.replace(/ \(.*\)$/, ""), v: sum(inv.filter((x) => x.bucket === k)), c: `var(--b${n})` })), { k: "dep", label: "Depositi", v: sum(dep), c: "var(--b6)" }, { k: "cash", label: "Conti", v: sum(acc), c: "var(--b7)" }].filter((p) => p.v > 0), whole = parts.reduce((a, p) => a + p.v, 0);
  const Row = ({ x }) => (
    <button className={"item" + (x.ref.kind === "sub" ? " sub" : "")} onClick={() => openSheet("item", { ref: x.ref })}>
      <span><b>{x.name}</b>{(x.goal || x.ef || x.shared || x.end || x.rate > 0) && <small>{[x.goal && "conta per l'obiettivo", x.ef && "fondo d'emergenza", x.shared && "conto di casa", x.rate > 0 && `${numText(x.rate)}%`, x.end && `fino al ${L.dateLabel(x.end)}`].filter(Boolean).join(" · ")}</small>}</span><b className={x.value < 0 ? "neg" : ""}>{x.value < 0 ? "−" : ""}{fmt(Math.abs(x.value))}</b>
    </button>
  );
  const Group = ({ title, list, kind }) => <section><div className="head"><h2>{title}</h2><b>{fmt(sum(list))}</b></div>{list.map((x) => <Row key={x.ref.id} x={x} />)}<button className="link" onClick={() => openSheet("item", { add: kind })}>{{ account: "Aggiungi conto", deposit: "Aggiungi deposito", invest: "Aggiungi posizione" }[kind]}</button></section>;
  return (
    <div className="page">
      <section className="wealth"><div className="big"><Money v={net} /><p className="note">{fmt(cap)} contano per l'obiettivo.</p></div>
        <button className="btn wide" onClick={() => openSheet("saldi")}><Icon name="edit" size={18} /> Aggiorna tutti i saldi</button></section>
      {whole > 0 && <section><Head>Come è diviso</Head><Ring parts={parts} total={whole} label="Divisione del patrimonio" /></section>}
      {moves.length > 0 && <section><Head>Quanto cambia ogni mese</Head><Columns name="Variazione del patrimonio per mese" data={moves} signed sel={pick || moves[moves.length - 1].k} onSel={setPick} height={210} />
        <p className="note">Versamenti e andamento dei mercati insieme, da fine mese a fine mese.</p>
        <details><summary>Valori a fine mese</summary>{[...mm].reverse().map((m, i) => <div className="kv" key={m.k}><span>{L.monthName(m.k)}</span><b>{fmt(m.end)}{i < mm.length - 1 && <em className={m.v < 0 ? "neg" : "pos"}> {L.fmtSigned(m.v)}</em>}</b></div>)}</details></section>}
      <Group title="Investimenti" list={inv} kind="invest" /><Group title="Conti" list={acc} kind="account" /><Group title="Depositi" list={dep} kind="deposit" />
    </div>
  );
}

function ItemSheet({ state, arg, commit, onClose }) {
  const cur = arg.ref && M.findItem(state, arg.ref), kind = cur ? cur.ref.kind : arg.add, adding = !cur;
  const [v, setV] = useState(cur ? { name: cur.name, goal: cur.goal, ef: cur.ef, shared: cur.shared, bucket: cur.bucket, end: cur.end || "" } : { name: "", goal: false, shared: false, bucket: "saxo", end: "", parent: "" });
  const [val, setVal] = useState(cur ? numText(cur.value) : ""), [rate, setRate] = useState(cur ? numText(cur.rate) : ""), [err, setErr] = useState("");
  const up = (p) => { setV({ ...v, ...p }); setErr(""); }, isAcc = kind === "account" || kind === "sub";
  const save = (e) => {
    e.preventDefault();
    const name = v.name.trim(), value = val.trim() === "" ? 0 : L.parseNum(val);
    if (!name) return setErr("Scrivi un nome.");
    if (isAcc && name.includes(" · ")) return setErr("Il nome non può contenere il punto separatore ( · ).");
    if (isNaN(value)) return setErr("Il valore non è un numero.");
    const full = v.parent ? `${(state.accounts.find((a) => a.id === v.parent) || {}).name} · ${name}` : cur && kind === "sub" ? cur.full.slice(0, cur.full.length - cur.name.length) + name : name;
    if (isAcc && (!cur || cur.name !== name) && L.accountExists(state, full)) return setErr("Esiste già un conto con questo nome.");
    const p = { name, value, goal: v.goal, ...(kind !== "invest" ? { ef: !!v.ef } : {}), ...(isAcc ? { shared: v.shared } : {}), ...(kind === "deposit" ? { rate: parseFloat(rate.replace(",", ".")) || 0, end: v.end } : {}), ...(kind === "invest" ? { bucket: v.bucket } : {}) };
    commit(adding ? `${name} aggiunto` : `${name} aggiornato`, (s) => (adding ? M.addItem(s, v.parent ? "sub" : kind, { ...p, parent: v.parent }) : M.updateItem(s, cur.ref, p)));
    onClose();
  };
  const subs = kind === "account" && cur ? (state.accounts.find((a) => a.id === cur.ref.id).subaccounts || []).length : 0;
  return (
    <Sheet title={cur ? cur.name : { account: "Nuovo conto", deposit: "Nuovo deposito", invest: "Nuova posizione" }[kind]} onClose={onClose}>
      <form onSubmit={save}>
        <label className="amount"><input id="voce-valore" inputMode="decimal" autoComplete="off" autoFocus={!!cur} placeholder="0" value={val} onChange={(e) => { setVal(e.target.value); setErr(""); }} aria-label="Valore in DKK" /><span>DKK</span></label>
        <Field label="Nome"><input id="voce-nome" type="text" value={v.name} onChange={(e) => up({ name: e.target.value })} /></Field>
        {adding && kind === "account" && state.accounts.length > 0 && <Field label="Dentro a"><select id="voce-padre" value={v.parent} onChange={(e) => up({ parent: e.target.value })}><option value="">Nessuno, è un conto principale</option>{state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
        {kind === "invest" && <Field label="Gruppo"><select id="voce-gruppo" value={v.bucket} onChange={(e) => up({ bucket: e.target.value })}>{L.INVEST_BUCKETS.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}</select></Field>}
        {kind === "deposit" && <><Field label="Tasso annuo, %"><input id="voce-tasso" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field><Field label="Scadenza" note="Un mese prima te lo ricordo nella Home."><input id="voce-fine" type="date" value={v.end} onChange={(e) => up({ end: e.target.value })} /></Field></>}
        <Switch label="Conta per l'obiettivo" on={v.goal} onChange={(goal) => up({ goal })} />
        {kind !== "invest" && <Switch label="Fondo d'emergenza" note={cur && cur.full === state.settings.mainAccount && state.settings.efBuffer ? `Spento conta solo la soglia di ${fmt(state.settings.buffer)} DKK.` : null} on={v.ef} onChange={(ef) => up({ ef })} />}
        {isAcc && <Switch label="Conto di casa condiviso" note="Le sue spese non entrano nelle tue statistiche: conta la quota che versi." on={v.shared} onChange={(shared) => up({ shared })} />}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn wide">{adding ? "Aggiungi" : "Salva"}</button>
        {cur && <button type="button" className="btn wide danger" onClick={() => { commit(`${cur.name} eliminato`, (s) => M.deleteItem(s, cur.ref)); onClose(); }}>Elimina{subs ? ` con ${subs} ${subs === 1 ? "sottoconto" : "sottoconti"}` : ""}</button>}
      </form>
    </Sheet>
  );
}

// tutti i valori in un colpo solo: è quello che serve a fine mese
function Saldi({ state, commit, onClose }) {
  const all = M.listItems(state), [v, setV] = useState(() => Object.fromEntries(all.map((x) => [x.ref.id, numText(x.value)]))), [err, setErr] = useState("");
  const changed = all.filter((x) => v[x.ref.id] !== numText(x.value));
  const save = (e) => {
    e.preventDefault();
    const bad = changed.find((x) => isNaN(L.parseNum(v[x.ref.id])));
    if (bad) return setErr(`Il valore di ${bad.name} non è un numero.`);
    commit(changed.length === 1 ? "1 saldo aggiornato" : `${changed.length} saldi aggiornati`, (s) => changed.reduce((a, x) => M.updateItem(a, x.ref, { value: L.parseNum(v[x.ref.id]) }), s));
    onClose();
  };
  const tot = all.reduce((a, x) => a + (L.parseNum(v[x.ref.id]) || 0), 0), was = all.reduce((a, x) => a + x.value, 0);
  const G = (t, ks) => { const l = all.filter((x) => ks.includes(x.ref.kind)); return l.length > 0 && <fieldset key={t}><legend>{t}</legend>{l.map((x) => <label className={"quick" + (v[x.ref.id] !== numText(x.value) ? " new" : "")} key={x.ref.id}><span>{x.ref.kind === "sub" ? x.full : x.name}</span><input id={"q-" + x.ref.id} inputMode="decimal" autoComplete="off" value={v[x.ref.id]} onFocus={(e) => e.target.select()} onChange={(e) => { setV({ ...v, [x.ref.id]: e.target.value }); setErr(""); }} /></label>)}</fieldset>; };
  return <Sheet title="Aggiorna i saldi" onClose={onClose} tall><form onSubmit={save}>{G("Conti", ["account", "sub"])}{G("Investimenti", ["invest"])}{G("Depositi", ["deposit"])}{err && <p className="err" role="alert">{err}</p>}<div className="dock"><div className="kv"><span>Patrimonio</span><b>{fmt(tot)}{Math.abs(tot - was) >= 1 && <em className={tot < was ? "neg" : "pos"}> {L.fmtSigned(tot - was)}</em>}</b></div><button className="btn wide" disabled={!changed.length}>{changed.length ? `Salva ${changed.length} ${changed.length === 1 ? "modifica" : "modifiche"}` : "Nessuna modifica"}</button></div></form></Sheet>;
}

// ---------- Piano ----------
const PLAN_ACC = [["mainAccount", "Conto stipendio"], ["investAccount", "Conto investimenti"], ["extraAccount", "Conto Extra"], ["tradingAccount", "Conto trading"]];
function AccPick({ state, commit, k, label }) {
  const cur = state.settings[k], names = L.accountNames(state.accounts), ok = names.includes(cur);
  return <Field label={label} note={ok ? null : `"${cur}" non esiste più: scegline uno.`}><select id={"piano-" + k} className={ok ? "" : "bad"} value={ok ? cur : ""} onChange={(e) => e.target.value && commit("Conto collegato", (s) => M.setSettings(s, { [k]: e.target.value }))}>{!ok && <option value="">Scegli un conto</option>}{names.map((a) => <option key={a}>{a}</option>)}</select></Field>;
}
function Piano({ state, commit, openSheet }) {
  const st = state.settings, mk = L.monthOf(L.todayISO()), done = L.planDone(state, mk);
  const sal = state.transactions.find((t) => t.type === "in" && t.category === "Stipendio");
  const [salary, setSalary] = useState(sal ? numText(sal.amount) : ""), [main, setMain] = useState(null);
  const mainText = main === null ? numText(L.getBalance(state.accounts, st.mainAccount)) : main;
  const net = L.parseNum(salary) || 0, bal = L.parseNum(mainText) || 0;
  const pac = (net * st.pacPct) / 100, extra = (net * st.extraPct) / 100, trading = net > 0 ? Number(st.trading) || 0 : 0, sweep = net > 0 ? Math.max(0, bal - pac - extra - trading - st.buffer) : 0;
  const invest = pac + sweep, saxo = (invest * st.saxoPct) / 100, revolut = invest - saxo, left = bal - pac - extra - trading - sweep;
  const parts = [["PAC", pac, "var(--b1)"], ["Sweep", sweep, "var(--b2)"], ["Extra", extra, "var(--b3)"], ["Trading", trading, "var(--b4)"], ["Resta", Math.max(0, left), "var(--rest)"]].filter((p) => p[1] > 0.004);
  const S = (n) => L.shortAcc(n);
  const steps = [[extra, `${S(st.mainAccount)} → ${S(st.extraAccount)}`, `${st.extraPct}% del netto`], [trading, `${S(st.mainAccount)} → ${S(st.tradingAccount)}`, "quota fissa del mese"], [invest, `${S(st.mainAccount)} → ${S(st.investAccount)}`, sweep > 0.004 ? `PAC ${fmt(pac)} + sweep ${fmt(sweep)}` : `${st.pacPct}% del netto`], [saxo, `${S(st.investAccount)} → Saxo`, `${st.saxoPct}%`], [revolut, `${S(st.investAccount)} → Revolut`, `${100 - st.saxoPct}%, circa ${fmt(revolut / st.eurDkk)} EUR`]].filter((x) => x[0] > 0.004);
  const broken = PLAN_ACC.filter(([k]) => !L.accountExists(state, st[k]) && !(k === "tradingAccount" && !trading));
  const same = !broken.length && new Set(PLAN_ACC.map(([k]) => st[k])).size < 4;
  const register = () => {
    const date = L.todayISO(), txs = [], add = (account, toAccount, amount, note) => amount > 0.004 && account !== toAccount && txs.push({ date, type: "transfer", account, toAccount, category: "Trasferimento", amount: L.r2c(amount), note });
    add(st.mainAccount, st.extraAccount, extra, `Extra ${st.extraPct}% ${mk}`); add(st.mainAccount, st.tradingAccount, trading, `Trading ${mk}`); add(st.mainAccount, st.investAccount, invest, `PAC ${st.pacPct}% + sweep ${mk}`);
    add(st.investAccount, "Saxo (broker)", saxo, `Acquisto Saxo ${mk}`); add(st.investAccount, "Revolut (broker)", revolut, `Acquisto Revolut ${mk}`);
    commit(`${txs.length} trasferimenti registrati`, (s) => M.addTxs(s, txs)); setMain(null);
  };
  const mix = L.targetMix(state);
  // a piano registrato si mostra ciò che è stato fatto, non un nuovo calcolo sul saldo già svuotato
  const made = done ? state.transactions.filter((t) => t.type === "transfer" && L.monthOf(t.date) === mk && (t.note || "").endsWith(mk)) : [];
  return (
    <div className="page">
      {broken.length > 0 && <section className="warnbox"><h2>Collega i conti del piano</h2><p>Finché manca un conto, registrare il piano farebbe sparire dei soldi dai saldi.</p>{broken.map(([k, l]) => <AccPick key={k} state={state} commit={commit} k={k} label={l} />)}</section>}
      {done && <section><Head>{`Piano di ${L.monthName(mk, false)} registrato`}</Head><ol className="steps">{made.map((t) => <li key={t.id}><b>{fmt(t.amount)} DKK</b><span>{S(t.account)} → {S(t.toAccount)}</span><small>{L.dateLabel(t.date)}</small></li>)}</ol><p className="note">Per rifarlo, elimina questi passaggi in Movimenti.</p></section>}
      {!done && <section><Head action="Percentuali" onAction={() => openSheet("settings")}>{`Piano di ${L.monthName(mk, false)}`}</Head>
        <div className="two"><Field label="Netto in busta"><input id="piano-netto" inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="0" /></Field><Field label={`Saldo ${S(st.mainAccount)}`}><input id="piano-saldo" inputMode="decimal" value={mainText} onChange={(e) => setMain(e.target.value)} /></Field></div>
        {net > 0 && <><div className="stack-bar tall" role="img" aria-label="Divisione del saldo">{parts.map((p) => <i key={p[0]} style={{ flexGrow: p[1], background: p[2] }} />)}</div><div className="legend">{parts.map((p) => <span key={p[0]}><i style={{ background: p[2] }} />{p[0]}<b>{fmt(p[1])}</b></span>)}</div>
          {left < st.buffer - 0.5 && <p className="note">Sul conto restano meno di {fmt(st.buffer)} DKK: questo mese niente sweep.</p>}</>}</section>}
      {!done && net > 0 && <section><Head>Passaggi da fare in banca</Head><ol className="steps">{steps.map((x, i) => <li key={i}><b>{fmt(x[0])} DKK</b><span>{x[1]}</span><small>{x[2]}</small></li>)}</ol>
        <button className="btn wide" disabled={!steps.length || broken.length > 0} onClick={register}>Fatto, registra i passaggi</button>
        {same && <p className="note">Due ruoli del piano usano lo stesso conto: controllalo nelle impostazioni.</p>}</section>}
      <section><Head>Azioni e obbligazioni</Head>
        <div className="mix"><div style={{ flexGrow: Math.max(mix.eq, 18) }}><b>{mix.eq}%</b>azioni</div><div style={{ flexGrow: Math.max(100 - mix.eq, 18) }}><b>{100 - mix.eq}%</b>{mix.mode === "eta" ? "obbligazioni" : "difensivo"}</div></div>
        <p className="lead">{mix.next ? <>Prossimo passo: <b>{mix.next.eq}/{100 - mix.next.eq}</b> {mix.mode === "eta" ? "da" : ""} {mix.next.when}{mix.next.missing ? `, mancano ${fmt(mix.next.missing)}` : ""}.</> : "Sei nell'ultima fase."}</p>
        {mix.mode === "fasi" && <details><summary>Tutte le fasi</summary>{mix.phases.map((p) => <div className={"kv" + (p.n === mix.phase.n ? " now" : "")} key={p.n}><span>{p.to === Infinity ? `oltre ${fmt(p.from)}` : `${fmt(p.from)} – ${fmt(p.to)}`}</span><b>{p.eq}/{100 - p.eq}</b></div>)}</details>}</section>
    </div>
  );
}

// ---------- Impostazioni ----------
function Num({ s, k, commit, label, note }) {
  const [v, setV] = useState(numText(s[k]));
  const save = () => { const n = k === "eurDkk" ? parseFloat(v.replace(",", ".")) : L.parseNum(v); if (isNaN(n) || n < 0) return setV(numText(s[k])); if (n !== s[k]) commit("Impostazione salvata", (x) => M.setSettings(x, { [k]: n })); };
  return <Field label={label} note={note}><input id={"set-" + k} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onBlur={save} /></Field>;
}
function Txt({ s, k, commit, label, note, area, placeholder }) {
  const [v, setV] = useState(s[k] || ""), save = () => v !== (s[k] || "") && commit("Impostazione salvata", (x) => M.setSettings(x, { [k]: v.trim() }));
  const p = { id: "set-" + k, value: v, placeholder, onChange: (e) => setV(e.target.value), onBlur: save };
  return <Field label={label} note={note}>{area ? <textarea rows={4} maxLength={1500} {...p} /> : <input type="text" {...p} />}</Field>;
}
function Fasi({ s, commit }) {
  const [p, setP] = useState(() => (s.phases || []).map((x) => ({ to: x.to === null ? "" : numText(x.to), eq: numText(x.eq) })));
  const put = (n) => { setP(n); const out = n.map((x, i) => ({ to: i === n.length - 1 ? null : L.parseNum(x.to), eq: L.parseNum(x.eq) })); if (out.every((x, i) => x.eq >= 0 && x.eq <= 100 && (x.to === null || x.to > (i ? out[i - 1].to : 0)))) commit("", (y) => M.setSettings(y, { phases: out })); };
  const ed = (i, k, v) => put(p.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return <div className="phases"><div><span>Fino a (DKK)</span><span>Azioni %</span><span /></div>{p.map((x, i) => <div key={i}>{i === p.length - 1 ? <span>oltre</span> : <input id={"fase-to-" + i} inputMode="decimal" aria-label={`Soglia fase ${i + 1}`} value={x.to} onChange={(e) => ed(i, "to", e.target.value)} />}<input id={"fase-eq-" + i} inputMode="decimal" aria-label={`Azioni fase ${i + 1}`} value={x.eq} onChange={(e) => ed(i, "eq", e.target.value)} /><button type="button" className="ico" disabled={p.length < 2} aria-label={`Elimina fase ${i + 1}`} onClick={() => put(p.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button></div>)}<button type="button" className="link" onClick={() => { const l = p[p.length - 1], b = p.length > 1 ? L.parseNum(p[p.length - 2].to) || 0 : 0; put([...p.slice(0, -1), { to: numText(b + 100000), eq: l.eq }, l]); }}>Aggiungi fase</button></div>;
}
function Impostazioni({ state, commit, backup, restore, onCats, onClose }) {
  const s = state.settings, [key, setKey] = useState(""), [has, setHas] = useState(!!apiKey.get()), [model, setModel] = useState(apiKey.model());
  const set = (p, m = "Impostazione salvata") => commit(m, (x) => M.setSettings(x, p)), hidden = Object.keys(M.HOME_SECTIONS).filter((k) => !s.home.includes(k));
  const move = (i, d) => { const h = [...s.home], j = i + d; if (j < 0 || j >= h.length) return; [h[i], h[j]] = [h[j], h[i]]; set({ home: h }, ""); };
  return (
    <Sheet title="Impostazioni" onClose={onClose} tall>
      <fieldset><legend>Dati</legend><p className="note">{state.lastBackupDate ? `Ultimo backup: ${L.dateLabel(state.lastBackupDate)}.` : "Nessun backup ancora."} {inClaude ? "I dati vivono nell'archivio privato di questa pagina." : "I dati vivono solo su questo telefono."}</p><div className="two"><button type="button" className="btn line" onClick={backup}>Salva backup</button><label className="btn line">Ripristina<input className="vh" type="file" accept=".json,.txt,application/json,text/plain" onChange={restore} /></label></div><button type="button" className="link" onClick={onCats}>Categorie e regole CSV</button></fieldset>
      <fieldset><legend>Coach</legend>
        {inClaude ? <p className="note">Usa il tuo piano Claude, senza chiavi. Quando gli scrivi riceve saldi, riepiloghi mensili e i movimenti che cerca.</p> : has ? <><p className="note">Claude è collegato. La chiave è solo su questo telefono, fuori dai backup. Quando scrivi al coach, saldi, riepiloghi e movimenti cercati vanno ad Anthropic.</p><Field label="Modello"><select id="set-model" value={model} onChange={(e) => { setModel(e.target.value); apiKey.setModel(e.target.value); }}>{MODELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><button type="button" className="btn line" onClick={() => { apiKey.set(""); setHas(false); }}>Scollega Claude</button></>
          : <><Field label="Chiave API di Claude" note="Si crea su platform.claude.com ed è a consumo, separata dal piano Claude. Mettici un limite di spesa. Resta solo su questo telefono."><input id="set-chiave-api" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" /></Field><button type="button" className="btn line" disabled={!/^sk-ant-/.test(key.trim())} onClick={() => { apiKey.set(key); setKey(""); setHas(true); }}>Collega Claude</button></>}
        <Switch label="Applica subito le modifiche" note="Spento: vedi l'anteprima e confermi. Acceso: le applica e puoi annullare." on={s.coachAuto} onChange={(v) => set({ coachAuto: v })} />
        <Txt s={s} k="coachNote" commit={commit} area label="Cosa deve sapere di te" placeholder="Regole, obiettivi, cose da non consigliarti" /></fieldset>
      <fieldset><legend>Home</legend>{s.home.map((k, i) => <div className="line-row" key={k}><b>{M.HOME_SECTIONS[k]}</b><button type="button" className="ico up" disabled={!i} onClick={() => move(i, -1)} aria-label={`Sposta su ${M.HOME_SECTIONS[k]}`}><Icon name="next" size={18} /></button><button type="button" className="ico" disabled={s.home.length < 2} onClick={() => set({ home: s.home.filter((x) => x !== k) }, "")} aria-label={`Nascondi ${M.HOME_SECTIONS[k]}`}><Icon name="x" size={18} /></button></div>)}{hidden.length > 0 && <div className="chips wrap">{hidden.map((k) => <button type="button" className="chip" key={k} onClick={() => set({ home: [...s.home, k] }, "")}><Icon name="plus" size={15} /> {M.HOME_SECTIONS[k]}</button>)}</div>}
        {state.cards.map((c) => <div className="line-row" key={c.id}><b>Scheda: {c.titolo}</b><button type="button" className="ico" onClick={() => commit("Scheda eliminata", (x) => ({ ...x, cards: x.cards.filter((y) => y.id !== c.id) }))} aria-label={`Elimina la scheda ${c.titolo}`}><Icon name="trash" size={18} /></button></div>)}</fieldset>
      <fieldset><legend>Obiettivo</legend><Txt s={s} k="goalName" commit={commit} label="Nome" /><Num s={s} k="goal" commit={commit} label="Traguardo, DKK" note="Quali conti e investimenti contano lo scegli in Patrimonio, voce per voce." /></fieldset>
      <fieldset><legend>Spese fisse e fondo d'emergenza</legend><div className="two"><Num s={s} k="efMonths" commit={commit} label="Mesi da coprire" /><Num s={s} k="homeShare" commit={commit} label="Quota di casa, %" /></div><Switch label="Conta anche la soglia del conto" note={`I ${fmt(s.buffer)} DKK che restano sempre sul conto stipendio.`} on={s.efBuffer} onChange={(v) => set({ efBuffer: v })} /></fieldset>
      <fieldset><legend>Azioni e obbligazioni</legend><Seg label="Regola" value={s.glide} onChange={(g) => set({ glide: g, ...(g === "eta" && !s.bondFrom ? { bondFrom: L.monthOf(L.todayISO()) } : {}) })} options={[["fasi", "Fasi di capitale"], ["eta", "Regola età"]]} />{s.glide === "eta" ? <><Num key="b" s={s} k="bondPct" commit={(m, f) => commit(m, (x) => M.setSettings(f(x), { bondFrom: L.monthOf(L.todayISO()) }))} label="Obbligazioni oggi, %" note={`Vale da ${s.bondFrom ? L.monthName(s.bondFrom) : "adesso"}, poi sale di un punto ogni aprile.`} /></> : <Fasi s={s} commit={commit} />}</fieldset>
      <fieldset><legend>Piano mensile</legend><div className="two"><Num s={s} k="pacPct" commit={commit} label="PAC, % del netto" /><Num s={s} k="extraPct" commit={commit} label="Extra, % del netto" /><Num s={s} k="trading" commit={commit} label="Trading, DKK" /><Num s={s} k="buffer" commit={commit} label="Soglia conto, DKK" /><Num s={s} k="saxoPct" commit={commit} label="Quota Saxo, %" /><Num s={s} k="eurDkk" commit={commit} label="Cambio EUR/DKK" /></div>{PLAN_ACC.map(([k, l]) => <AccPick key={k} state={state} commit={commit} k={k} label={l} />)}<Txt s={s} k="salaryKeyword" commit={commit} label="Stipendio nel CSV" note="Parola che identifica l'accredito." /></fieldset>
    </Sheet>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
