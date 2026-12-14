import { useState } from "react";

export type Series = { name: string; color: string; data: (number | null)[] };

// Time-series panel body from the mockup: y labels, threshold line, hover crosshair + tooltip,
// and the Series / Mean / Max / Last legend table with click-to-hide.
export default function Chart({ series, times, ymax, unit, thr, thrLabel, fmt }: {
  series: Series[]; times: number[]; ymax: number; unit: string; thr?: number; thrLabel?: string; fmt: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [hid, setHid] = useState<Record<string, boolean>>({});
  const N = times.length;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(ymax * f));
  const x = (i: number) => (N <= 1 ? 0 : (i * 600) / (N - 1));
  const y = (v: number) => 200 - (Math.min(v, ymax) / ymax) * 200;
  const path = (d: (number | null)[]) => {
    let out = "", pen = false;
    d.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      out += `${pen ? " L" : " M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return out.trim();
  };
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
  const xl = N ? [0, 0.25, 0.5, 0.75, 1].map((f) => t(times[Math.round(f * (N - 1))])) : [];
  const stats = (d: (number | null)[]) => {
    const v = d.filter((q): q is number => q != null);
    if (!v.length) return { mean: "—", max: "—", last: "—", lastRaw: 0 };
    return { mean: fmt(v.reduce((a, b) => a + b, 0) / v.length), max: fmt(Math.max(...v)), last: fmt(v[v.length - 1]), lastRaw: v[v.length - 1] };
  };
  const tip = hover == null ? [] : series.filter((s) => !hid[s.name] && s.data[hover] != null)
    .map((s) => ({ name: s.name, color: s.color, raw: s.data[hover] as number })).sort((a, b) => b.raw - a.raw);
  const left = hover == null || N <= 1 ? 0 : (hover / (N - 1)) * 100;

  if (N < 2) return <div className="soon"><b>Collecting samples…</b><span>This chart fills in from live readings while the page is open.</span></div>;

  return (
    <>
      <div style={{ display: "flex", padding: "6px 14px 0 0", height: 214 }}>
        <div style={{ position: "relative", width: 44, flex: "none" }}>
          {ticks.map((tk) => (
            <span key={tk} className="m" style={{ position: "absolute", right: 8, top: `calc(${(1 - tk / ymax) * 100}% - 7px)`, fontSize: 10.5, color: "var(--tx3)" }}>{tk}{unit}</span>
          ))}
        </div>
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (N - 1));
            if (i !== hover) setHover(i);
          }}
          onMouseLeave={() => setHover(null)}>
          <svg width="100%" height="100%" viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
            {ticks.map((tk) => <path key={tk} d={`M0 ${y(tk)} H600`} stroke="#1E2125" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
            {thr != null && <path d={`M0 ${y(thr).toFixed(1)} H600`} stroke="#F2555A" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" opacity=".7" />}
            {series.map((s) => (
              <path key={s.name} d={path(s.data)} fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
                style={{ stroke: s.color, display: hid[s.name] ? "none" : undefined }} />
            ))}
          </svg>
          {thr != null && thrLabel && <span className="m" style={{ position: "absolute", right: 4, top: `calc(${(1 - thr / ymax) * 100}% - 16px)`, fontSize: 10, color: "var(--cr)", opacity: 0.85 }}>{thrLabel}</span>}
          {hover != null && (
            <>
              <div style={{ position: "absolute", top: 0, bottom: 0, left: `${left}%`, width: 1, background: "var(--tx2)", opacity: 0.6, pointerEvents: "none" }} />
              <div style={{ position: "absolute", top: 8, ...(left > 60 ? { right: `calc(${100 - left}% + 12px)` } : { left: `calc(${left}% + 12px)` }), zIndex: 3, minWidth: 180, padding: "10px 12px", border: "1px solid var(--l4)", borderRadius: 4, background: "var(--pop)", boxShadow: "0 10px 28px rgba(0,0,0,.45)", pointerEvents: "none" }}>
                <div className="m" style={{ fontSize: 11, color: "var(--tx3)", marginBottom: 6 }}>{new Date(times[hover]).toUTCString().slice(17, 25)} UTC</div>
                {tip.map((tt) => (
                  <div key={tt.name} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, lineHeight: "20px" }}>
                    <span style={{ width: 8, height: 8, borderRadius: 1, background: tt.color }} />
                    <span>{tt.name}</span>
                    <span className="m" style={{ marginLeft: "auto" }}>{fmt(tt.raw)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="m" style={{ display: "flex", justifyContent: "space-between", padding: "6px 14px 10px 58px", fontSize: 10.5, color: "var(--tx3)" }}>
        {xl.map((l, i) => <span key={i}>{l}</span>)}
      </div>
      <table className="t">
        <thead><tr><th scope="col">Series</th><th scope="col" style={{ textAlign: "right" }}>Mean</th><th scope="col" style={{ textAlign: "right" }}>Max</th><th scope="col" style={{ textAlign: "right" }}>Last</th></tr></thead>
        <tbody>
          {series.map((s) => {
            const st = stats(s.data), off = !!hid[s.name];
            return (
              <tr key={s.name}>
                <th scope="row" style={{ height: 30, fontWeight: 400 }}>
                  <button onClick={() => setHid({ ...hid, [s.name]: !off })} aria-pressed={!off}
                    style={{ font: "inherit", display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", border: 0, background: "transparent", padding: 0, fontSize: 12.5, color: off ? "var(--tx4)" : "var(--tx)" }}>
                    <span style={{ width: 14, height: 2, background: off ? "var(--l7)" : s.color }} />{s.name}
                  </button>
                </th>
                <td className="m" style={{ height: 30, textAlign: "right" }}>{st.mean}</td>
                <td className="m" style={{ height: 30, textAlign: "right" }}>{st.max}</td>
                <td className="m" style={{ height: 30, textAlign: "right", color: thr != null && st.lastRaw >= thr ? "var(--crT)" : "var(--tx)" }}>{st.last}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
