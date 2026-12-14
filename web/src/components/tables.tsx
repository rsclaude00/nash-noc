import { useState, type ReactNode } from "react";
import { age, copy, nodeColor, type Health, type Node, type Pod, type Service } from "../api";

const STATUS: Record<Health, string> = { ok: "Healthy", warn: "Degraded", bad: "Down" };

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

const PSTAT: Record<Health, Health> = { ok: "ok", warn: "warn", bad: "bad" };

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

export function IncidentsTable({ pods }: { pods: Pod[] }) {
  if (!pods.length) return <div className="soon"><b>No active incidents</b><span>Every workload is healthy.</span></div>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="t" style={{ minWidth: 720 }}>
        <thead><tr>
          <th scope="col" style={{ width: "13%" }}>Status</th><th scope="col" style={{ width: "9%" }}>Urgency</th>
          <th scope="col" style={{ width: "50%" }}>Incident</th><th scope="col" style={{ width: "13%" }}>Restarts</th><th scope="col" style={{ width: "15%" }}>Pod age</th>
        </tr></thead>
        <tbody>
          {pods.map((p) => (
            <tr key={p.namespace + "/" + p.name}>
              <td><Chip h={p.health}>{p.health === "bad" ? "Triggered" : "Warning"}</Chip></td>
              <td style={{ color: p.health === "bad" ? "var(--crT)" : "var(--tx2)" }}>{p.health === "bad" ? "High" : "Low"}</td>
              <th scope="row" style={{ fontWeight: 400, whiteSpace: "normal", paddingTop: 8, paddingBottom: 8 }}>
                <span style={{ color: "var(--tx0)" }}>{p.name} is {p.status}</span>
                <div style={{ fontSize: 11.5, color: "var(--tx3)", marginTop: 2 }}>
                  <span className="m">{p.namespace}</span> · {p.node ?? "unscheduled"} · {p.ready}/{p.containers} ready
                </div>
              </th>
              <td className="m" style={{ color: p.restarts > 5 ? "var(--crT)" : undefined }}>{p.restarts}</td>
              <td className="m">{age(p.created)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
