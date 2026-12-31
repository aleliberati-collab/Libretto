// Spese fisse: elenco, media mensile e fondo d'emergenza.
import * as L from "./logic.js";
import * as M from "./mutate.js";
import { fixedStats, emergency, proposals, EVERY, GROUPS, everyText, noteKey } from "./fisse.js";
import { Columns } from "./charts.jsx";
import { Icon, CatIcon, Money, Sheet, Seg, Field, Switch, numText } from "./parts.jsx";
const { useState } = React;
const { fmt } = L;
const dec = (n) => n.toFixed(1).replace(".", ",");

function Fund({ e, months }) {
  const pct = e.need > 0 ? Math.min(100, (e.have / e.need) * 100) : 0;
  return <><div className="goal-n"><b>{dec(e.months)}</b><span>mesi coperti<small> su {months} voluti</small></span></div>
    <div className="goal-bar" role="img" aria-label={`Fondo al ${Math.floor(pct)}% di quanto serve`}><i style={{ width: `${pct}%` }} /></div></>;
}

export function FisseHome({ state, go }) {
  const f = fixedStats(state), open = () => go({ tab: "movimenti", view: "fisse" });
  if (!f.rows.length) return null;
  const e = emergency(state);
  return <section><div className="head"><h2>Spese fisse</h2><button className="link in" onClick={open}>Dettagli</button></div>
    <div className="big"><Money v={f.total} /><p className="note">In media al mese, dall'affitto agli abbonamenti.</p></div>
    {e.months !== null && <p className="lead fund-l">Il fondo d'emergenza copre <b>{dec(e.months)} mesi</b> su {state.settings.efMonths}.</p>}</section>;
}

export function Fisse({ state, commit, onOpen }) {
  const f = fixedStats(state), e = emergency(state), st = state.settings, P = proposals(state), [edit, setEdit] = useState(null), [open, setOpen] = useState("");
  const [share, setShare] = useState(numText(st.homeShare)), hasShared = L.sharedAccountNames(state.accounts).size > 0;
  const saveShare = () => { const n = L.parseNum(share); if (!(n >= 0 && n <= 100)) return setShare(numText(st.homeShare)); if (n !== Number(st.homeShare)) commit("Quota aggiornata", (s) => M.setSettings(s, { homeShare: n })); };
  const late = f.rows.some((r) => r.item.latest && r.item.group === "affitto");
  const cols = f.months.map((k) => ({ k, v: f.perMonth[k] })), span = f.months.length ? `${L.monthName(f.months[0], false)}${f.months.length > 1 ? ` – ${L.monthName(f.months[f.months.length - 1], false)}` : ""}` : "";
  const sub = (r) => r.inside ? (r.item.amount ? `${fmt(r.item.amount)} per tutta la casa, la tua quota ${numText(st.homeShare)}%` : "Compresa nell'affitto. Tocca e scrivi l'importo") : [r.every > 1 && `${fmt(r.once)} ${everyText(r.every)}`, r.manual && "importo fisso", !r.manual && r.shared && `la tua quota, ${numText(st.homeShare)}%`].filter(Boolean).join(" · ");
  const top = Math.max(...f.groups.map((g) => g.monthly), 1);
  // una voce con più abbonamenti si apre; con uno solo porta direttamente alla modifica
  const Group = ({ g }) => { const one = g.rows.length === 1, r = g.rows[0], on = open === g.key; return <><button aria-expanded={g.rows.length > 1 ? on : undefined} onClick={() => (g.rows.length > 1 ? setOpen(on ? "" : g.key) : setEdit(r || { group: g.key }))}><CatIcon cat={g.cat} /><span className="bar-t"><span><b>{g.name}</b><b>{g.monthly > 0 ? fmt(g.monthly) : "–"}</b></span><span className="track"><i style={{ width: `${(g.monthly / top) * 100}%`, background: L.catColor(g.cat) }} /></span><small>{!r ? "Nessuna spesa. Tocca per aggiungerla" : one ? (g.key === "affitto" ? `Con riscaldamento e acqua${r.cut ? "" : ", più ciò che paghi insieme"}${r.item.latest && r.last ? `. Ultimo pagamento, ${L.monthName(r.last, false)}` : ""}` : sub(r)) : g.rows.map((x) => x.item.name).join(", ")}</small></span></button>
    {on && g.rows.length > 1 && <div className="fxs">{g.rows.map((x) => <button key={x.item.id} onClick={() => setEdit(x)}><span><b>{x.item.name}</b>{sub(x) && <small>{sub(x)}</small>}</span><b>{fmt(x.monthly)}</b><Icon name="next" size={16} /></button>)}</div>}</>; };
  const Row = ({ r, off }) => <button className={off ? "off" : ""} onClick={() => setEdit(r)}><CatIcon cat={r.cat} /><span className="bar-t"><span><b>{r.item.name}</b><b>{off ? "–" : fmt(r.monthly)}</b></span>{!off && <span className="track"><i style={{ width: `${f.rows[0].monthly ? (r.monthly / f.rows[0].monthly) * 100 : 0}%`, background: L.catColor(r.cat || "Altro") }} /></span>}{(off || sub(r)) && <small>{off ? (r.last ? `Ultimo pagamento a ${L.monthName(r.last)}` : "Nessun movimento trovato") : sub(r)}</small>}</span></button>;
  return (
    <>
      <section className="fx"><div className="head"><h2>Le tue spese fisse</h2></div>
        {f.rows.length > 0 ? <><div className="big"><Money v={f.total} /><p className="note">{late ? `Al mese. Affitto all'ultimo importo, il resto in media (${span}).` : `In media al mese${span && `, dai movimenti di ${span}`}.`}</p></div>
          {cols.length > 1 && <div className="cols-w"><Columns name="Spese fisse pagate per mese" tone="out" data={cols} sel={cols[cols.length - 1].k} onSel={(k) => onOpen(f.idsOf(k), `Spese fisse, ${L.monthName(k, false)}`)} mean={f.total} /><p className="keys"><span><i className="k dash" />{late ? "oggi" : "la tua media"} <b>{fmt(f.total)}</b></span></p><p className="note">{late ? "I mesi passati stanno sotto la linea se l'affitto era più basso." : "Un mese può stare sotto la media: un affitto saltato non la abbassa e le rate trimestrali sono divise sui mesi."}</p></div>}</>
          : <p className="note">Non c'è ancora nessuna voce. Aggiungi affitto, spesa e abbonamenti: la media si calcola dai movimenti.</p>}
        {f.rows.length > 0 && <div className="bars">{f.groups.map((g) => <Group key={g.key} g={g} />)}</div>}
        <button className="btn line wide" onClick={() => setEdit({})}><Icon name="plus" size={18} /> Aggiungi una spesa fissa</button>
        {hasShared && <Field label="La tua quota delle spese del conto di casa, %" note="Della spesa pagata dal conto condiviso conto solo questa parte."><input id="fisse-quota" inputMode="decimal" value={share} onChange={(x) => setShare(x.target.value)} onBlur={saveShare} onKeyDown={(x) => x.key === "Enter" && x.target.blur()} /></Field>}
      </section>
      {P.length > 0 && <section className="fx"><div className="head"><h2>Sembrano fisse</h2></div><p className="note">Rientrano nelle tue voci ma non sono in elenco.</p>
        {P.map((p) => <div className="fxp" key={p.category || p.words[0] || p.group}><span><b>{p.name}</b>{p.amountSeen && <small>{fmt(p.amountSeen)} DKK, {everyText(p.every)}</small>}</span>{!p.category && <button className="btn line" onClick={() => commit(`${p.name}: non la propongo più`, (s) => M.hideFixed(s, p.words[0] || p.group))}>No</button>}<button className="btn" onClick={() => commit(`${p.name} aggiunta alle spese fisse`, (s) => M.addFixed(s, p))}>Aggiungi</button></div>)}</section>}
      {f.stopped.length > 0 && <section className="fx"><div className="head"><h2>Fuori dalla media</h2></div><p className="note">Non le vedo più nei movimenti recenti, quindi non le conto.</p><div className="bars">{f.stopped.map((r) => <Row key={r.item.id} r={r} off />)}</div></section>}
      {e.months !== null && <section className="fx"><div className="head"><h2>Fondo d'emergenza</h2></div><Fund e={e} months={st.efMonths} />
        <p className="lead fund-l">{e.have >= e.need ? <>Hai <b>{fmt(e.have - e.need)} DKK</b> oltre il necessario.</> : <>Mancano <b>{fmt(e.need - e.have)} DKK</b>.</>}</p>
        <div className="kv"><span>Serve: {st.efMonths} × {fmt(e.fixed)}</span><b>{fmt(e.need)}</b></div><div className="kv"><span>Hai</span><b>{fmt(e.have)}</b></div>
        {e.parts.length > 0 && <details><summary>Da dove viene</summary>{e.parts.map((p) => <div className="kv" key={p[0]}><span>{p[0]}</span><b>{fmt(p[1])}</b></div>)}<p className="note">Per cambiarlo apri un conto o un deposito in Patrimonio e usa "Fondo d'emergenza".</p></details>}
        <p className="note fund-q">Quanti mesi vuoi coprire</p><Seg label="Mesi da coprire" value={Number(st.efMonths)} onChange={(n) => commit("Obiettivo del fondo aggiornato", (s) => M.setSettings(s, { efMonths: n }))} options={[3, 4, 5, 6, 9, 12].map((n) => [n, String(n)])} />
        {e.realMonths !== null && e.real > e.fixed && <p className="note fund-q">Contando tutte le tue uscite, viaggi e svago compresi ({fmt(e.real)} al mese), durerebbe {dec(e.realMonths)} mesi.</p>}</section>}
      {edit && <FixedSheet state={state} row={edit.item ? edit : null} group={edit.group} commit={commit} onOpen={onOpen} onClose={() => setEdit(null)} />}
    </>
  );
}

function FixedSheet({ state, row, group, commit, onOpen, onClose }) {
  const it = row ? row.item : {}, [grp, setGrp] = useState(it.group || group || "vari"), [ins, setIns] = useState(!!it.inside), home = grp === "luce" || grp === "wifi", inside = ins && home, [name, setName] = useState(it.name || (group ? GROUPS.find((g) => g[0] === group)[1] : "")), [how, setHow] = useState(it.category ? "categoria" : "parole"), [words, setWords] = useState((it.words || []).join(", "));
  const [cat, setCat] = useState(it.category || state.categoriesOut[0]), [every, setEvery] = useState(it.every || 1), [amount, setAmount] = useState(numText(it.amount)), [err, setErr] = useState(""), [latest, setLatest] = useState(!!it.latest);
  const list = words.split(",").map((w) => w.trim().toLowerCase()).filter((w) => w.length > 1), manual = amount.trim() ? L.parseNum(amount) : 0;
  const draft = { ...it, id: it.id || "nuova", name: name.trim(), group: grp, inside, latest: !inside && latest, every, words: how === "parole" ? list : undefined, category: how === "categoria" ? cat : undefined, amount: manual > 0 ? manual : undefined };
  // anteprima: quanto pesa la voce così com'è scritta adesso
  const st = { ...state, fixed: row ? state.fixed.map((x) => (x.id === it.id ? draft : x)) : [...(state.fixed || []), draft] }, S = fixedStats(st), pre = [...S.rows, ...S.stopped].find((r) => r.item.id === draft.id);
  const save = (e) => {
    e.preventDefault();
    if (!draft.name) return setErr("Scrivi un nome.");
    if (isNaN(manual) || manual < 0) return setErr("L'importo non è un numero.");
    if (!inside && how === "parole" && !list.length && !(manual > 0)) return setErr("Scrivi una parola che compare nei movimenti, oppure un importo.");
    commit(row ? `${draft.name} aggiornata` : `${draft.name} aggiunta alle spese fisse`, (s) => (row ? M.updateFixed(s, it.id, draft) : M.addFixed(s, draft)));
    onClose();
  };
  return (
    <Sheet title={row ? it.name : "Nuova spesa fissa"} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Nome"><input id="fissa-nome" type="text" maxLength={40} placeholder="Per esempio Telefono" value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} onBlur={() => !row && !words && how === "parole" && setWords(noteKey(name))} /></Field>
        <Field label="Voce"><select id="fissa-voce" value={grp} onChange={(e) => setGrp(e.target.value)}>{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {home && <Switch label="La pago insieme all'affitto" note="La tolgo dall'affitto, così non la conto due volte." on={ins} onChange={setIns} />}
        {!inside && <><p className="note fund-q">Quando si paga</p><Seg label="Ogni quanto" value={every} onChange={setEvery} options={EVERY.map(([k, l]) => [k, l.replace("Ogni ", "").replace(/^./, (c) => c.toUpperCase())])} />
        <p className="note fund-q">Come la trovo nei movimenti</p><Seg label="Come trovarla" value={how} onChange={setHow} options={[["parole", "Dalla descrizione"], ["categoria", "Tutta la categoria"]]} />
        {how === "parole" ? <Field label="Parole nella descrizione" note="Più parole separate da virgola: ne basta una."><input id="fissa-parole" type="text" autoCapitalize="none" value={words} onChange={(e) => { setWords(e.target.value); setErr(""); }} /></Field>
          : <Field label="Categoria"><select id="fissa-categoria" value={cat} onChange={(e) => setCat(e.target.value)}>{state.categoriesOut.map((c) => <option key={c}>{c}</option>)}</select></Field>}
          <Switch label="Conta l'ultimo importo" note="Per i prezzi che cambiano: vale l'ultimo pagamento, non la media." on={latest} onChange={setLatest} /></>}
        <Field label={inside ? "Importo al mese per tutta la casa, DKK" : "Importo a mano, DKK (facoltativo)"} note={inside ? `Conto la tua quota, ${numText(state.settings.homeShare)}%.` : "Se lo scrivi, vale questo al posto della media."}><input id="fissa-importo" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setErr(""); }} /></Field>
        <div className="kv"><span>{inside ? "La tua parte" : pre.ids.length === 1 ? "1 movimento trovato" : `${pre.ids.length} movimenti trovati`}</span><b>{pre.stopped ? "fuori dalla media" : `${fmt(pre.monthly)} al mese`}</b></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn wide">{row ? "Salva" : "Aggiungi"}</button>
        {row && row.ids.length > 0 && <button type="button" className="btn line wide" onClick={() => { onClose(); onOpen(row.ids, it.name); }}>Vedi i movimenti</button>}
        {row && <button type="button" className="btn wide danger" onClick={() => { commit(`${it.name} tolta dalle spese fisse`, (s) => M.deleteFixed(s, it.id)); onClose(); }}>Togli dalle spese fisse</button>}
      </form>
    </Sheet>
  );
}
