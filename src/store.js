// Dove vivono i dati. Due case, stessa app:
// - PWA (GitHub Pages): localStorage del telefono, funziona offline.
// - Artifact su claude.ai: database privato dell'artifact, sincronizzato e leggibile da Claude in chat.
import { migrate, monthOf } from "./logic.js";

const KEY = "libretto-finance-tracker-v2";
export const inClaude = typeof window !== "undefined" && !!(window.claude && window.claude.use);

// testo stabile (chiavi ordinate), per capire se un documento è davvero cambiato
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((n) => [n, x[n]])) : x));

export function localStore() {
  return {
    kind: "local",
    start(on) {
      let s = null;
      try { const raw = localStorage.getItem(KEY); if (raw) s = migrate(JSON.parse(raw)); }
      catch (e) { return on.error("I dati salvati su questo telefono non si leggono. Ripristina l'ultimo backup.", true); }
      on.data(s);
    },
    save(state, onError) {
      try { localStorage.setItem(KEY, JSON.stringify(state)); onError(null); }
      catch (e) { onError("Memoria del telefono piena: fai subito un backup."); }
    },
    flush() {},
  };
}

// documenti: libretto/base, libretto/storico, mesi/AAAA-MM (un documento per mese: ognuno resta piccolo)
export function split(state) {
  const { transactions, netWorthHistory, ...base } = state;
  const docs = { "libretto/base": base, "libretto/storico": { punti: netWorthHistory || [] } };
  transactions.forEach((t) => { const p = "mesi/" + monthOf(t.date); (docs[p] = docs[p] || { movimenti: [] }).movimenti.push(t); });
  return docs;
}
export function join(docs) {
  const base = docs["libretto/base"];
  if (!base) return null;
  const tx = Object.keys(docs).filter((p) => p.startsWith("mesi/")).sort().reverse().flatMap((p) => docs[p].movimenti || []);
  return migrate(JSON.parse(JSON.stringify({ ...base, netWorthHistory: (docs["libretto/storico"] || {}).punti || [], transactions: tx })));
}

export function claudeStore() {
  let db = null, saved = {}, pending = null, busy = false, timer = null, report = () => {};
  const flush = async () => {
    clearTimeout(timer);
    if (busy || !pending || !db) return;
    busy = true;
    const docs = split(pending);
    pending = null;
    try {
      for (const p of Object.keys(docs)) { const t = stable(docs[p]); if (saved[p] !== t) { await db.doc(p).set(JSON.parse(t)); saved[p] = t; } }
      for (const p of Object.keys(saved)) if (!docs[p]) { await db.doc(p).delete(); delete saved[p]; }
      report(null);
    } catch (e) {
      report(e && e.code === "quota_exceeded" ? "Spazio esaurito: le ultime modifiche non sono salvate." : "Modifiche non ancora salvate: controlla la connessione.");
      timer = setTimeout(() => { if (!pending) pending = last; flush(); }, 8000);
    } finally { busy = false; }
    if (pending) flush();
  };
  let last = null;
  return {
    kind: "claude",
    async start(on) {
      const wait = setTimeout(() => on.error("Non riesco ancora a leggere i tuoi dati. Continuo a provare."), 12000);
      db = await window.claude.use("db");
      if (!db) { clearTimeout(wait); return on.error("L'archivio non è disponibile qui. Apri Libretto dal tuo account Claude.", true); }
      const parts = { libretto: null, mesi: null };
      const got = (name) => (snap) => {
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        parts[name] = {};
        snap.docs.forEach((d) => { parts[name][`${name}/${d.id}`] = d.data(); });
        if (!parts.libretto || !parts.mesi) return;
        clearTimeout(wait);
        if (pending || busy) return; // una modifica fatta qui vince: verrà salvata tra un attimo
        const docs = { ...parts.libretto, ...parts.mesi }, next = {};
        Object.keys(docs).forEach((p) => { next[p] = stable(docs[p]); });
        if (last && stable(next) === stable(saved)) return;
        saved = next;
        const s = join(docs);
        last = s;
        on.data(s);
      };
      const fail = () => { clearTimeout(wait); on.error("Collegamento all'archivio perso. Chiudi e riapri Libretto.", true); };
      db.collection("libretto").onSnapshot(got("libretto"), fail);
      db.collection("mesi").onSnapshot(got("mesi"), fail);
    },
    save(state, onError) { report = onError; if (state === last) return; last = state; pending = state; clearTimeout(timer); timer = setTimeout(flush, 500); },
    flush,
  };
}
