import { zone } from "../api";

// RPM-style dial: 240° sweep, green < 70 %, amber < 85 %, red above. Readout sits under the dial
// so it stays legible at small sizes.
const START = 150;
const SWEEP = 240;

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

const deg = (pct: number) => START + (SWEEP * Math.min(100, Math.max(0, pct))) / 100;

export default function Gauge({ label, pct, detail, size = 150 }: { label: string; pct: number | null; detail?: string; size?: number }) {
  const c = 50;
  const r = 40;
  const z = zone(pct);
  const needle = pct == null ? null : deg(pct);
  const ticks = Array.from({ length: 11 }, (_, i) => i * 10);
  return (
    <div className="gauge" style={{ width: size }}>
      <svg viewBox="0 0 100 86" width={size} height={size * 0.86} role="img" aria-label={`${label} ${pct ?? "n/a"} percent`}>
        <path d={arc(c, c, r, deg(0), deg(70))} className="g-track g-ok" />
        <path d={arc(c, c, r, deg(70), deg(85))} className="g-track g-warn" />
        <path d={arc(c, c, r, deg(85), deg(100))} className="g-track g-bad" />
        {pct != null && pct > 0.5 && <path d={arc(c, c, r, deg(0), deg(pct))} className={`g-val g-${z}`} />}
        {ticks.map((t) => {
          const [x1, y1] = polar(c, c, r - 7, deg(t));
          const [x2, y2] = polar(c, c, r - (t % 50 === 0 ? 12 : 10), deg(t));
          return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} className="g-tick" />;
        })}
        {needle != null && (() => {
          const [x, y] = polar(c, c, r - 4, needle);
          return <line x1={c} y1={c} x2={x} y2={y} className={`g-needle g-${z}`} />;
        })()}
        <circle cx={c} cy={c} r={3.2} className="g-hub" />
      </svg>
      <div className={`g-readout ${pct == null ? "" : "z-" + z}`}>{pct == null ? "—" : `${Math.round(pct)}%`}</div>
      <div className="g-label">{label}</div>
      {detail && <div className="g-detail">{detail}</div>}
    </div>
  );
}
