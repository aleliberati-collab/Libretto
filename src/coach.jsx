// Il coach: consigli automatici sopra, conversazione con Claude sotto, modifiche con anteprima prima/dopo.
import { ask, connection, errorText } from "./coach.js";
import { planOps } from "./mutate.js";
import { tips } from "./tips.js";
import { Icon } from "./parts.jsx";
const { useState, useEffect, useRef } = React;

const CHAT = "libretto-coach-chat";
export const loadChat = () => { try { return JSON.parse(localStorage.getItem(CHAT)) || []; } catch (e) { return []; } };
const saveChat = (c) => { try { localStorage.setItem(CHAT, JSON.stringify(c.slice(-30))); } catch (e) {} };

export const Tip = ({ t, onGo }) => <button className={"tip " + t.tone} onClick={() => onGo(t.go)}><i /><span><b>{t.head}</b><small>{t.sub}</small></span><Icon name="next" size={18} /></button>;

export const PROMPTS = ["Come sta andando il mese?", "Metti in ordine le spese segnate come Altro", "Aggiungi in Home quanto spendo in viaggi", "Quanto manca al mio obiettivo?"];

function Proposal({ p, onApply, onDrop }) {
  const [all, setAll] = useState(false), max = 6, L = all ? p.lines : p.lines.slice(0, max);
  return (
    <div className={"prop " + p.status}>
      <h3>{p.motivo}</h3>
      <ul>{L.map((l, i) => <li key={i} className={l.danger ? "danger" : ""}><b>{l.what}</b><span>{l.from !== undefined && <><s>{l.from}</s> <Icon name="next" size={13} /> </>}<em>{l.to}</em></span></li>)}</ul>
      {p.lines.length > max && <button className="link" onClick={() => setAll(!all)}>{all ? "Mostra meno" : `Mostra tutte le ${p.lines.length} modifiche`}</button>}
      {p.status === "open" ? <div className="row end"><button className="btn line" onClick={onDrop}>Scarta</button><button className="btn" onClick={onApply}>Applica</button></div>
        : <p className="done">{p.status === "applied" ? <><Icon name="check" size={17} /> Applicata</> : p.status === "stale" ? "Non più valida: i dati sono cambiati nel frattempo. Chiedila di nuovo." : "Scartata"}</p>}
    </div>
  );
}

export function Coach({ state, getState, commit, chat, setChat, first, clearFirst, onGo, onSettings }) {
  const [how, setHow] = useState(undefined), [text, setText] = useState(""), [busy, setBusy] = useState(null), [allTips, setAllTips] = useState(false);
  const ctl = useRef(null), endRef = useRef(null), ta = useRef(null), chatRef = useRef(chat);
  const T = tips(state), put = (fn) => { chatRef.current = fn(chatRef.current); setChat(chatRef.current); saveChat(chatRef.current); };
  useEffect(() => { let live = true; connection().then((h) => live && setHow(h)).catch(() => live && setHow(null)); return () => { live = false; if (ctl.current) ctl.current.abort(); }; }, []);
  useEffect(() => { if (how && first) { clearFirst(); send(first); } }, [how, first]);
  useEffect(() => { if (chat.length && endRef.current) endRef.current.scrollIntoView({ block: "end" }); }, [chat.length, busy && busy.text]);

  const apply = (id, p) => {
    const r = planOps(getState(), p.ops);
    if (!r.errors.length) commit(p.motivo, (s) => { const x = planOps(s, p.ops); return x.errors.length ? s : x.next; });
    put((c) => c.map((m) => (m.id === id ? { ...m, props: m.props.map((x) => (x.id === p.id ? { ...x, status: r.errors.length ? "stale" : "applied" } : x)) } : m)));
  };
  const drop = (id, p) => put((c) => c.map((m) => (m.id === id ? { ...m, props: m.props.map((x) => (x.id === p.id ? { ...x, status: "dropped" } : x)) } : m)));

  async function send(q) {
    q = q.trim();
    if (!q || ctl.current) return;
    const id = Date.now(), props = [], c = new AbortController();
    ctl.current = c;
    put((l) => [...l, { id: id - 1, role: "user", text: q }]);
    setText(""); setBusy({ text: "" });
    // Claude rivede anche l'esito delle proposte: così sa cosa è stato applicato e cosa no
    const said = { applied: "applicata", dropped: "scartata", open: "ancora in attesa", stale: "non più valida" };
    const history = chatRef.current.filter((m) => m.text || (m.props || []).length).map((m) => ({ role: m.role, content: (m.text || "Proposta inviata.") + (m.props || []).map((p) => `\n[proposta "${p.motivo}": ${said[p.status]}]`).join("") }));
    const propose = (p) => {
      const auto = !!getState().settings.coachAuto;
      if (auto) commit(p.motivo, (s) => { const x = planOps(s, p.ops); return x.errors.length ? s : x.next; });
      props.push({ ...p, id: props.length + 1, status: auto ? "applied" : "open" });
      return auto;
    };
    let answer = "", fail = "";
    try { answer = await ask({ history, getState, propose, signal: c.signal, onText: (t) => setBusy({ text: t }) }); }
    catch (e) { answer = (e && e.text) || ""; fail = errorText(e); }
    ctl.current = null; setBusy(null);
    if (answer || props.length || fail) put((l) => [...l, { id, role: "assistant", text: answer, props, fail }]);
  }
  const shown = allTips ? T : T.slice(0, chat.length ? 1 : 3);
  return (
    <div className="page coach">
      <section className="tips">{shown.map((t) => <Tip key={t.id} t={t} onGo={onGo} />)}{T.length > shown.length || allTips ? <button className="link" onClick={() => setAllTips(!allTips)}>{allTips ? "Mostra meno" : T.length - shown.length === 1 ? "Un altro consiglio" : `Altri ${T.length - shown.length} consigli`}</button> : null}</section>
      {how === null && <section className="connect"><h2>Collega Claude</h2><p>{window.claude ? "Qui Claude non è disponibile. Apri Libretto dal tuo account Claude per parlare con il coach." : "I consigli qui sopra sono calcolati sul telefono. Collegando Claude puoi fare domande sui tuoi dati e chiedergli di sistemarli."}</p>{!window.claude && <button className="btn" onClick={onSettings}>Apri le impostazioni</button>}</section>}
      {how && chat.length === 0 && !busy && <section className="ask"><h2>Chiedimi qualcosa</h2><p>Leggo i tuoi dati e, se vuoi, li sistemo. Vedi ogni modifica prima che venga applicata.</p><div className="chips wrap">{PROMPTS.map((p) => <button key={p} className="chip" onClick={() => send(p)}>{p}</button>)}</div></section>}
      <div className="talk" aria-live="polite">
        {chat.map((m) => (
          <div key={m.id} className={"msg " + m.role}>
            {m.text && <p>{m.text}</p>}
            {(m.props || []).map((p) => <Proposal key={p.id} p={p} onApply={() => apply(m.id, p)} onDrop={() => drop(m.id, p)} />)}
            {m.fail && <p className="err">{m.fail}</p>}
          </div>
        ))}
        {busy && <div className="msg assistant"><p className={busy.text ? "" : "wait"}>{busy.text || "Sto guardando i tuoi dati…"}</p></div>}
        {chat.length > 0 && !busy && <button className="link" onClick={() => put(() => [])}>Nuova conversazione</button>}
        <div className="end" ref={endRef} />
      </div>
      {how && (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <textarea id="coach-domanda" ref={ta} rows={1} value={text} placeholder="Chiedi o fai cambiare qualcosa" aria-label="Messaggio al coach" onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(130, e.target.scrollHeight) + "px"; }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); e.target.style.height = "auto"; } }} />
          {busy ? <button type="button" className="ico fill" onClick={() => ctl.current && ctl.current.abort()} aria-label="Ferma"><Icon name="stop" /></button> : <button className="ico fill" disabled={!text.trim()} aria-label="Invia"><Icon name="send" /></button>}
        </form>
      )}
    </div>
  );
}
