import { useState, type ReactNode } from "react";
import { age, bytes, copy, hms, nodeColor, shortDays, SOURCE_COLORS, type Change, type ForecastRow, type Health, type Incident, type KEvent, type Node, type Pod, type Service } from "../api";

const STATUS: Record<Health, string> = { ok: "Healthy", warn: "Degraded", bad: "Down", idle: "No pods" };

export function Chip({ h, children }: { h: Health | "mute"; children: ReactNode }) {
  return <span className={`chip ${h}`}>{children}</span>;
}

export function CopyIP({ ip }: { ip: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copyb m" title="Copy" onClick={() => { copy(ip); setDone(true); setTimeout(() => setDone(false), 1200); }}>
      {done ? "copied" : ip}
    </button>
  );
}

export function NodeTag({ nodes, name }: { nodes: Node[]; name: string }) {
  return (
    <a href={`#/nodes/${name}`} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--tx)" }}>
      <span style={{ width: 8, height: 8, borderRadius: 2, background: nodeColor(nodes, name) }} />{name}
    </a>
  );
}

export function ServicesTable({ services, nodes, limit }: { services: Service[]; nodes: Node[]; limit?: number }) {
  const rows = limit ? services.slice(0, limit) : services;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="t" style={{ minWidth: 860 }}>
        <thead><tr>
          <th scope="col">Service</th><th scope="col">Status</th><th scope="col">Endpoint</th><th scope="col">ClusterIP</th>
          <th scope="col">Node</th><th scope="col">Ready</th><th scope="col">Ports</th>
        </tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.namespace + "/" + s.name}>
              <th scope="row" style={{ fontWeight: 500 }}>
                <span style={{ color: "var(--tx0)" }}>{s.name}</span>
                <div className="m" style={{ fontSize: 10.5, fontWeight: 400, color: "var(--tx3)" }}>{s.namespace} · {s.type}</div>
              </th>
              <td><Chip h={s.health}>{STATUS[s.health]}</Chip></td>
              <td className="m" style={{ fontSize: 12 }}>
                {s.hostnames.length ? s.hostnames.map((h) => <div key={h}><a href={`https://${h}`} target="_blank" rel="noreferrer">{h}</a></div>) : <span style={{ color: "var(--tx4)" }}>internal</span>}
                {s.lb_ips.length > 0 && <div style={{ color: "var(--tx3)", fontSize: 11 }}>LB {s.lb_ips.join(", ")}</div>}
              </td>
              <td>{s.cluster_ip === "headless" ? <span style={{ color: "var(--tx3)" }}>headless</span> : <CopyIP ip={s.cluster_ip} />}</td>
              <td style={{ whiteSpace: "normal" }}>{s.nodes.length ? s.nodes.map((n) => <div key={n}><NodeTag nodes={nodes} name={n} /></div>) : <span style={{ color: "var(--tx4)" }}>—</span>}</td>
              <td className="m" style={{ fontSize: 12 }}>{s.has_selector ? `${s.endpoints_ready}/${s.endpoints_total}` : <span style={{ color: "var(--tx3)" }}>external</span>}</td>
              <td className="m" style={{ fontSize: 11.5, color: "var(--tx2)", whiteSpace: "normal" }}>{s.ports.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PSTAT: Record<Health, Health> = { ok: "ok", warn: "warn", bad: "bad", idle: "idle" };

export function PodsTable({ pods, nodes, showNode = true }: { pods: Pod[]; nodes: Node[]; showNode?: boolean }) {
  if (!pods.length) return <div className="soon"><b>No pods</b></div>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="t" style={{ minWidth: 820 }}>
        <thead><tr>
          <th scope="col">Pod</th><th scope="col">Status</th><th scope="col">Ready</th><th scope="col">Restarts</th>
          {showNode && <th scope="col">Node</th>}<th scope="col">Pod IP</th><th scope="col">CPU</th><th scope="col">Age</th>
        </tr></thead>
        <tbody>
          {pods.map((p) => (
            <tr key={p.namespace + "/" + p.name}>
              <th scope="row" style={{ fontWeight: 500 }}>
                <span style={{ color: "var(--tx0)" }}>{p.name}</span>
                <div className="m" style={{ fontSize: 10.5, fontWeight: 400, color: "var(--tx3)" }}>{p.namespace}{p.owner ? ` · ${p.owner}` : ""}</div>
              </th>
              <td><Chip h={PSTAT[p.health]}>{p.status}</Chip></td>
              <td className="m">{p.ready}/{p.containers}</td>
              <td className="m" style={{ color: p.restarts > 5 ? "var(--waT)" : undefined }}>{p.restarts}</td>
              {showNode && <td>{p.node ? <NodeTag nodes={nodes} name={p.node} /> : "—"}</td>}
              <td>{p.ip ? <CopyIP ip={p.ip} /> : "—"}</td>
              <td className="m" style={{ fontSize: 12 }}>{p.cpu == null ? "—" : `${Math.round(p.cpu * 1000)}m`}</td>
              <td className="m">{age(p.created)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


// Unified incident table: Alertmanager incidents first, then unhealthy pods that no alert covers.
export function IncidentTable({ incidents, pods, linked }: { incidents: Incident[]; pods: Pod[]; linked: boolean }) {
  const covered = new Set(incidents.flatMap((i) => i.targets));
  const extra = pods.filter((p) => !covered.has(p.name));
  if (!incidents.length && !extra.length) {
    return <div className="soon"><b>No active incidents</b><span>{linked ? "Alertmanager is quiet and every workload is healthy." : "Every workload is healthy."}</span></div>;
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="t" style={{ minWidth: 780 }}>
        <thead><tr>
          <th scope="col" style={{ width: "12%" }}>Status</th><th scope="col" style={{ width: "9%" }}>Urgency</th>
          <th scope="col" style={{ width: "47%" }}>Incident</th><th scope="col" style={{ width: "14%" }}>Source</th><th scope="col" style={{ width: "18%" }}>Open for</th>
        </tr></thead>
        <tbody>
          {incidents.map((i) => {
            const crit = i.severity === "critical";
            return (
              <tr key={i.id}>
                <td><Chip h={i.state === "Silenced" ? "mute" : crit ? "bad" : "warn"}>{i.state}</Chip></td>
                <td style={{ color: crit ? "var(--crT)" : "var(--tx2)" }}>{crit ? "High" : "Low"}</td>
                <th scope="row" style={{ fontWeight: 400, whiteSpace: "normal", paddingTop: 8, paddingBottom: 8 }}>
                  <span style={{ color: "var(--tx0)" }}>{i.summary}</span>
                  <div style={{ fontSize: 11.5, color: "var(--tx3)", marginTop: 2 }}>
                    <span className="m">{i.alertname}</span> · {i.scope} · {i.count} alert{i.count > 1 ? "s" : ""}
                    {i.targets.length > 0 && <> · <span className="m">{i.targets.join(", ")}</span></>}
                    {i.runbook && <> · <a href={i.runbook} target="_blank" rel="noreferrer">runbook</a></>}
                  </div>
                </th>
                <td className="m" style={{ fontSize: 12, color: "var(--tx2)" }}>Alertmanager</td>
                <td className="m">{i.started ? hms(i.started) : "—"}</td>
              </tr>
            );
          })}
          {extra.map((p) => (
            <tr key={p.namespace + "/" + p.name}>
              <td><Chip h={p.health}>{p.health === "bad" ? "Triggered" : "Warning"}</Chip></td>
              <td style={{ color: p.health === "bad" ? "var(--crT)" : "var(--tx2)" }}>{p.health === "bad" ? "High" : "Low"}</td>
              <th scope="row" style={{ fontWeight: 400, whiteSpace: "normal", paddingTop: 8, paddingBottom: 8 }}>
                <span style={{ color: "var(--tx0)" }}>{p.name} is {p.status}</span>
                <div style={{ fontSize: 11.5, color: "var(--tx3)", marginTop: 2 }}>
                  <span className="m">{p.namespace}</span> · {p.node ?? "unscheduled"} · {p.ready}/{p.containers} ready{p.restarts ? ` · ${p.restarts} restarts` : ""}
                </div>
              </th>
              <td className="m" style={{ fontSize: 12, color: "var(--tx2)" }}>Pod state</td>
              <td className="m" style={{ color: "var(--tx3)" }}>—</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type StreamItem = { time: string; source: string; ok: boolean; title: string; message: string };

export function toStream(changes: Change[], events: KEvent[]): StreamItem[] {
  return [
    ...changes.map((c) => ({ time: c.time, source: c.source, ok: c.ok, title: c.object, message: c.message })),
    ...events.map((e) => ({ time: e.time, source: "K8S", ok: false, title: `${e.namespace}/${e.object}${e.count > 1 ? ` ×${e.count}` : ""}`, message: `${e.reason}: ${e.message}` })),
  ].sort((a, b) => (a.time < b.time ? 1 : -1));
}

export function Stream({ items, limit }: { items: StreamItem[]; limit?: number }) {
  const rows = limit ? items.slice(0, limit) : items;
  if (!rows.length) return <div className="soon"><b>No changes or warnings yet</b></div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid var(--l1)" }}>
      {rows.map((e, i) => (
        <div key={i} style={{ display: "flex", gap: 12, padding: "10px 14px", borderBottom: "1px solid var(--l1)" }}>
          <span className="m" style={{ fontSize: 11, color: "var(--tx3)", width: 54, flex: "none", paddingTop: 1 }} title={new Date(e.time).toLocaleString()}>{age(e.time)} ago</span>
          <div style={{ minWidth: 0 }}>
            <span className="m" style={{ fontSize: 11.5, color: e.ok ? SOURCE_COLORS[e.source] ?? "var(--tx2)" : "var(--crT)" }}>[{e.source}]</span>
            <span className="m" style={{ color: "var(--tx3)", fontSize: 11 }}> {e.title}</span>
            <div style={{ fontSize: 12.5, marginTop: 4, color: "var(--tx)", overflowWrap: "anywhere" }}>{e.message}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ForecastTable({ rows }: { rows: ForecastRow[] }) {
  if (!rows.length) return <div className="soon"><b>No filesystems or volumes reported</b><span>node-exporter or kubelet volume stats aren't in Prometheus.</span></div>;
  return (
    <div style={{ overflowX: "auto" }}>
    <table className="t" style={{ minWidth: 420 }}>
      <thead><tr><th scope="col">Resource</th><th scope="col">Used</th><th scope="col" style={{ textAlign: "right" }}>Trend</th><th scope="col" style={{ textAlign: "right" }}>Full in</th></tr></thead>
      <tbody>
        {rows.map((c) => {
          const d = c.days_to_full;
          const col = d != null && d < 14 ? "var(--crT)" : d != null && d < 45 ? "var(--waT)" : "var(--tx2)";
          const bar = c.used_pct >= 85 ? "var(--cr)" : c.used_pct >= 70 ? "var(--wa)" : "var(--ok)";
          return (
            <tr key={c.kind + c.name + c.sub}>
              <th scope="row" style={{ fontWeight: 400 }}>{c.name}<div className="m" style={{ fontSize: 10.5, color: "var(--tx3)" }}>{c.kind === "pvc" ? `PVC · ${c.sub}` : c.sub} · {bytes(c.size)}</div></th>
              <td>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 80 }}>
                  <div style={{ flex: 1, height: 4, background: "var(--trk)" }}><div style={{ height: "100%", width: `${Math.min(100, c.used_pct)}%`, background: bar }} /></div>
                  <span className="m" style={{ fontSize: 11.5, width: 38, textAlign: "right" }}>{Math.round(c.used_pct)}%</span>
                </div>
              </td>
              <td className="m" style={{ textAlign: "right", color: "var(--tx2)" }}>{c.trend_pct_day > 0 ? "+" : ""}{c.trend_pct_day.toFixed(1)}%/d</td>
              <td className="m" style={{ textAlign: "right", color: col }}>{shortDays(d)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}
