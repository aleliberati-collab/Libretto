// Consigli automatici: calcolati sul dispositivo, senza Claude e senza rete.
// Regola base: mai rassicurare su dati incompleti. Se i movimenti sono fermi, i confronti del mese non si fanno.
import { sharedAccountNames, personalFlows, totalAccountBalance, totalDeposits, fmt, todayISO, monthOf, monthName, shiftMonth, daysBetween, dateLabel, accountExists, planDone, localISO } from "./logic.js";

const sum = (l) => l.reduce((a, f) => a + f.amount, 0);
const STALE_DAYS = 7;
export const lastTxDate = (state) => state.transactions.reduce((m, t) => (t.date > m ? t.date : m), "");

// cose da fare adesso, in ordine di importanza
export function todos(state, { backupDays = 14 } = {}) {
  const out = [], today = todayISO(), mk = monthOf(today), s = state.settings;
  if (!state.transactions.length) return out;
  const broken = ["mainAccount", "investAccount", "extraAccount", "tradingAccount"].filter((k) => !accountExists(state, s[k]));
  if (broken.length) out.push({ id: "conti-piano", head: "Collega i conti del piano", sub: `Il piano usa "${s[broken[0]]}", che non esiste più.`, go: { open: "settings" } });
  const last = lastTxDate(state), gap = daysBetween(last, today);
  if (gap > STALE_DAYS) out.push({ id: "csv", head: "Importa gli estratti conto", sub: `L'ultimo movimento è del ${dateLabel(last)}.`, go: { tab: "movimenti", open: "import" } });
  const paid = state.transactions.some((t) => t.type === "in" && t.category === "Stipendio" && monthOf(t.date) === mk && +t.date.slice(8) > 15);
  if (!planDone(state, mk) && (paid || +today.slice(8) >= 23)) out.push({ id: "piano", head: `Fai il piano di ${monthName(mk, false)}`, sub: "Dividi lo stipendio tra investimenti, Extra e conto.", go: { tab: "piano" } });
  state.deposits.forEach((d) => { const n = d.end ? daysBetween(today, d.end) : null; if (n !== null && n <= 30) out.push({ id: "dep-" + d.id, head: n < 0 ? `${d.name}: scaduto` : `${d.name} si sblocca ${n === 0 ? "oggi" : `tra ${n} ${n === 1 ? "giorno" : "giorni"}`}`, sub: `${fmt(d.balance)} DKK da destinare.`, go: { tab: "patrimonio" } }); });
  const b = state.lastBackupDate ? daysBetween(state.lastBackupDate, today) : null;
  if (b === null || b >= backupDays) out.push({ id: "backup", head: "Salva un backup", sub: b === null ? "Non ne hai ancora fatto uno." : `L'ultimo è di ${b} giorni fa.`, go: { action: "backup" } });
  return out;
}

export function tips(state, now = new Date()) {
  const flows = personalFlows(state.transactions, sharedAccountNames(state.accounts));
  const outs = flows.filter((f) => f.kind === "out");
  const today = localISO(now), cur = monthOf(today), day = now.getDate();
  const past = [...new Set(flows.map((f) => monthOf(f.date)))].filter((k) => k < cur).sort().slice(-6);
  if (!past.length) return [{ id: "start", tone: "info", head: "Serve un mese completo", sub: "Dopo il primo mese di movimenti confronto le tue spese con le tue abitudini.", go: { tab: "movimenti", open: "import" } }];
  const T = [];
  const inM = (l, k) => l.filter((f) => monthOf(f.date) === k);
  const avgOut = sum(outs.filter((f) => past.includes(monthOf(f.date)))) / past.length;
  const last = lastTxDate(state), fresh = daysBetween(last, today) <= STALE_DAYS;

  if (!fresh) T.push({ id: "stale", tone: "warn", score: 100, head: `Dati fermi al ${dateLabel(last)}`, sub: `Senza i movimenti recenti non posso dirti come va ${monthName(cur, false)}.`, go: { tab: "movimenti", open: "import" } });
  if (fresh && day >= 5 && avgOut > 0) {
    const upTo = (l, k) => sum(inM(l, k).filter((f) => +f.date.slice(8) <= day));
    const usual = past.reduce((a, k) => a + upTo(outs, k), 0) / past.length, diff = upTo(outs, cur) - usual;
    if (Math.abs(diff) > avgOut * 0.05) T.push(diff > 0
      ? { id: "pace", tone: "warn", score: 90, head: `${fmt(diff)} DKK sopra il solito`, sub: `Uscite fino al ${day} del mese, contro la tua media.`, go: { tab: "movimenti", view: "analisi", month: cur } }
      : { id: "pace", tone: "good", score: 60, head: `${fmt(-diff)} DKK sotto il solito`, sub: `Uscite fino al ${day} del mese, contro la tua media.`, go: { tab: "movimenti", view: "analisi", month: cur } });
    let worst = null;
    [...new Set(outs.map((f) => f.category))].forEach((c) => {
      const l = outs.filter((f) => f.category === c), u = past.reduce((a, k) => a + upTo(l, k), 0) / past.length, d = upTo(l, cur) - u;
      if (d > avgOut * 0.02 && (u === 0 || d / u >= 0.25) && (!worst || d > worst.d)) worst = { c, d, ids: inM(l, cur).map((f) => f.id) };
    });
    if (worst) T.push({ id: "cat", tone: "warn", score: 80, head: `${worst.c}: ${fmt(worst.d)} DKK in più`, sub: "È la categoria che si allontana di più dal tuo solito.", go: { tab: "movimenti", ids: worst.ids, label: `${worst.c}, questo mese` } });
  }
  const rate = (ks) => { const i = sum(flows.filter((f) => f.kind === "in" && ks.includes(monthOf(f.date)))), o = sum(outs.filter((f) => ks.includes(monthOf(f.date)))); return i > 0 ? ((i - o) / i) * 100 : null; };
  const lk = past[past.length - 1], r = rate([lk]), a = past.length > 1 ? rate(past.slice(0, -1)) : null;
  if (r !== null && a !== null && Math.abs(r - a) >= 3) T.push({ id: "rate", tone: r > a ? "good" : "warn", score: r > a ? 55 : 70, head: `Risparmio di ${monthName(lk, false)}: ${Math.round(r)}%`, sub: `La media dei mesi prima è ${Math.round(a)}%.`, go: { tab: "movimenti", view: "analisi", month: lk } });
  const months = avgOut > 0 ? (totalAccountBalance(state.accounts) + totalDeposits(state.deposits)) / avgOut : null;
  if (months !== null && months < 3) T.push({ id: "runway", tone: "warn", score: 75, head: `Liquidità per ${months.toFixed(1).replace(".", ",")} mesi`, sub: "Una riserva di almeno 3 mesi di spese copre gli imprevisti.", go: { tab: "patrimonio" } });
  // spese ricorrenti: stessa descrizione in almeno 2 degli ultimi 3 mesi, importo entro il 5%
  const rec = {}, k3 = past.slice(-3);
  outs.filter((f) => k3.includes(monthOf(f.date)) && f.note && !/^(casa|spesa|quota casa)$/i.test(f.category)).forEach((f) => { const k = f.note.toLowerCase().replace(/[^a-zà-ù]+/g, " ").trim().slice(0, 22); if (k.length > 2) (rec[k] = rec[k] || []).push(f); });
  const R = Object.values(rec).filter((g) => new Set(g.map((f) => monthOf(f.date))).size > 1 && Math.max(...g.map((f) => f.amount)) <= Math.min(...g.map((f) => f.amount)) * 1.05);
  if (R.length > 2) T.push({ id: "recurring", tone: "info", score: 45, head: `${R.length} spese fisse, ${fmt(R.reduce((x, g) => x + sum(g) / new Set(g.map((f) => monthOf(f.date))).size, 0))} DKK al mese`, sub: "Tornano ogni mese con lo stesso importo.", go: { tab: "movimenti", ids: R.flat().map((f) => f.id), label: "Spese fisse" } });
  const from = shiftMonth(cur, -11), trips = outs.filter((f) => /viagg|vol[io]/i.test(f.category) && monthOf(f.date) >= from);
  if (trips.length > 1) T.push({ id: "trips", tone: "info", score: 30, head: `Viaggi: ${fmt(sum(trips))} DKK in un anno`, sub: `Circa ${fmt(sum(trips) / 12)} DKK al mese da tenere sul conto Extra.`, go: { tab: "movimenti", ids: trips.map((f) => f.id), label: "Viaggi, ultimi 12 mesi" } });
  return T.sort((x, y) => y.score - x.score);
}
