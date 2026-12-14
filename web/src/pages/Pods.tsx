import { useMemo, useState } from "react";
import { age, usePoll, type Pod } from "../api";
import { Dot, Loading, Section } from "../components/ui";

export function PodTable({ pods, showNode = true }: { pods: Pod[]; showNode?: boolean }) {
  if (!pods.length) return <div className="panel empty">No pods.</div>;
  return (
    <div className="panel table-wrap">
      <table>
        <thead>
          <tr>
            <th></th><th>Pod</th><th>Namespace</th><th>Status</th><th>Ready</th><th>Restarts</th>
            {showNode && <th>Node</th>}<th>Pod IP</th><th>Age</th>
          </tr>
        </thead>
        <tbody>
          {pods.map((p) => (
            <tr key={p.namespace + p.name}>
              <td><Dot h={p.health} /></td>
              <td className="strong">{p.name}</td>
              <td>{p.namespace}</td>
              <td><span className={`pill ${p.health}`}>{p.status}</span></td>
              <td className="mono">{p.ready}/{p.containers}</td>
              <td className={`mono ${p.restarts > 5 ? "z-warn" : ""}`}>{p.restarts}</td>
              {showNode && <td>{p.node ? <a href={`#/nodes/${p.node}`}>{p.node}</a> : "—"}</td>}
              <td className="mono">{p.ip ?? "—"}</td>
              <td>{age(p.created)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Pods({ problemsOnly = false }: { problemsOnly?: boolean }) {
  const { data, error } = usePoll<Pod[]>("/api/v1/pods");
  const [q, setQ] = useState("");
  const [ns, setNs] = useState("");
  const [problems, setProblems] = useState(problemsOnly);
  const namespaces = useMemo(() => [...new Set((data ?? []).map((p) => p.namespace))].sort(), [data]);
  if (!data) return <Loading error={error} />;
  const rows = data.filter(
    (p) => (!ns || p.namespace === ns) && (!problems || p.health !== "ok") && (!q || `${p.name} ${p.node} ${p.ip}`.toLowerCase().includes(q.toLowerCase()))
  );
  return (
    <Section
      title={`Pods (${rows.length}/${data.length})`}
      aside={
        <div className="filters">
          <input placeholder="Search name, node, IP" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={ns} onChange={(e) => setNs(e.target.value)}>
            <option value="">All namespaces</option>
            {namespaces.map((n) => <option key={n}>{n}</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={problems} onChange={(e) => setProblems(e.target.checked)} /> Problems only</label>
        </div>
      }
    >
      <PodTable pods={rows} />
    </Section>
  );
}
