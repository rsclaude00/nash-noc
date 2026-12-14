import { useState, type CSSProperties, type ReactNode } from "react";

export function Panel({ title, note, right, style, children, label }: {
  title: ReactNode; note?: ReactNode; right?: ReactNode; style?: CSSProperties; children: ReactNode; label?: string;
}) {
  return (
    <section className="pn" aria-label={label ?? (typeof title === "string" ? title : undefined)} style={style}>
      <div className="ph">
        <span className="pt">{title}</span>
        {note != null && <span style={{ fontSize: 11.5, color: "var(--tx3)", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{note}</span>}
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, paddingRight: 6, fontSize: 12 }}>{right}</span>
      </div>
      {children}
    </section>
  );
}

const ROWS_KEY = "nash-noc-rows";
function loadClosed(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(ROWS_KEY) || "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

// Grafana-style collapsible row ("rh" in the mockup). Open/closed is remembered per browser.
export function Row({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => !loadClosed()[id]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const c = loadClosed();
      if (next) delete c[id];
      else c[id] = true;
      localStorage.setItem(ROWS_KEY, JSON.stringify(c));
    } catch {
      /* not persisted */
    }
  };
  return (
    <>
      <button className="rh" onClick={toggle} aria-expanded={open}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#9CA3AD" strokeWidth="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        {title}
        {note && <span style={{ fontWeight: 400, color: "var(--tx3)", fontSize: 12 }}>{note}</span>}
      </button>
      {open && children}
    </>
  );
}

export function Soon({ what, when }: { what: string; when: string }) {
  return (
    <div className="soon">
      <b>{what}</b>
      <span>Arrives with {when}. Nothing here is simulated.</span>
    </div>
  );
}

export function Spark({ values, color, height = 44 }: { values: (number | null)[]; color: string; height?: number }) {
  const v = values.filter((x): x is number => x != null);
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v);
  const span = hi - lo || 1;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * 200).toFixed(1)},${(height - 4 - ((x - lo) / span) * (height - 14)).toFixed(1)}`);
  return (
    <svg width="100%" height={height} viewBox={`0 0 200 ${height}`} preserveAspectRatio="none" aria-hidden="true" style={{ position: "absolute", left: 0, bottom: 0 }}>
      <path d={`M${pts.join(" L")} L200,${height} L0,${height} Z`} style={{ fill: color }} opacity="0.10" />
      <path d={`M${pts.join(" L")}`} fill="none" style={{ stroke: color }} strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.8" />
    </svg>
  );
}
