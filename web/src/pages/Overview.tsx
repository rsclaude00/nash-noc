import type { CSSProperties } from "react";
import { age, hms, nodeColor, STATUS_TEXT, usePoll, useLive, type Forecast, type Grid, type Latency, type Summary } from "../api";
import Chart, { type Mark, type Series } from "../components/Chart";
import Gauge, { GaugeGrid } from "../components/Gauge";
import { Panel, Row, Soon, Spark } from "../components/Panel";
import PodMap from "../components/PodMap";
import { ForecastTable, IncidentTable, ServicesTable, Stream, toStream } from "../components/tables";
import Topology from "../components/Topology";

export function Waiting() {
  const { error } = useLive();
  return <div className="soon" style={{ borderTop: 0 }}><b>{error ? "Can't reach the NOC API" : "Connecting to the cluster…"}</b>{error && <span>{error}</span>}</div>;
}

export const changeMarks = (s: Summary): Mark[] =>
  s.changes.filter((c) => c.source !== "GIT").map((c) => ({ t: new Date(c.time).getTime(), label: `${c.source.toLowerCase()} ${c.revision ?? c.object.split("/")[1]}`, ok: c.ok }));

export function gridSeries(g: Grid | undefined, color: (name: string) => string): { series: Series[]; times: number[] } {
  if (!g) return { series: [], times: [] };
  return { times: g.times, series: Object.entries(g.series).map(([name, data]) => ({ name, color: color(name), data })) };
}

const LAT_COLORS = ["var(--s0)", "var(--s1)", "var(--s2)", "var(--s3)", "var(--n3)", "var(--n1)"];

export function LatencyPanel({ style, title = "Network latency by path" }: { style?: CSSProperties; title?: string }) {
  const { range } = useLive();
  const { data, error } = usePoll<Latency>(`/api/v1/latency?range=${range}`, 60000);
  const names = Object.keys(data?.series ?? {});
  const down = Object.entries(data?.up ?? {}).filter(([, up]) => !up).map(([p]) => p);
  return (
    <Panel title={title} note={down.length ? `${down.join(", ")} failing` : "blackbox probes · 30s"} style={style}>
      {error ? <div className="soon"><b>Prometheus unavailable</b><span>{error}</span></div>
        : !data ? <div className="soon"><b>Loading…</b></div>
          : !data.linked ? <Soon what="Probe latency to gateway, DNS, Traefik and the internet" when="Prometheus linked to the NOC" />
            : <Chart series={names.map((n, i) => ({ name: n, color: LAT_COLORS[i % LAT_COLORS.length], data: data.series?.[n] ?? [] }))}
                times={data.times ?? []} ymax={Math.max(40, Math.ceil(Math.max(0, ...names.flatMap((n) => (data.series?.[n] ?? []).filter((v): v is number => v != null))) / 20) * 20)}
                unit="" thr={30} thrLabel="SLO 30 ms" fmt={(v) => `${v.toFixed(1)} ms`} empty="No probe data yet: the blackbox exporter isn't reporting" />}
    </Panel>
  );
}

export function ForecastPanel({ style, node }: { style?: CSSProperties; node?: string }) {
  const { data, error } = usePoll<Forecast>("/api/v1/forecast", 300000);
  const rows = (data?.rows ?? []).filter((r) => !node || r.node === node);
  return (
    <Panel title={node ? "Storage" : "Capacity forecast"} note={`linear fit, ${data?.window ?? "3d"} window`} style={style}>
      {error ? <div className="soon"><b>Prometheus unavailable</b><span>{error}</span></div>
        : !data ? <div className="soon"><b>Loading…</b></div>
          : !data.linked ? <Soon what="Days until disks and volumes fill up" when="Prometheus linked to the NOC" />
            : <ForecastTable rows={node ? rows : rows.slice(0, 8)} />}
    </Panel>
  );
}

export default function Overview({ cy }: { cy: boolean }) {
  const { summary: s, history: local, prom } = useLive();
  if (!s) return <Waiting />;

  const problems = s.pods.filter((p) => p.health !== "ok" && p.phase !== "Succeeded");
  const bad = problems.filter((p) => p.health === "bad");
  const incidents = (s.incidents ?? []);
  const live = incidents.filter((i) => i.state === "Triggered");
  const critN = live.filter((i) => i.severity === "critical").length + bad.length;
  const warnN = live.filter((i) => i.severity !== "critical").length + problems.length - bad.length;
  const starts = live.map((i) => i.started).filter((x): x is string => !!x); // real incident start times only, never pod age
  const oldest = starts.length ? starts.reduce((a, b) => (b < a ? b : a)) : null;
  const leadAlert = live.find((i) => i.severity === "critical") ?? live[0];
  const leadPod = bad[0] ?? problems[0];
  const st = STATUS_TEXT[s.status];
  const statusWord = st.cyber;
  const hue = st.tone === "ok" ? "#B6FF3B" : st.tone === "bad" ? "#FF4545" : "#FFB020";
  const hueRGB = st.tone === "ok" ? "182,255,59" : st.tone === "bad" ? "255,69,69" : "255,176,32";
  const openCount = live.length + problems.filter((p) => !live.some((i) => i.targets.includes(p.name))).length;
  const reason = leadAlert ? leadAlert.summary : leadPod ? `${leadPod.namespace}/${leadPod.name} ${leadPod.status}` : null;
  const linked = !!prom?.linked;

  const big = (c: string) => ({ fontFamily: "'JetBrains Mono',monospace", fontSize: 26, fontWeight: 700, marginTop: 4, color: c, textShadow: `0 0 14px ${c}66` });
  const bar = (c: string, w: number) => ({ height: 2, marginTop: 10, width: `${Math.max(2, Math.min(100, w))}%`, background: c, boxShadow: `0 0 8px ${c}` });
  const svcLive = s.services_total - (s.services_idle ?? 0);
  const svcOk = svcLive - s.services_unhealthy;
  const lastChange = s.changes.find((c) => c.source !== "GIT");
  const sit: [string, string, string, number][] = [
    ["CRIT", String(critN).padStart(2, "0"), "#FF4545", critN ? 100 : 4],
    ["WARN", String(warnN).padStart(2, "0"), "#FFB020", warnN ? 66 : 4],
    ["SILENCED", String(s.alerts?.silenced ?? 0).padStart(2, "0"), "#00E5FF", (s.alerts?.silenced ?? 0) ? 33 : 4],
    ["NODES", `${s.nodes_ready}/${s.nodes_total}`, "#B6FF3B", (s.nodes_ready / Math.max(1, s.nodes_total)) * 100],
    ["SERVICES OK", `${svcOk}/${svcLive}`, "#FF2E97", (svcOk / Math.max(1, svcLive)) * 100],
    ["LAST CHANGE", lastChange ? hms(lastChange.time).replace(/:\d\d$/, "") : "—", "#00E5FF", 50],
  ];

  const one = (g: Grid | undefined) => (g ? Object.values(g.series)[0] ?? [] : []);
  const spark = (pk: "cpu_cluster" | "pods_running" | "pods_problem", lk: "cpu" | "running" | "problems") =>
    linked ? one(prom?.[pk]) : local.map((h) => h[lk]);
  const stats: { label: string; val: string; unit: string; sub: string; color: string; vc: string; spark: (number | null)[] }[] = [
    { label: "Nodes ready", val: `${s.nodes_ready}`, unit: `of ${s.nodes_total}`, sub: s.nodes_ready === s.nodes_total ? "all kubelets reporting" : "a node is not ready", color: "var(--ok)", vc: s.nodes_ready === s.nodes_total ? "var(--tx0)" : "var(--crT)", spark: [] },
    { label: "Pods running", val: `${s.pods_running}`, unit: `of ${s.pods_total}`, sub: `${s.namespaces} namespaces`, color: "var(--ac)", vc: "var(--tx0)", spark: spark("pods_running", "running") },
    { label: "Open incidents", val: `${live.length + problems.filter((p) => !live.some((i) => i.targets.includes(p.name))).length}`, unit: "open", sub: s.alerts ? `${s.alerts.critical} critical · ${s.alerts.warning} warning alerts` : "pod state only · Alertmanager not linked", color: "var(--cr)", vc: critN ? "var(--crT)" : warnN ? "var(--waT)" : "var(--tx0)", spark: spark("pods_problem", "problems") },
    { label: "Services healthy", val: `${svcOk}`, unit: `of ${svcLive}`, sub: `${s.services_unhealthy} unhealthy · ${s.services_idle ?? 0} idle · ${s.loadbalancers} LB`, color: "var(--n2)", vc: s.services_unhealthy ? "var(--waT)" : "var(--tx0)", spark: [] },
    { label: "Cluster CPU", val: s.cpu_pct == null ? "—" : s.cpu_pct.toFixed(1), unit: "%", sub: linked ? `Prometheus · ${prom?.range}` : "metrics-server, live", color: "var(--n1)", vc: "var(--tx0)", spark: spark("cpu_cluster", "cpu") },
    { label: "Changes", val: `${s.changes.filter((c) => c.source !== "GIT" && Date.now() - new Date(c.time).getTime() < 86400000).length}`, unit: "last 24h", sub: lastChange ? `latest: ${lastChange.object.split("/")[1]} ${lastChange.ok ? "✓" : "failed"}` : "no Flux changes recorded", color: "var(--wa)", vc: "var(--tx0)", spark: [] },
  ];

  const cores = s.nodes.reduce((a, n) => a + n.cpu_cores, 0);
  const gib = s.nodes.reduce((a, n) => a + n.mem_bytes, 0) / 1024 ** 3;
  const podsUsed = s.nodes.reduce((a, n) => a + n.pods, 0), podsMax = s.nodes.reduce((a, n) => a + n.pods_max, 0);
  const hot = [...s.nodes].sort((a, b) => (b.mem_pct ?? 0) - (a.mem_pct ?? 0))[0];
  const hottest = [...s.nodes].sort((a, b) => (b.cpu_pct ?? 0) - (a.cpu_pct ?? 0))[0];

  const color = (n: string) => nodeColor(s.nodes, n);
  const cpu = linked ? gridSeries(prom?.cpu_node, color)
    : { times: local.map((h) => h.t), series: s.nodes.map((n) => ({ name: n.name, color: color(n.name), data: local.map((h) => h.byNode[n.name] ?? null) })) };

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
              {leadAlert ? <>{live.length} alert incident{live.length > 1 ? "s" : ""} open <span style={{ color: "#FF2E97" }}>//</span> {leadAlert.summary}</>
                : leadPod ? <>{problems.length} workload{problems.length > 1 ? "s" : ""} need{problems.length > 1 ? "" : "s"} attention <span style={{ color: "#FF2E97" }}>//</span> {leadPod.namespace}/{leadPod.name} {leadPod.status}</>
                  : <>All nodes ready <span style={{ color: "#FF2E97" }}>//</span> no open incidents</>}
              {lastChange && !lastChange.ok && <> <span style={{ color: "#FF2E97" }}>//</span> {lastChange.object} failed</>}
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

      {!cy && (
        <section className="pn" aria-label="Cluster status" style={{ marginTop: 10, marginBottom: 2, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12, padding: "14px 18px", borderLeft: `3px solid var(--${st.tone === "ok" ? "ok" : st.tone === "warn" ? "wa" : "cr"})` }}>
          <span style={{ width: 10, height: 10, borderRadius: "50%", background: `var(--${st.tone === "ok" ? "ok" : st.tone === "warn" ? "wa" : "cr"})`, boxShadow: `0 0 0 4px var(--${st.tone === "ok" ? "okB" : st.tone === "warn" ? "waB" : "crB"})` }} />
          <span style={{ fontSize: 17, fontWeight: 500, color: "var(--tx0)" }}>{st.classic}</span>
          <span style={{ fontSize: 12.5, color: "var(--tx3)", minWidth: 0 }}>
            {openCount ? `${openCount} open incident${openCount > 1 ? "s" : ""}${reason ? ` · ${reason}` : ""}` : `${s.nodes_ready}/${s.nodes_total} nodes ready · ${s.pods_running} pods running · no open incidents`}
          </span>
          <span className="m" style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--tx3)" }}>{oldest && openCount ? `open for ${hms(oldest)}` : lastChange ? `last change ${age(lastChange.time)} ago` : ""}</span>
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
              <div style={{ padding: "0 14px", fontSize: 11.5, color: "var(--tx3)", position: "relative", zIndex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{k.sub}</div>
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
          <Panel title="Active incidents" note={s.incidents == null ? "pod state · Alertmanager not linked" : `${live.length} alert incident${live.length === 1 ? "" : "s"} · ${s.alerts?.silenced ?? 0} silenced`} right={<a href="#/incidents">Open console</a>} style={{ flex: "2 1 640px" }}>
            <IncidentTable incidents={incidents.slice(0, 6)} pods={problems.slice(0, 6)} linked={s.incidents != null} />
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

      <Row id="ov-ts" title="Utilization and latency" note="2 panels · Flux changes marked">
        <div className="row2">
          <Panel title="CPU utilization by node" note={hottest ? `${hottest.name} running hottest · ${linked ? "Prometheus" : "since page opened"}` : undefined} style={{ flex: "1 1 520px" }}>
            <Chart series={cpu.series} times={cpu.times} ymax={100} unit="%" thr={80} thrLabel="alert 80%" fmt={(v) => `${v.toFixed(1)}%`} marks={changeMarks(s)} />
          </Panel>
          <LatencyPanel style={{ flex: "1 1 520px" }} />
        </div>
      </Row>

      <Row id="ov-inf" title="Infrastructure" note="2 panels">
        <div className="row2">
          <Panel title="Pod map" note={`${s.pods.filter((p) => p.phase === "Running").length} running pods · grouped by node · fill by CPU`} style={{ flex: "2 1 640px" }}>
            <PodMap nodes={s.nodes} pods={s.pods} />
          </Panel>
          <ForecastPanel style={{ flex: "1 1 360px" }} />
        </div>
      </Row>

      <Row id="ov-svc" title="Services and changes" note="2 panels">
        <div className="row2">
          <Panel title="Service endpoints" note="from the Kubernetes API · click an IP to copy" right={<a href="#/services">All services</a>} style={{ flex: "2 1 640px" }}>
            <ServicesTable services={s.services.filter((x) => x.health !== "idle" && x.namespace !== "kube-system" && x.name !== "kubernetes")} nodes={s.nodes} limit={8} />
          </Panel>
          <Panel title="Change and event stream" note="Flux, Helm, Git and Kubernetes warnings" right={<a href="#/incidents">Timeline</a>} style={{ flex: "1 1 360px" }}>
            <Stream items={toStream(s.changes, s.events)} limit={9} />
          </Panel>
        </div>
      </Row>
    </>
  );
}
