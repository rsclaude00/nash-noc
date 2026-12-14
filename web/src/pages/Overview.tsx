import { age, bytes, usePoll, type Summary } from "../api";
import Gauge from "../components/Gauge";
import { Dot, Loading, Section, Stat } from "../components/ui";

const STATUS = {
  ok: { text: "All systems operational", tone: "ok" },
  degraded: { text: "Degraded", tone: "warn" },
  down: { text: "Node down", tone: "bad" },
} as const;

export default function Overview() {
  const { data, error } = usePoll<Summary>("/api/v1/summary");
  if (!data) return <Loading error={error} />;
  const st = STATUS[data.status];
  return (
    <>
      {error && <div className="banner warn">Showing last good data. Refresh failed: {error}</div>}
      <div className={`hero ${st.tone}`}>
        <div>
          <div className="hero-label">Cluster status</div>
          <div className="hero-text">{st.text}</div>
        </div>
        <div className="hero-meta">
          {data.pods_problem > 0 ? `${data.pods_problem} workload${data.pods_problem > 1 ? "s need" : " needs"} attention` : "No open issues"}
          {data.warnings_1h > 0 && ` · ${data.warnings_1h} warning event${data.warnings_1h > 1 ? "s" : ""} in the last hour`}
        </div>
      </div>

      <Section title="At a glance">
        <div className="stats">
          <Stat label="Nodes ready" value={`${data.nodes_ready}/${data.nodes_total}`} tone={data.nodes_ready < data.nodes_total ? "bad" : "ok"} />
          <Stat label="Pods running" value={`${data.pods_running}/${data.pods_total}`} sub={`${data.namespaces} namespaces`} />
          <Stat label="Problem pods" value={data.pods_problem} tone={data.pods_problem ? "bad" : "ok"} />
          <Stat label="Services" value={data.services_total} sub={`${data.services_unhealthy} unhealthy · ${data.loadbalancers} LoadBalancer`} tone={data.services_unhealthy ? "warn" : undefined} />
          <Stat label="Warnings (1h)" value={data.warnings_1h} tone={data.warnings_1h ? "warn" : "ok"} />
        </div>
      </Section>

      <div className="split">
        <Section title="Cluster capacity">
          <div className="panel gauges-row">
            <Gauge label="CPU" pct={data.cpu_pct} size={170} />
            <Gauge label="Memory" pct={data.mem_pct} size={170} />
          </div>
          {!data.metrics_available && <div className="note">metrics-server isn't reporting, so usage is unavailable.</div>}
        </Section>

        <Section title="Incidents" aside={<a href="#/pods?problems=1">All problem pods →</a>}>
          <div className="panel list">
            {data.problems.length === 0 && <div className="empty">Nothing needs attention.</div>}
            {data.problems.slice(0, 8).map((p) => (
              <div className="row" key={p.namespace + p.name}>
                <Dot h={p.health} />
                <div className="grow">
                  <div className="strong">{p.name}</div>
                  <div className="meta">{p.namespace} · {p.node ?? "unscheduled"}{p.restarts ? ` · ${p.restarts} restarts` : ""}</div>
                </div>
                <span className={`pill ${p.health}`}>{p.status}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <Section title="Nodes" aside={<a href="#/nodes">Details →</a>}>
        <div className="node-grid">
          {data.nodes.map((n) => (
            <a className="panel node-card" href={`#/nodes/${n.name}`} key={n.name}>
              <div className="node-head">
                <Dot h={n.health} />
                <span className="strong">{n.name}</span>
                <span className="meta">{n.roles.join(" · ")}</span>
              </div>
              <div className="gauges-row tight">
                <Gauge label="CPU" pct={n.cpu_pct} size={110} />
                <Gauge label="MEM" pct={n.mem_pct} size={110} />
              </div>
              <div className="meta mono">{n.ip} · {n.pods} pod{n.pods === 1 ? "" : "s"} · {bytes(n.mem_bytes)}</div>
            </a>
          ))}
        </div>
      </Section>

      <Section title="Recent warnings" aside={<span className="meta">last hour</span>}>
        <div className="panel list">
          {data.events.length === 0 && <div className="empty">No warning events.</div>}
          {data.events.map((e, i) => (
            <div className="row" key={i}>
              <span className="meta mono w-age">{age(e.time)}</span>
              <div className="grow">
                <div><span className="strong">{e.reason}</span> <span className="meta">{e.kind}/{e.object} · {e.namespace}{e.count > 1 ? ` · ×${e.count}` : ""}</span></div>
                <div className="meta">{e.message}</div>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
