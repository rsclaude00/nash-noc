import { useState } from "react";
import { nodeColor, type Node, type Pod } from "../api";

const CPU_FULL = 0.5; // cores; a pod at or above this is drawn at the top of the ramp

function ramp(t: number) {
  const st: [number, number[]][] = [[0, [31, 94, 75]], [0.4, [47, 158, 114]], [0.7, [185, 176, 74]], [1, [226, 132, 58]]];
  for (let i = 1; i < st.length; i++) {
    if (t <= st[i][0]) {
      const [a, ca] = st[i - 1], [b, cb] = st[i];
      const f = (t - a) / (b - a);
      return "rgb(" + ca.map((x, j) => Math.round(x + (cb[j] - x) * f)).join(",") + ")";
    }
  }
  return "rgb(226,132,58)";
}

export default function PodMap({ nodes, pods }: { nodes: Node[]; pods: Pod[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const live = pods.filter((p) => p.phase === "Running" || p.phase === "Pending" || p.health === "bad");
  const pick = sel ? live.find((p) => p.namespace + "/" + p.name === sel) : undefined;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", borderTop: "1px solid var(--l1)" }}>
        {nodes.map((n, gi) => {
          const mine = live.filter((p) => p.node === n.name);
          return (
            <div key={n.name} style={{ padding: "12px 14px 14px", borderRight: gi < nodes.length - 1 ? "1px solid var(--l1)" : undefined }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: nodeColor(nodes, n.name) }} />
                <a href={`#/nodes/${n.name}`} style={{ fontWeight: 500, color: "var(--tx)" }}>{n.name}</a>
                <span className="m" style={{ marginLeft: "auto", color: "var(--tx2)", fontSize: 11 }}>{n.cpu_pct == null ? "—" : `${Math.round(n.cpu_pct)}%`}</span>
              </div>
              <div className="m" style={{ fontSize: 10.5, color: "var(--tx3)", margin: "2px 0 12px" }}>{n.ip} · {mine.length} pods</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 2px", paddingLeft: 2 }}>
                {mine.map((p) => {
                  const id = p.namespace + "/" + p.name, on = sel === id;
                  const fill = p.health === "bad" ? "var(--cr)" : p.health === "warn" ? "var(--wa)" : p.cpu == null ? "var(--trk)" : ramp(Math.min(1, p.cpu / CPU_FULL));
                  return (
                    <button key={id} aria-label={`${p.name} in ${p.namespace}, ${p.status}`}
                      onMouseEnter={() => setSel(id)} onFocus={() => setSel(id)} onClick={() => setSel(id)}
                      style={{ width: 30, height: 26, border: 0, padding: 0, cursor: "pointer", clipPath: "polygon(25% 6%,75% 6%,100% 50%,75% 94%,25% 94%,0 50%)", transition: "filter .15s,transform .15s", background: fill, filter: on ? "brightness(1.35)" : undefined, transform: on ? "scale(1.08)" : undefined }} />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, padding: "10px 14px", borderTop: "1px solid var(--l1)", marginTop: "auto", fontSize: 12 }}>
        {pick ? (
          <span className="m" style={{ fontSize: 11.5, color: pick.health === "ok" ? "var(--tx)" : "var(--crT)" }}>
            {pick.name}  ·  {pick.namespace}  ·  {pick.node}  ·  CPU {pick.cpu == null ? "n/a" : `${Math.round(pick.cpu * 1000)}m`}  ·  {pick.status}{pick.restarts ? `, ${pick.restarts} restarts` : ""}
          </span>
        ) : <span style={{ color: "var(--tx3)" }}>Hover a pod for details</span>}
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, color: "var(--tx3)", fontSize: 11 }}>
          <span className="m">0m</span>
          <span style={{ width: 120, height: 6, borderRadius: 1, background: "linear-gradient(90deg,rgb(31,94,75),rgb(47,158,114),rgb(185,176,74),rgb(226,132,58))" }} />
          <span className="m">500m+</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, marginLeft: 6 }}><span style={{ width: 8, height: 8, background: "var(--cr)" }} />failing</span>
        </div>
      </div>
    </>
  );
}
