// Pezzi comuni dell'interfaccia: icone, fogli, campi.
import { fmt, catColor } from "./logic.js";
const { useState, useEffect, useRef } = React;

const P = {
  home: "M3 10.5 12 3l9 7.5M5 9v12h14V9M10 21v-6h4v6", list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01", wealth: "M3 21h18M6 21V11M10 21V11M14 21V11M18 21V11M4 8l8-5 8 5z",
  plan: "M5 4.5h14A1.5 1.5 0 0 1 20.500 6v13.500A1.500 1.500 0 0 1 19 21H5a1.500 1.500 0 0 1-1.500-1.500V6A1.500 1.500 0 0 1 5 4.500zM3.500 9.500h17M8 2.500v4M16 2.500v4M8.500 15l2.500 2.500 4.500-4.500",
  coach: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v4M17 18h4", gear: "M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5", plus: "M12 5v14M5 12h14", x: "M18 6 6 18M6 6l12 12", next: "M9 5l7 7-7 7", prev: "M15 5l-7 7 7 7",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20.500 20.500 16 16", filter: "M4 6h16M7 12h10M10 18h4", upload: "M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4", trash: "M4 6h16M18 6l-1 15H7L6 6M9 6V3h6v3M10 11v5M14 11v5",
  send: "M12 20V5M5 12l7-7 7 7", stop: "M7 7h10v10H7z", check: "M5 12.500l4.500 4.500L19 7.500", swap: "M4 8h15l-4-4M20 16H5l4 4", edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  casa: "M3 10.500 12 3l9 7.500M5 9v12h14V9", spesa: "M4 8h16l-1.500 12h-13zM8.500 8l2-5M15.500 8l-2-5M9 12v4M15 12v4", cibo: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.500 1-4 4-4 8h4", treno: "M7 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 11h14M8.500 14h.01M15.500 14h.01M8 17l-2 4M16 17l2 4",
  viaggi: "M21 4c-1.500-1.500-3.500-.500-5 1l-3 3-8.500-2.500L3 7l7 4-3.500 3.500-2.500-.500L3 15l3.500 2.500L9 21l1-1-.500-2.500L13 14l4 7 1.500-1.500L16 11l3-3c1.500-1.500 3-2.500 2-4z", svago: "M4 5h16v14H4zM10 9l5 3-5 3z", salute: "M12 20S4 15 4 9a4 4 0 0 1 8-1.500A4 4 0 0 1 20 9c0 6-8 11-8 11z", utenze: "M13 2 5 13.500h6L10 22l9-12h-6.500z",
  shopping: "M12 8a2.500 2.500 0 1 0-2.500-2.500M12 8 3 16.500h18z", ripeti: "M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5", lavoro: "M3 8h18v12H3zM8 8V4h8v4M3 13h18", dono: "M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C9 7 7 6 7 4.500S10 2 12 7c2-5 5-4 5-2.500S15 7 12 7z", rimborso: "M9 6 4 11l5 5M4 11h11a5 5 0 0 1 0 10h-3", cresce: "M3 17l6-6 4 4 8-9M15 6h6v6", persone: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .800 3.500 2.500 3.500 5.500", sport: "M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12", punto: "M12 8v5M12 16.500h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
};
export const Icon = ({ name, size = 22, w = 1.8 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name] || P.punto} /></svg>;

const CAT = [[/casa|affitto|mutuo/i, "casa"], [/^spesa|supermerc/i, "spesa"], [/cibo|ristor|cena|bar/i, "cibo"], [/trasport|auto|benzina/i, "treno"], [/vol[io]|viagg|vacanz/i, "viaggi"], [/svago|tempo libero|hobby/i, "svago"], [/salute|medic|farmac/i, "salute"], [/utenz|bollett/i, "utenze"], [/shopping|vestit/i, "shopping"], [/abbonament/i, "ripeti"], [/stipendio|salario/i, "lavoro"], [/bonus|premio|regal/i, "dono"], [/rimborso/i, "rimborso"], [/interess/i, "cresce"], [/quota/i, "persone"], [/sport|palestra/i, "sport"], [/trasfer/i, "swap"]];
export const CatIcon = ({ cat }) => { const f = CAT.find(([re]) => re.test(cat || "")); return <span className="cat-ico" style={{ "--c": catColor(cat || "?") }}><Icon name={f ? f[1] : "punto"} size={19} /></span>; };

export const Money = ({ v, sign, unit = true }) => <span className="money">{sign && v > 0 ? "+" : v < 0 ? "−" : ""}{fmt(Math.abs(v))}{unit && <small> DKK</small>}</span>;

export function Sheet({ title, onClose, children, tall }) {
  const ref = useRef(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement, key = (e) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", key);
    document.body.classList.add("locked");
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus();
    return () => { document.removeEventListener("keydown", key); if (!document.querySelector(".sheet")) document.body.classList.remove("locked"); if (before && before.focus) before.focus({ preventScroll: true }); };
  }, []);
  return (
    <div className="scrim" onClick={onClose}>
      <div className={"sheet" + (tall ? " tall" : "")} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2>{title}</h2><button className="ico" onClick={onClose} aria-label="Chiudi"><Icon name="x" /></button></div>
        {children}
      </div>
    </div>
  );
}

export const Seg = ({ value, options, onChange, label }) => <div className="seg" role="group" aria-label={label}>{options.map(([k, l]) => <button type="button" key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>;
export const Field = ({ label, note, children }) => <label className="field"><span>{label}</span>{children}{note && <small>{note}</small>}</label>;
export const Switch = ({ label, note, on, onChange }) => <label className="switch"><span>{label}{note && <small>{note}</small>}</span><input type="checkbox" role="switch" checked={!!on} onChange={(e) => onChange(e.target.checked)} /></label>;
export const numText = (n) => (n === undefined || n === null || n === "" ? "" : String(Math.round(n * 100) / 100).replace(".", ","));
