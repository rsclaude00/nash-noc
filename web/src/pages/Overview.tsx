import { hms, nodeColor, useLive } from "../api";
import Chart from "../components/Chart";
import Gauge, { GaugeGrid } from "../components/Gauge";
import { Panel, Row, Soon, Spark } from "../components/Panel";
import PodMap from "../components/PodMap";
import { IncidentsTable, ServicesTable } from "../components/tables";
import Topology from "../components/Topology";

export function Waiting() {
  const { error } = useLive();
  return <div className="soon" style={{ borderTop: 0 }}><b>{error ? "Can't reach the NOC API" : "Connecting to the cluster…"}</b>{error && <span>{error}</span>}</div>;
}

export default function Overview({ cy }: { cy: boolean }) {
  const { summary: s, history } = useLive();
  if (!s) return <Waiting />;

  const problems = s.pods.filter((p) => p.health !== "ok" && p.phase !== "Succeeded");
  const bad = problems.filter((p) => p.health === "bad");
  const oldest = problems.reduce<string | null>((a, p) => (!a || p.created < a ? p.created : a), null);
  const lead = bad[0] ?? problems[0];
  const statusWord = s.status === "ok" ? "OPERATIONAL" : s.status === "down" ? "NODE DOWN" : "DEGRADED";
  const hue = s.status === "ok" ? "#B6FF3B" : s.status === "down" ? "#FF4545" : "#FFB020";
  const hueRGB = s.status === "ok" ? "182,255,59" : s.status === "down" ? "255,69,69" : "255,176,32";

  const big = (c: string) => ({ fontFamily: "'JetBrains Mono',monospace", fontSize: 26, fontWeight: 700, marginTop: 4, color: c, textShadow: `0 0 14px ${c}66` });
  const bar = (c: string, w: number) => ({ height: 2, marginTop: 10, width: `${Math.max(2, Math.min(100, w))}%`, background: c, boxShadow: `0 0 8px ${c}` });
  const svcOk = s.services_total - s.services_unhealthy;
  const sit: [string, string, string, number][] = [
    ["CRIT", String(bad.length).padStart(2, "0"), "#FF4545", bad.length ? 100 : 4],
    ["WARN", String(problems.length - bad.length).padStart(2, "0"), "#FFB020", problems.length - bad.length ? 66 : 4],
    ["EVENTS 1H", String(s.warnings_1h).padStart(2, "0"), "#00E5FF", Math.min(100, s.warnings_1h * 10)],
    ["NODES", `${s.nodes_ready}/${s.nodes_total}`, "#B6FF3B", (s.nodes_ready / Math.max(1, s.nodes_total)) * 100],
    ["PODS UP", `${s.pods_running}`, "#00E5FF", (s.pods_running / Math.max(1, s.pods_total)) * 100],
    ["SERVICES OK", `${svcOk}/${s.services_total}`, "#FF2E97", (svcOk / Math.max(1, s.services_total)) * 100],
  ];

  const H = history;
  const stats: { label: string; val: string; unit: string; sub: string; color: string; vc: string; spark: (number | null)[] }[] = [
    { label: "Nodes ready", val: `${s.nodes_ready}`, unit: `of ${s.nodes_total}`, sub: s.nodes_ready === s.nodes_total ? "all kubelets reporting" : "a node is not ready", color: "var(--ok)", vc: s.nodes_ready === s.nodes_total ? "var(--tx0)" : "var(--crT)", spark: [] },
    { label: "Pods running", val: `${s.pods_running}`, unit: `of ${s.pods_total}`, sub: `${s.namespaces} namespaces`, color: "var(--ac)", vc: "var(--tx0)", spark: H.map((h) => h.running) },
    { label: "Problem pods", val: `${problems.length}`, unit: problems.length === 1 ? "pod" : "pods", sub: bad.length ? `${bad.length} failing hard` : problems.length ? "degraded, not failing" : "nothing needs attention", color: "var(--cr)", vc: bad.length ? "var(--crT)" : problems.length ? "var(--waT)" : "var(--tx0)", spark: H.map((h) => h.problems) },
    { label: "Services healthy", val: `${svcOk}`, unit: `of ${s.services_total}`, sub: `${s.loadbalancers} LoadBalancer · ${s.services_unhealthy} unhealthy`, color: "var(--n2)", vc: s.services_unhealthy ? "var(--waT)" : "var(--tx0)", spark: [] },
    { label: "Cluster CPU", val: s.cpu_pct == null ? "—" : s.cpu_pct.toFixed(1), unit: "%", sub: "metrics-server, live", color: "var(--n1)", vc: "var(--tx0)", spark: H.map((h) => h.cpu) },
    { label: "Warning events", val: `${s.warnings_1h}`, unit: "last hour", sub: s.events[0] ? `latest: ${s.events[0].reason}` : "quiet", color: "var(--wa)", vc: s.warnings_1h ? "var(--waT)" : "var(--tx0)", spark: H.map((h) => h.warnings) },
  ];

  const cores = s.nodes.reduce((a, n) => a + n.cpu_cores, 0);
  const gib = s.nodes.reduce((a, n) => a + n.mem_bytes, 0) / 1024 ** 3;
  const podsUsed = s.nodes.reduce((a, n) => a + n.pods, 0), podsMax = s.nodes.reduce((a, n) => a + n.pods_max, 0);
  const hot = [...s.nodes].sort((a, b) => (b.mem_pct ?? 0) - (a.mem_pct ?? 0))[0];

  const times = H.map((h) => h.t);
  const cpuSeries = s.nodes.map((n) => ({ name: n.name, color: nodeColor(s.nodes, n.name), data: H.map((h) => h.byNode[n.name] ?? null) }));
  const hottest = [...s.nodes].sort((a, b) => (b.cpu_pct ?? 0) - (a.cpu_pct ?? 0))[0];

  return (
    <>
      {cy && (
        <section aria-label="System status" className="pn" style={{ marginTop: 10, flexDirection: "row", flexWrap: "wrap", background: `linear-gradient(90deg, rgba(${hueRGB},.12), rgba(8,11,17,.6) 45%), #080B11` }}>
          <div style={{ flex: "2 1 440px", padding: "18px 24px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 6 }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10.5, letterSpacing: ".3em", color: s.status === "ok" ? "#7CFFCB" : "#FF8B8B" }}>SYS//STATUS · HOME LAB · K3S-NASH</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 18, flexWrap: "wrap" }}>
              <div style={{ fontSize: 46, lineHeight: 1, fontWeight: 700, letterSpacing: ".12em", color: hue, textShadow: `0 0 18px rgba(${hueRGB},.45)` }}><span className="gl" data-t={statusWord}>{statusWord}</span></div>
              {oldest && <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: "#9FC3D1" }}>T+<span style={{ color: "#FFFFFF" }}>{hms(oldest)}</span></span>}
            </div>
            <div style={{ fontSize: 14, letterSpacing: ".04em", color: "#BFE9F5" }}>
              {lead ? <>{problems.length} workload{problems.length > 1 ? "s" : ""} need{problems.length > 1 ? "" : "s"} attention <span style={{ color: "#FF2E97" }}>//</span> {lead.namespace}/{lead.name} {lead.status}</> : <>All nodes ready <span style={{ color: "#FF2E97" }}>//</span> every workload healthy</>}
            </div>
          </div>
          <div style={{ flex: "3 1 560px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", borderLeft: "1px solid #132131" }}>
            {sit.map(([k, v, c, w]) => (
              <div key={k} style={{ padding: "16px 18px", borderRight: "1px solid #132131" }}>
                <div style={{ fontSize: 10.5, letterSpacing: ".2em", color: "#6C8B9C" }}>{k}</div>
                <div style={big(c)}>{v}</div>
                <div style={bar(c, w)} />
              </div>
            ))}
          </div>
        </section>
      )}

      <Row id="ov-slo" title="Service level" note="6 panels">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
          {stats.map((k) => (
            <div className="pn" key={k.label} style={{ position: "relative", overflow: "hidden", height: 112 }}>
              <div style={{ padding: "12px 14px 0", fontSize: 12, color: "var(--tx2)" }}>{k.label}</div>
              <div style={{ padding: "2px 14px 0", display: "flex", alignItems: "baseline", gap: 6 }}>
                <span className="n" style={{ fontSize: 30, fontWeight: 300, letterSpacing: "-.01em", color: k.vc }}>{k.val}</span>
                <span style={{ fontSize: 13, color: "var(--tx3)" }}>{k.unit}</span>
              </div>
              <div style={{ padding: "0 14px", fontSize: 11.5, color: "var(--tx3)", position: "relative", zIndex: 1 }}>{k.sub}</div>
              <Spark values={k.spark} color={k.color} />
            </div>
          ))}
        </div>
      </Row>

      {cy && (
        <Row id="ov-net" title="Netrun topology" note="packet flow · select a node for blast radius">
          <Topology nodes={s.nodes} pods={s.pods} services={s.services} />
        </Row>
      )}

      <Row id="ov-inc" title="Incidents and saturation" note="2 panels">
        <div className="row2">
          <Panel title="Active incidents" note={`${problems.length} unhealthy workload${problems.length === 1 ? "" : "s"} · from pod state`} right={<a href="#/incidents">Open console</a>} style={{ flex: "2 1 640px" }}>
            <IncidentsTable pods={problems.slice(0, 6)} />
          </Panel>
          <Panel title="Cluster saturation" note={`${s.nodes_total} nodes · live`} right={<a href="#/infrastructure">Nodes</a>} style={{ flex: "1 1 400px" }}>
            <GaugeGrid items={[
              { key: "cpu", node: <Gauge label={`CPU · ${cores} cores`} value={s.cpu_pct} /> },
              { key: "mem", node: <Gauge label={`Memory · ${gib.toFixed(0)} GiB`} value={s.mem_pct} /> },
              { key: "pods", node: <Gauge label="Pod capacity" value={podsUsed} max={podsMax} fmt={(v) => `${Math.round(v)}`} maxLabel={String(podsMax)} midLabel={String(Math.round(podsMax / 2))} /> },
              { key: "hot", node: <Gauge label={`Busiest · ${hot?.name ?? "—"}`} value={hot?.mem_pct ?? null} /> },
            ]} />
          </Panel>
        </div>
      </Row>

      <Row id="ov-ts" title="Utilization and latency" note="2 panels">
        <div className="row2">
          <Panel title="CPU utilization by node" note={hottest ? `${hottest.name} running hottest · since page opened` : undefined} style={{ flex: "1 1 520px" }}>
            <Chart series={cpuSeries} times={times} ymax={100} unit="%" thr={80} thrLabel="alert 80%" fmt={(v) => `${v.toFixed(1)}%`} />
          </Panel>
          <Panel title="Network latency p95 by path" note="synthetic probes" style={{ flex: "1 1 520px" }}>
            <Soon what="Latency probes to gateway, DNS, internet and VPN" when="the Prometheus milestone (blackbox exporter)" />
          </Panel>
        </div>
      </Row>

      <Row id="ov-inf" title="Infrastructure" note="2 panels">
        <div className="row2">
          <Panel title="Pod map" note={`${s.pods.filter((p) => p.phase === "Running").length} running pods · grouped by node · fill by CPU`} style={{ flex: "2 1 640px" }}>
            <PodMap nodes={s.nodes} pods={s.pods} />
          </Panel>
          <Panel title="Capacity forecast" note="linear fit, 7-day window" style={{ flex: "1 1 360px" }}>
            <Soon what="Days until disks, volumes and memory fill up" when="the Prometheus milestone" />
          </Panel>
        </div>
      </Row>

      <Row id="ov-svc" title="Services and changes" note="2 panels">
        <div className="row2">
          <Panel title="Service endpoints" note="from the Kubernetes API · click an IP to copy" right={<a href="#/services">All services</a>} style={{ flex: "2 1 640px" }}>
            <ServicesTable services={s.services.filter((x) => x.namespace !== "kube-system" && x.name !== "kubernetes")} nodes={s.nodes} limit={8} />
          </Panel>
          <Panel title="Change and event stream" note="Kubernetes warnings · Flux changes arrive next" style={{ flex: "1 1 360px" }}>
            <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid var(--l1)" }}>
              {s.events.length === 0 && <div className="soon" style={{ borderTop: 0 }}><b>No warning events in the last hour</b></div>}
              {s.events.slice(0, 8).map((e, i) => (
                <div key={i} style={{ display: "flex", gap: 12, padding: "10px 14px", borderBottom: "1px solid var(--l1)" }}>
                  <span className="m" style={{ fontSize: 11, color: "var(--tx3)", width: 54, flex: "none", paddingTop: 1 }}>{new Date(e.time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                  <div style={{ minWidth: 0 }}>
                    <span className="m" style={{ color: "var(--crT)", fontSize: 11.5 }}>[{e.reason}]</span>
                    <span className="m" style={{ color: "var(--tx3)", fontSize: 11 }}> {e.namespace}/{e.object}{e.count > 1 ? ` ×${e.count}` : ""}</span>
                    <div style={{ fontSize: 12.5, marginTop: 4, color: "var(--tx)", overflowWrap: "anywhere" }}>{e.message}</div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </Row>
    </>
  );
}
