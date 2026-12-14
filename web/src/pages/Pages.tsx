import { useMemo, useState, type ReactNode } from "react";
import { age, bytes, nodeColor, usePoll, useLive, type NodeDetail } from "../api";
import Gauge, { GaugeGrid } from "../components/Gauge";
import { Panel, Row, Soon } from "../components/Panel";
import PodMap from "../components/PodMap";
import Chart from "../components/Chart";
import { Chip, CopyIP, IncidentTable, PodsTable, ServicesTable, Stream, toStream } from "../components/tables";
import { changeMarks, ForecastPanel, gridSeries, LatencyPanel, Waiting } from "./Overview";

export function Incidents() {
  const { summary: s } = useLive();
  if (!s) return <Waiting />;
  const problems = s.pods.filter((p) => p.health !== "ok" && p.phase !== "Succeeded");
  const badSvcs = s.services.filter((x) => x.health === "bad" || x.health === "warn");
  const inc = s.incidents ?? [];
  return (
    <>
      <Row id="inc-open" title="Open incidents" note={s.incidents == null ? "Alertmanager not linked · pod state only" : `${inc.filter((i) => i.state === "Triggered").length} triggered · ${inc.filter((i) => i.state === "Silenced").length} silenced`}>
        <Panel title="Incidents" note="Alertmanager alerts grouped by alert and scope, plus unhealthy pods no alert covers">
          <IncidentTable incidents={inc} pods={problems} linked={s.incidents != null} />
        </Panel>
      </Row>
      <Row id="inc-chg" title="What changed" note="Flux, Helm and Git · newest first">
        <div className="row2">
          <Panel title="Change timeline" note={`${s.changes.length} recorded changes`} style={{ flex: "1 1 520px" }}>
            <Stream items={toStream(s.changes, [])} />
          </Panel>
          <Panel title="Kubernetes warnings" note={`${s.warnings_1h} in the last hour`} style={{ flex: "1 1 520px" }}>
            <EventsTable />
          </Panel>
        </div>
      </Row>
      <Row id="inc-svc" title="Affected services" note={`${badSvcs.length} services`}>
        <Panel title="Services without healthy endpoints">
          {badSvcs.length ? <ServicesTable services={badSvcs} nodes={s.nodes} /> : <div className="soon"><b>All services have healthy endpoints</b></div>}
        </Panel>
      </Row>
    </>
  );
}

function EventsTable({ filter }: { filter?: (ns: string, obj: string) => boolean }) {
  const { summary: s } = useLive();
  const rows = (s?.events ?? []).filter((e) => !filter || filter(e.namespace, e.object));
  if (!rows.length) return <div className="soon"><b>No warning events</b></div>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="t" style={{ minWidth: 700 }}>
        <thead><tr><th scope="col">When</th><th scope="col">Reason</th><th scope="col">Object</th><th scope="col">Message</th><th scope="col">Count</th></tr></thead>
        <tbody>
          {rows.map((e, i) => (
            <tr key={i}>
              <td className="m">{age(e.time)} ago</td>
              <td><Chip h="warn">{e.reason}</Chip></td>
              <td className="m" style={{ fontSize: 12 }}>{e.kind}/{e.object}<div style={{ color: "var(--tx3)", fontSize: 11 }}>{e.namespace}</div></td>
              <td style={{ whiteSpace: "normal", minWidth: 280 }}>{e.message}</td>
              <td className="m">{e.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Infrastructure() {
  const { summary: s } = useLive();
  const [q, setQ] = useState("");
  const [ns, setNs] = useState("");
  const [bad, setBad] = useState(false);
  const nss = useMemo(() => [...new Set((s?.pods ?? []).map((p) => p.namespace))].sort(), [s]);
  if (!s) return <Waiting />;
  const pods = s.pods.filter((p) => (!ns || p.namespace === ns) && (!bad || p.health !== "ok") && (!q || `${p.name} ${p.node} ${p.ip}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <Row id="inf-nodes" title="Nodes" note={`${s.nodes_ready}/${s.nodes_total} ready · select a node for detail`}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 8 }}>
          {s.nodes.map((n) => (
            <a key={n.name} href={`#/nodes/${n.name}`} className="pn nodecard" aria-label={`${n.name} detail`}>
              <div className="ph">
                <span style={{ width: 8, height: 8, borderRadius: 2, background: nodeColor(s.nodes, n.name) }} />
                <span className="pt">{n.name}</span>
                <span style={{ fontSize: 11.5, color: "var(--tx3)" }}>{n.roles.join(" · ")}</span>
                <span style={{ marginLeft: "auto", paddingRight: 6 }}><Chip h={n.health}>{n.ready ? (n.schedulable ? "Ready" : "Cordoned") : "NotReady"}</Chip></span>
              </div>
              <GaugeGrid items={[
                { key: "c", node: <Gauge label={`CPU · ${n.cpu_cores} cores`} value={n.cpu_pct} /> },
                { key: "m", node: <Gauge label={`Memory · ${bytes(n.mem_bytes)}`} value={n.mem_pct} /> },
              ]} />
              <div className="m" style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "10px 14px", borderTop: "1px solid var(--l1)", fontSize: 11.5, color: "var(--tx2)" }}>
                <span>{n.ip}</span><span>{n.pods} pods{n.pods_unhealthy ? <span style={{ color: "var(--crT)" }}> · {n.pods_unhealthy} unhealthy</span> : null}</span><span>{n.kubelet}</span>
              </div>
            </a>
          ))}
        </div>
      </Row>
      <Row id="inf-map" title="Pod map" note="grouped by node · fill by CPU">
        <Panel title="Pod map" note={`${s.pods_running} running pods`}><PodMap nodes={s.nodes} pods={s.pods} /></Panel>
      </Row>
      <Row id="inf-pods" title="Pods" note={`${pods.length} of ${s.pods.length}`}>
        <Panel title="All pods" right={
          <>
            <input className="inp" placeholder="Search name, node, IP" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
            <select className="inp" value={ns} onChange={(e) => setNs(e.target.value)}>
              <option value="">All namespaces</option>
              {nss.map((n) => <option key={n}>{n}</option>)}
            </select>
            <label style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--tx2)" }}><input type="checkbox" checked={bad} onChange={(e) => setBad(e.target.checked)} />Problems only</label>
          </>
        }>
          <PodsTable pods={pods} nodes={s.nodes} />
        </Panel>
      </Row>
    </>
  );
}

export function NodePage({ name }: { name: string }) {
  const { summary: s, prom } = useLive();
  const { data, error } = usePoll<NodeDetail>(`/api/v1/nodes/${encodeURIComponent(name)}`);
  if (!data || !s) return error ? <div className="soon"><b>Couldn't load {name}</b><span>{error}</span></div> : <Waiting />;
  const n = data.node;
  const unhealthy = data.pods.filter((p) => p.health !== "ok" && p.phase !== "Succeeded");
  const stats: [string, string, string][] = [
    ["Status", n.ready ? (n.schedulable ? "Ready" : "Cordoned") : "NotReady", n.ready ? "var(--okT)" : "var(--crT)"],
    ["Pods", `${n.pods}`, "var(--tx0)"],
    ["Unhealthy pods", `${unhealthy.length}`, unhealthy.length ? "var(--crT)" : "var(--tx0)"],
    ["Pressure", n.pressure.length ? n.pressure.join(", ") : "None", n.pressure.length ? "var(--waT)" : "var(--tx0)"],
    ["Services backed", `${data.services.length}`, "var(--tx0)"],
    ["Age", age(n.created), "var(--tx0)"],
  ];
  return (
    <>
      <Row id="nd-health" title="Node health" note="6 panels">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
          {stats.map(([l, v, c]) => (
            <div className="pn" key={l} style={{ height: 88 }}>
              <div style={{ padding: "12px 14px 0", fontSize: 12, color: "var(--tx2)" }}>{l}</div>
              <div className="n" style={{ padding: "2px 14px", fontSize: 24, fontWeight: 300, color: c }}>{v}</div>
            </div>
          ))}
        </div>
      </Row>
      {prom?.linked && (
        <Row id="nd-ts" title="Utilization over time" note={`Prometheus · ${prom.range} · Flux changes marked`}>
          <div className="row2">
            {([["CPU", prom.cpu_node], ["Memory", prom.mem_node]] as const).map(([label, g]) => {
              const { series, times } = gridSeries(g, () => nodeColor(s.nodes, n.name));
              return (
                <Panel key={label} title={`${label} utilization`} style={{ flex: "1 1 480px" }}>
                  <Chart series={series.filter((x) => x.name === n.name)} times={times} ymax={100} unit="%" thr={label === "CPU" ? 80 : 85} thrLabel={`alert ${label === "CPU" ? 80 : 85}%`} fmt={(v) => `${v.toFixed(1)}%`} marks={changeMarks(s)} empty={`No ${label.toLowerCase()} series for ${n.name} in Prometheus`} />
                </Panel>
              );
            })}
          </div>
        </Row>
      )}
      <Row id="nd-sat" title="Saturation" note="resource instruments">
        <Panel title="Resource instruments" note="metrics-server · live">
          <GaugeGrid items={[
            { key: "c", node: <Gauge label={`CPU · ${n.cpu_used?.toFixed(2) ?? "—"} of ${n.cpu_cores} cores`} value={n.cpu_pct} /> },
            { key: "m", node: <Gauge label={`Memory · ${bytes(n.mem_used)} of ${bytes(n.mem_bytes)}`} value={n.mem_pct} /> },
            { key: "p", node: <Gauge label="Pods" value={n.pods} max={n.pods_max || 110} fmt={(v) => `${Math.round(v)}`} maxLabel={String(n.pods_max || 110)} midLabel={String(Math.round((n.pods_max || 110) / 2))} /> },
          ]} />
        </Panel>
      </Row>
      <Row id="nd-id" title="Identity and storage" note="2 panels">
        <div className="row2">
          <Panel title="Identity and addresses" style={{ flex: "1 1 420px" }}>
            <table className="t"><tbody>
              {([["Internal IP", n.ip ? <CopyIP ip={n.ip} /> : "—"], ["Hostname", n.hostname], ["Roles", n.roles.join(", ")], ["Kubelet", n.kubelet], ["Runtime", n.runtime], ["OS", n.os], ["Kernel", n.kernel], ["Architecture", n.arch]] as [string, ReactNode][]).map(([k, v]) => (
                <tr key={k}><th scope="row" style={{ fontWeight: 400, color: "var(--tx2)", width: 140 }}>{k}</th><td className="m" style={{ fontSize: 12, whiteSpace: "normal" }}>{v}</td></tr>
              ))}
            </tbody></table>
          </Panel>
          <ForecastPanel node={n.name} style={{ flex: "1 1 360px" }} />
        </div>
      </Row>
      <Row id="nd-wl" title="Workloads" note="2 panels">
        <Panel title="Pods" note={`${data.pods.length} on this node`}><PodsTable pods={data.pods} nodes={s.nodes} showNode={false} /></Panel>
        <div style={{ height: 8 }} />
        <Panel title="Events" note="warnings for pods on this node · last hour">
          <EventsTable filter={(ns, obj) => data.pods.some((p) => p.namespace === ns && p.name === obj) || obj === n.name} />
        </Panel>
      </Row>
    </>
  );
}

export function Services() {
  const { summary: s } = useLive();
  const [q, setQ] = useState("");
  const [sys, setSys] = useState(true);
  const [showIdle, setShowIdle] = useState(false);
  if (!s) return <Waiting />;
  const idle = s.services.filter((x) => x.health === "idle");
  const rows = s.services.filter((x) => (showIdle || x.health !== "idle") && (!sys || (x.namespace !== "kube-system" && x.name !== "kubernetes")) &&
    (!q || `${x.name} ${x.namespace} ${x.hostnames.join(" ")} ${x.lb_ips.join(" ")} ${x.cluster_ip}`.toLowerCase().includes(q.toLowerCase())));
  const lbs = s.services.filter((x) => x.lb_ips.length && x.health !== "idle");
  return (
    <>
      <Row id="svc-lb" title="Entry points" note={`${lbs.length} LoadBalancer services`}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
          {lbs.map((x) => (
            <div className="pn" key={x.namespace + x.name} style={{ padding: "12px 14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ fontWeight: 500 }}>{x.name}</span><span style={{ marginLeft: "auto" }}><Chip h={x.health}>{x.endpoints_ready}/{x.endpoints_total}</Chip></span></div>
              <div className="m" style={{ fontSize: 22, fontWeight: 300, margin: "6px 0 2px" }}>{x.lb_ips.join(", ")}</div>
              <div className="m" style={{ fontSize: 11, color: "var(--tx3)" }}>{x.namespace} · {x.ports.join(", ")}</div>
            </div>
          ))}
        </div>
      </Row>
      <Row id="svc-all" title="Service endpoints" note={`${rows.length} of ${s.services.length}`}>
        <Panel title="All services" note="hostname, load balancer IP, ClusterIP and backing nodes" right={
          <>
            <input className="inp" placeholder="Search name, host, IP" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
            <label style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--tx2)" }}><input type="checkbox" checked={sys} onChange={(e) => setSys(e.target.checked)} />Hide system</label>
          </>
        }>
          <ServicesTable services={rows} nodes={s.nodes} />
          {idle.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderTop: "1px solid var(--l1)", fontSize: 12, color: "var(--tx3)" }}>
              <span>{idle.length} service{idle.length > 1 ? "s have" : " has"} no pods (scaled to zero, scheduled jobs between runs, or leftovers)</span>
              <button className="cb" onClick={() => setShowIdle(!showIdle)} style={{ marginLeft: "auto", height: 26 }}>{showIdle ? "Hide" : "Show"}</button>
            </div>
          )}
        </Panel>
      </Row>
    </>
  );
}

export function Network() {
  return (
    <Row id="net" title="Network health" note="blackbox exporter probes from inside the cluster">
      <div className="row2">
        <LatencyPanel title="Probe latency by path" style={{ flex: "2 1 640px" }} />
        <Panel title="Interfaces and throughput" style={{ flex: "1 1 360px" }}><Soon what="Per-node and WAN throughput" when="a later milestone" /></Panel>
      </div>
    </Row>
  );
}

export function Diagnostics() {
  return (
    <Row id="diag" title="Run a diagnostic" note="planned">
      <div className="row2">
        <Panel title="Configure" style={{ flex: "1 1 360px" }}><Soon what="Ping, DNS lookup, traceroute, TCP check and iperf from inside the cluster" when="the diagnostics milestone" /></Panel>
        <Panel title="Terminal" style={{ flex: "2 1 560px" }}><Soon what="Live output from sandboxed, allowlisted test jobs" when="the diagnostics milestone" /></Panel>
      </div>
    </Row>
  );
}
