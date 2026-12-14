import { useMemo, useState } from "react";
import { usePoll, type Service } from "../api";
import { Copy, Dot, Loading, Section } from "../components/ui";

export default function Services() {
  const { data, error } = usePoll<Service[]>("/api/v1/services");
  const [q, setQ] = useState("");
  const [ns, setNs] = useState("");
  const [hideSystem, setHideSystem] = useState(true);
  const namespaces = useMemo(() => [...new Set((data ?? []).map((s) => s.namespace))].sort(), [data]);
  if (!data) return <Loading error={error} />;
  const rows = data.filter((s) => {
    if (ns && s.namespace !== ns) return false;
    if (hideSystem && !ns && (s.namespace === "kube-system" || s.name === "kubernetes")) return false;
    const hay = `${s.name} ${s.namespace} ${s.hostnames.join(" ")} ${s.lb_ips.join(" ")} ${s.cluster_ip}`.toLowerCase();
    return !q || hay.includes(q.toLowerCase());
  });
  return (
    <Section
      title={`Services (${rows.length}/${data.length})`}
      aside={
        <div className="filters">
          <input placeholder="Search name, host, IP" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={ns} onChange={(e) => setNs(e.target.value)}>
            <option value="">All namespaces</option>
            {namespaces.map((n) => <option key={n}>{n}</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={hideSystem} onChange={(e) => setHideSystem(e.target.checked)} /> Hide system</label>
        </div>
      }
    >
      <div className="panel table-wrap">
        <table>
          <thead>
            <tr><th></th><th>Service</th><th>Hostname</th><th>LB IP</th><th>Cluster IP</th><th>Ports</th><th>Nodes</th><th>Endpoints</th></tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.namespace + s.name}>
                <td><Dot h={s.health} /></td>
                <td><div className="strong">{s.name}</div><div className="meta">{s.namespace} · {s.type}</div></td>
                <td>{s.hostnames.length ? s.hostnames.map((h) => <div key={h}><a href={`https://${h}`} target="_blank" rel="noreferrer">{h}</a></div>) : <span className="meta">—</span>}</td>
                <td>{s.lb_ips.length ? s.lb_ips.map((ip) => <Copy key={ip} text={ip} />) : <span className="meta">—</span>}</td>
                <td>{s.cluster_ip === "headless" ? <span className="meta">headless</span> : <Copy text={s.cluster_ip} />}</td>
                <td className="mono small">{s.ports.join(", ")}</td>
                <td className="small">{s.nodes.length ? s.nodes.map((n) => <div key={n}><a href={`#/nodes/${n}`}>{n}</a></div>) : <span className="meta">—</span>}</td>
                <td className="mono">{s.has_selector ? `${s.endpoints_ready}/${s.endpoints_total}` : <span className="meta">external</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
