import { useEffect, useState, type ReactNode } from "react";

// The v4/v5 instrument gauge: 240° dial, zone arcs, ticks, sweeping needle, value + status inside.
export default function Gauge({ label, value, max = 100, warn = 70, crit = 85, fmt, maxLabel, midLabel }: {
  label: string; value: number | null; max?: number; warn?: number; crit?: number;
  fmt?: (v: number) => string; maxLabel?: string; midLabel?: string;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 80);
    return () => clearTimeout(t);
  }, []);
  const p = value == null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  const shown = ready ? p : 0;
  const ang = (q: number) => ((210 - 2.4 * q) * Math.PI) / 180;
  const P = (q: number, r: number) => `${(100 + r * Math.cos(ang(q))).toFixed(1)} ${(100 - r * Math.sin(ang(q))).toFixed(1)}`;
  const arc = (a: number, b: number, r: number) => `M ${P(a, r)} A ${r} ${r} 0 ${2.4 * (b - a) > 180 ? 1 : 0} 1 ${P(b, r)}`;
  let minor = "", major = "";
  for (let i = 0; i <= 50; i++) {
    const q = i * 2;
    if (i % 5 === 0) major += `M ${P(q, 80)} L ${P(q, 71)} `;
    else minor += `M ${P(q, 80)} L ${P(q, 76)} `;
  }
  const color = value == null ? "var(--tx4)" : p >= crit ? "var(--cr)" : p >= warn ? "var(--wa)" : "var(--ok)";
  const status = value == null ? "NO DATA" : p >= crit ? "CRITICAL" : p >= warn ? "ELEVATED" : "NOMINAL";
  const pos = (q: number) => {
    const a = ang(q);
    return [(100 + 60 * Math.cos(a)).toFixed(1), (100 - 60 * Math.sin(a) + 3).toFixed(1)];
  };
  const p0 = pos(0), p1 = pos(100);
  const val = value == null ? "—" : fmt ? fmt(value) : `${Math.round(value)}%`;
  return (
    <>
      <svg width="100%" viewBox="0 0 200 150" style={{ maxWidth: 196 }} role="img" aria-label={`${label} ${val}, ${status.toLowerCase()}`}>
        <path d={arc(0, warn, 88)} stroke="#3FCB86" strokeWidth="2" fill="none" opacity="0.4" />
        <path d={arc(warn, crit, 88)} stroke="#F2B33D" strokeWidth="2" fill="none" opacity="0.55" />
        <path d={arc(crit, 100, 88)} stroke="#F2555A" strokeWidth="2" fill="none" opacity="0.7" />
        <path d={minor} stroke="#2E3237" strokeWidth="1" fill="none" />
        <path d={major} stroke="#5E646D" strokeWidth="1.5" fill="none" />
        <path d={arc(0, 100, 93)} stroke="#1E2125" strokeWidth="4" fill="none" />
        <path d={arc(0, 100, 93)} pathLength={100} strokeWidth="4" fill="none"
          style={{ stroke: color, strokeDasharray: `${Math.max(0.01, shown).toFixed(2)} 100`, transition: "stroke-dasharray 1.2s cubic-bezier(.2,.8,.2,1)" }} />
        <text x={p0[0]} y={p0[1]} fill="#7F8690" fontSize="9" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">0</text>
        <text x="100" y="22" fill="#7F8690" fontSize="9" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">{midLabel ?? "50"}</text>
        <text x={p1[0]} y={p1[1]} fill="#7F8690" fontSize="9" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">{maxLabel ?? "100"}</text>
        <g style={{ transformOrigin: "100px 100px", transform: `rotate(${(-120 + 2.4 * shown).toFixed(1)}deg)`, transition: "transform 1.2s cubic-bezier(.3,1.25,.4,1)" }}>
          <line x1="100" y1="112" x2="100" y2="30" stroke="#F2F3F5" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <circle cx="100" cy="100" r="5" fill="#15171A" stroke="#F2F3F5" strokeWidth="1.6" />
        <text x="100" y="134" fill="#F2F3F5" fontSize="20" fontWeight="300" textAnchor="middle" fontFamily="IBM Plex Sans, sans-serif">{val}</text>
        <text x="100" y="147" style={{ fill: color }} fontSize="8.5" letterSpacing="1.2" textAnchor="middle" fontFamily="IBM Plex Sans, sans-serif">{status}</text>
      </svg>
      <div style={{ fontSize: 12, color: "var(--tx2)", marginTop: -2, textAlign: "center" }}>{label}</div>
    </>
  );
}

export function GaugeGrid({ items }: { items: { key: string; node: ReactNode }[] }) {
  const cols = items.length >= 4 ? 2 : items.length;
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, flex: 1 }}>
      {items.map((it, i) => (
        <div key={it.key} style={{
          display: "flex", flexDirection: "column", alignItems: "center", padding: "12px 10px 14px",
          borderRight: cols === 2 && i % 2 === 0 ? "1px solid var(--l1)" : cols > 2 && i < items.length - 1 ? "1px solid var(--l1)" : undefined,
          borderBottom: cols === 2 && i < items.length - 2 ? "1px solid var(--l1)" : undefined,
        }}>
          {it.node}
        </div>
      ))}
    </div>
  );
}
