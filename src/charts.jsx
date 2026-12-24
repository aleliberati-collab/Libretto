// Grafici di Libretto: un asse solo, griglia leggera, valori scritti dove servono, lettura al tocco e da tastiera.
import { fmt, monthOf, monthName, dateLabel, shiftMonth, localISO, fmtSigned } from "./logic.js";
const { useState, useEffect, useRef, useId } = React;

export function useWidth(min = 220) {
  const ref = useRef(null), [w, setW] = useState(0);
  useEffect(() => { const ro = new ResizeObserver((e) => setW(Math.max(min, Math.round(e[0].contentRect.width)))); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  return [ref, w];
}
// tacche tonde: 1, 2, 2,5 o 5 per una potenza di dieci
export function ticks(lo, hi, n = 3) {
  const raw = (hi - lo || Math.abs(hi) || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((k) => k * p >= raw) * p, out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
export const short = (v) => (Math.abs(v) >= 1000 ? `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(v / 1000)}k` : fmt(v));
// curva monotona: morbida, passa da tutti i punti e non inventa massimi o minimi
function curve(P) {
  const n = P.length;
  if (n < 3) return P.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join("");
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0] || 1));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  let s = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const h = (P[i + 1][0] - P[i][0]) / 3; s += `C${(P[i][0] + h).toFixed(1)} ${(P[i][1] + m[i] * h).toFixed(1)} ${(P[i + 1][0] - h).toFixed(1)} ${(P[i + 1][1] - m[i + 1] * h).toFixed(1)} ${P[i + 1][0].toFixed(1)} ${P[i + 1][1].toFixed(1)}`; }
  return s;
}
const time = (d) => new Date(d + "T12:00:00").getTime();

export const RANGES = [["1m", "1 mese", 31], ["3m", "3 mesi", 92], ["6m", "6 mesi", 183], ["tutto", "Tutto", 36500]];
export function inRange(history, range) {
  const n = new Date(), cut = localISO(new Date(n.getFullYear(), n.getMonth(), n.getDate() - RANGES.find((r) => r[0] === range)[2]));
  const p = history.filter((x) => x.date >= cut);
  return p.length > 1 ? p : history.slice(-2);
}

// ---------- andamento del patrimonio ----------
export function WealthChart({ points, height = 210, sel, onSel, edge = 0 }) {
  const [box, w] = useWidth(), id = useId().replace(/:/g, "");
  const ok = points.length > 1, padR = 52 + edge, top = 14, bot = 28, L = 0;
  let body = null;
  if (ok && w) {
    const vs = points.map((p) => p.value), lo0 = Math.min(...vs), hi0 = Math.max(...vs), gap = (hi0 - lo0) * 0.12 || hi0 * 0.02 || 1;
    const T = ticks(lo0 - gap, hi0 + gap, 3), lo = lo0 - gap, hi = hi0 + gap, t0 = time(points[0].date), t1 = time(points[points.length - 1].date);
    const X = (p) => L + ((time(p.date) - t0) / (t1 - t0 || 1)) * (w - L - padR), Y = (v) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bot);
    const P = points.map((p) => [X(p), Y(p.value)]), line = curve(P), i = sel === null ? points.length - 1 : Math.min(sel, points.length - 1), at = P[i];
    // etichette sul tempo: inizio dei mesi, oppure date se il periodo è breve
    const long = (t1 - t0) / 864e5 > 45, xs = [];
    if (long) { for (let k = shiftMonth(monthOf(points[0].date), 1); k <= monthOf(points[points.length - 1].date); k = shiftMonth(k, 1)) xs.push([L + ((time(k + "-01") - t0) / (t1 - t0)) * (w - L - padR), monthName(k, false).slice(0, 3)]); }
    else [0, 0.5, 1].forEach((f) => { const d = new Date(t0 + f * (t1 - t0)); xs.push([L + f * (w - L - padR), `${d.getDate()} ${monthName(monthOf(localISO(d)), false).slice(0, 3)}`]); });
    const every = Math.ceil(xs.length / Math.max(2, Math.floor((w - padR) / 52)));
    const pick = (e) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; let b = 0; P.forEach((p, j) => { if (Math.abs(p[0] - x) < Math.abs(P[b][0] - x)) b = j; }); onSel(b); };
    const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); onSel(Math.max(0, Math.min(points.length - 1, i + d))); } if (e.key === "Escape") onSel(null); };
    body = (
      <svg width={w} height={height} role="img" tabIndex={0} aria-label={`Patrimonio: da ${fmt(vs[0])} del ${dateLabel(points[0].date)} a ${fmt(vs[vs.length - 1])} DKK. Usa le frecce per leggere i punti.`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => onSel(null)} onKeyDown={key} onBlur={() => onSel(null)}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="wash0" /><stop offset="1" className="wash1" /></linearGradient></defs>
        {T.map((v) => <g key={v}><line className="grid" x1={L} x2={w - padR + 6} y1={Y(v)} y2={Y(v)} /><text className="tick" x={w - edge} y={Y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
        {xs.map((x, j) => (j % every ? null : <text key={j} className="tick" x={Math.max(16, x[0])} y={height - 6} textAnchor={!long && j === 2 ? "end" : "middle"}>{x[1]}</text>))}
        <path d={`${line}L${P[P.length - 1][0]} ${height - bot}L${P[0][0]} ${height - bot}Z`} fill={`url(#${id})`} />
        <path className="ln" d={line} />
        {sel !== null && <line className="cross" x1={at[0]} x2={at[0]} y1={top - 8} y2={height - bot} />}
        <circle className="dot" cx={at[0]} cy={at[1]} r="6" />
      </svg>
    );
  }
  return <div className="chart" ref={box} style={{ minHeight: ok ? height : 0 }}>{body}{!ok && <p className="note">Il grafico parte dalla seconda rilevazione: ogni giorno in cui apri Libretto vale un punto.</p>}</div>;
}

// ---------- ritmo di spesa: il mese giorno per giorno contro il tuo solito ----------
export function PaceChart({ outs, mk, today }) {
  const [box, w] = useWidth(), [sel, setSel] = useState(null), H = 196, top = 22, bot = 26;
  const days = new Date(+mk.slice(0, 4), +mk.slice(5), 0).getDate(), now = monthOf(today), end = mk === now ? +today.slice(8) : days;
  const cum = (k) => { const a = Array(32).fill(0); outs.forEach((f) => { if (monthOf(f.date) === k) a[+f.date.slice(8)] += f.amount; }); for (let i = 1; i < 32; i++) a[i] += a[i - 1]; return a; };
  const past = [...new Set(outs.map((f) => monthOf(f.date)))].filter((k) => k < now && k !== mk).sort().slice(-6).map(cum);
  const me = cum(mk), avg = Array.from({ length: 32 }, (_, d) => (past.length ? past.reduce((a, c) => a + c[d], 0) / past.length : 0));
  const hi = Math.max(me[end], past.length ? avg[days] : 0, 1) * 1.06, T = ticks(0, hi, 3), i = sel === null ? end : sel, padR = 40;
  const X = (d) => ((d - 1) / (days - 1)) * (w - padR - 8) + 4, Y = (v) => top + (1 - v / hi) * (H - top - bot);
  const path = (a, n) => { let s = `M${X(1)} ${Y(a[1])}`; for (let d = 2; d <= n; d++) s += `L${X(d).toFixed(1)} ${Y(a[d]).toFixed(1)}`; return s; };
  const pick = (e) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setSel(Math.max(1, Math.min(days, Math.round(1 + ((x - 4) / (w - padR - 8)) * (days - 1))))); };
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setSel(Math.max(1, Math.min(days, i + d))); } if (e.key === "Escape") setSel(null); };
  const diff = me[Math.min(i, end)] - avg[Math.min(i, end)];
  return (
    <div className="pace">
      <div className="keys"><span><i className="k out" />{monthName(mk, false)} <b>{i <= end ? fmt(me[i]) : "–"}</b></span>{past.length > 0 && <span><i className="k dash" />di solito <b>{fmt(avg[i])}</b></span>}{(sel !== null || mk === now) && <span className="when">al {i}</span>}</div>
      <div className="chart" ref={box} style={{ minHeight: H }}>
        {w > 0 && <svg width={w} height={H} role="img" tabIndex={0} aria-label={`Uscite cumulate di ${monthName(mk)}: ${fmt(me[end])} DKK${past.length ? `, ${fmt(Math.abs(diff))} ${diff > 0 ? "sopra" : "sotto"} la media` : ""}. Usa le frecce per leggere i giorni.`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setSel(null)} onKeyDown={key} onBlur={() => setSel(null)}>
          {T.map((v) => <g key={v}><line className={v ? "grid" : "base"} x1="0" x2={w - padR} y1={Y(v)} y2={Y(v)} /><text className="tick" x={w} y={Y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
          {[1, 10, 20, days].map((d) => <text key={d} className="tick" x={X(d)} y={H - 5} textAnchor={d === 1 ? "start" : d === days ? "end" : "middle"}>{d}</text>)}
          <path className="wash out" d={`${path(me, end)}L${X(end)} ${Y(0)}L${X(1)} ${Y(0)}Z`} />
          {past.length > 0 && <path className="ref" d={path(avg, days)} />}
          <path className="ln out" d={path(me, end)} />
          {sel !== null && <line className="cross" x1={X(i)} x2={X(i)} y1={top - 10} y2={Y(0)} />}
          {past.length > 0 && sel !== null && <circle className="dot ref" cx={X(i)} cy={Y(avg[i])} r="4.500" />}
          {i <= end && <circle className="dot out" cx={X(i)} cy={Y(me[i])} r="5.500" />}
        </svg>}
      </div>
    </div>
  );
}

// ---------- colonne per mese: anche selettore. Con valori sotto zero la linea di base sta in mezzo ----------
export function Columns({ data, sel, onSel, tone = "out", mean, signed, height = 200, name }) {
  const [box, w] = useWidth(), top = 24, bot = 26, padR = 40;
  const vs = data.map((d) => d.v), hi0 = Math.max(...vs, mean || 0, 0), lo0 = Math.min(...vs, 0), hi = hi0 || (lo0 ? 0 : 1), T = ticks(lo0, hi, lo0 < 0 && hi > 0 ? 4 : 3);
  const Y = (v) => top + (1 - (v - lo0) / (hi - lo0)) * (height - top - bot - (lo0 < 0 ? 16 : 0)), slot = (w - padR) / data.length, bw = Math.min(30, slot * 0.58);
  const bar = (x, v) => { const a = Y(0), b = Y(v), h = Math.abs(a - b), r = Math.min(4, h), s = v < 0 ? 1 : -1; return `M${x} ${a}V${b - s * r}Q${x} ${b} ${x + r} ${b}H${x + bw - r}Q${x + bw} ${b} ${x + bw} ${b - s * r}V${a}Z`; };
  return (
    <div className="chart" ref={box} style={{ minHeight: height }}>
      {w > 0 && <svg width={w} height={height} role="group" aria-label={name}>
        {T.map((v) => <g key={v}><line className={v ? "grid" : "base"} x1="0" x2={w - padR} y1={Y(v)} y2={Y(v)} /><text className="tick" x={w} y={Y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
        {data.map((d, i) => {
          const x = i * slot + (slot - bw) / 2, on = d.k === sel, act = () => onSel && onSel(d.k);
          return <g key={d.k} className={"col " + (signed ? (d.v < 0 ? "neg" : "in") : tone) + (on ? " on" : "")} role="button" tabIndex={0} aria-pressed={on} aria-label={`${monthName(d.k)}: ${signed ? fmtSigned(d.v) : fmt(d.v)} DKK`} onClick={act} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }}>
            <rect className="hit" x={i * slot} y="0" width={slot} height={height} />
            {Math.abs(d.v) > 0 && <path d={bar(x, d.v)} />}
            {on && <text className="val" x={Math.max(24, x + bw / 2)} y={d.v < 0 ? Y(d.v) + 16 : Y(d.v) - 8} textAnchor="middle">{signed ? fmtSigned(d.v) : fmt(d.v)}</text>}
            <text className={"tick" + (on ? " on" : "")} x={x + bw / 2} y={height - 5} textAnchor="middle">{monthName(d.k, false).slice(0, 3)}</text>
          </g>;
        })}
        {mean > 0 && <line className="ref" x1="0" x2={w - padR} y1={Y(mean)} y2={Y(mean)} />}
      </svg>}
    </div>
  );
}

// ---------- parti di un intero: anello con le voci accanto; tocca una voce per leggerla al centro ----------
export function Ring({ parts, total, label }) {
  const [sel, setSel] = useState(null), R = 74, r = 52, C = 90, gap = 2 / R;
  let a = -Math.PI / 2;
  const arcs = parts.map((p) => {
    const span = (p.v / total) * Math.PI * 2, g = parts.length > 1 ? Math.min(gap, span * 0.4) : 0, s = a + g / 2, e = a + Math.min(span, 6.2831) - g / 2; a += span;
    const pt = (q, t) => `${(C + q * Math.cos(t)).toFixed(2)} ${(C + q * Math.sin(t)).toFixed(2)}`, big = e - s > Math.PI ? 1 : 0;
    return { ...p, d: `M${pt(R, s)}A${R} ${R} 0 ${big} 1 ${pt(R, e)}L${pt(r, e)}A${r} ${r} 0 ${big} 0 ${pt(r, s)}Z` };
  });
  const cur = parts.find((p) => p.k === sel), pc = (v) => (v / total < 0.01 ? "<1%" : `${Math.round((v / total) * 100)}%`);
  return (
    <div className="ring">
      <svg viewBox="0 0 180 180" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${pc(p.v)}`).join(", ")}`}>
        {arcs.map((p) => <path key={p.k} d={p.d} style={{ fill: p.c }} className={sel && sel !== p.k ? "dim" : ""} onPointerEnter={(e) => e.pointerType === "mouse" && setSel(p.k)} onPointerLeave={(e) => e.pointerType === "mouse" && setSel(null)} onClick={() => setSel(sel === p.k ? null : p.k)} />)}
        <text x="90" y="88" textAnchor="middle" className="ring-n">{cur ? pc(cur.v) : short(total)}</text><text x="90" y="107" textAnchor="middle" className="ring-l">{cur ? cur.label : "DKK"}</text>
      </svg>
      <div className="rows">{parts.map((p) => <button type="button" key={p.k} aria-pressed={sel === p.k} onClick={() => setSel(sel === p.k ? null : p.k)}><i style={{ background: p.c }} /><span>{p.label}</span><b>{fmt(p.v)}</b><small>{pc(p.v)}</small></button>)}</div>
    </div>
  );
}
