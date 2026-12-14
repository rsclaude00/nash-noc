import { age, bytes, usePoll, type Node, type NodeDetail } from "../api";
import Gauge from "../components/Gauge";
import { Copy, Dot, Loading, Section } from "../components/ui";
export default function Nodes() {
  const { data, error } = usePoll<Node[]>("/api/v1/nodes");
  if (!data) return <Loading error={error} />;
  return (
    <Section title={`Nodes (${data.length})`}>
      <div className="node-grid wide">
        {data.map((n) => (
          <a className="panel node-card big" href={`#/nodes/${n.name}`} key={n.name}>
            <div className="node-head">
              <Dot h={n.health} />
              <span className="strong">{n.name}</span>
              <span className={`pill ${n.health}`}>{n.ready ? (n.schedulable ? "Ready" : "Cordoned") : "NotReady"}</span>
            </div>
            <div className="meta">{n.roles.join(" · ")}</div>
            <div className="gauges-row">
              <Gauge label="CPU" pct={n.cpu_pct} detail={n.cpu_used != null ? `${n.cpu_used.toFixed(2)} / ${n.cpu_cores} cores` : `${n.cpu_cores} cores`} />
              <Gauge label="Memory" pct={n.mem_pct} detail={`${bytes(n.mem_used)} / ${bytes(n.mem_bytes)}`} />
            </div>
            <dl className="kv">
              <dt>IP</dt><dd className="mono">{n.ip}</dd>
              <dt>Pods</dt><dd>{n.pods} / {n.pods_max}{n.pods_unhealthy ? <span className="z-bad"> · {n.pods_unhealthy} unhealthy</span> : null}</dd>
              <dt>Kubelet</dt><dd className="mono">{n.kubelet}</dd>
              <dt>Age</dt><dd>{age(n.created)}</dd>
            </dl>
            {n.pressure.length > 0 && <div className="banner warn small">{n.pressure.join(", ")}</div>}
          </a>
        ))}
      </div>
    </Section>
  );
}

export function NodeDetailPage({ name }: { name: string }) {
  const { data, error } = usePoll<NodeDetail>(`/api/v1/nodes/${encodeURIComponent(name)}`);
  if (!data) return <Loading error={error} />;
  const n = data.node;
  return (
    <>
      <div className="crumbs"><a href="#/nodes">Nodes</a> / <span>{n.name}</span></div>
      <div className={`hero ${n.health}`}>
        <div>
          <div className="hero-label">{n.roles.join(" · ")}</div>
          <div className="hero-text">{n.name}</div>
        </div>
        <div className="hero-meta mono">{n.ip} · {n.os} · {n.arch}</div>
      </div>
      <div className="split">
        <Section title="Utilization">
          <div className="panel gauges-row">
            <Gauge label="CPU" pct={n.cpu_pct} size={170} detail={n.cpu_used != null ? `${n.cpu_used.toFixed(2)} / ${n.cpu_cores} cores` : undefined} />
            <Gauge label="Memory" pct={n.mem_pct} size={170} detail={`${bytes(n.mem_used)} / ${bytes(n.mem_bytes)}`} />
          </div>
        </Section>
        <Section title="System">
          <dl className="panel kv">
            <dt>Internal IP</dt><dd><Copy text={n.ip ?? ""} /></dd>
            <dt>Kubelet</dt><dd className="mono">{n.kubelet}</dd>
            <dt>Runtime</dt><dd className="mono">{n.runtime}</dd>
            <dt>Kernel</dt><dd className="mono">{n.kernel}</dd>
            <dt>Schedulable</dt><dd>{n.schedulable ? "Yes" : "No (cordoned)"}</dd>
            <dt>Pressure</dt><dd>{n.pressure.length ? n.pressure.join(", ") : "None"}</dd>
            <dt>Age</dt><dd>{age(n.created)}</dd>
          </dl>
        </Section>
      </div>
      <Section title={`Pods on this node (${data.pods.length})`}>
        <PodTable pods={data.pods} showNode={false} />
      </Section>
      <Section title={`Services backed by this node (${data.services.length})`}>
        <div className="panel list">
          {data.services.length === 0 && <div className="empty">None.</div>}
          {data.services.map((s) => (
            <div className="row" key={s.namespace + s.name}>
              <Dot h={s.health} />
              <div className="grow"><span className="strong">{s.name}</span> <span className="meta">{s.namespace}</span></div>
              <span className="meta mono">{s.hostnames[0] ?? s.lb_ips[0] ?? s.cluster_ip}</span>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

import { PodTable } from "./Pods";
