import { useEffect, useRef, useState } from "react";
import { LiveContext, RANGES, usePoll, type History, type Range, type Sample, type Summary, type Who } from "./api";
import Shell, { type Skin } from "./components/Shell";
import Overview from "./pages/Overview";
import { Diagnostics, Incidents, Infrastructure, Network, NodePage, Services } from "./pages/Pages";

const MAX_SAMPLES = 240; // one hour at the 15 s poll

function loadSkin(): Skin {
  try {
    return localStorage.getItem("nash-noc-skin") === "cyber" ? "cyber" : "classic";
  } catch {
    return "classic";
  }
}

function loadRange(): Range {
  try {
    const r = localStorage.getItem("nash-noc-range");
    return RANGES.some(([k]) => k === r) ? (r as Range) : "6h";
  } catch {
    return "6h";
  }
}

function useHash() {
  const [hash, setHash] = useState(window.location.hash || "#/");
  useEffect(() => {
    const on = () => { setHash(window.location.hash || "#/"); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

export default function App() {
  const [skin, setSkinState] = useState<Skin>(loadSkin);
  const setSkin = (k: Skin) => {
    setSkinState(k);
    try { localStorage.setItem("nash-noc-skin", k); } catch { /* not persisted */ }
  };
  const hash = useHash();
  const { data: summary, error, updated, latency } = usePoll<Summary>("/api/v1/summary", 15000);
  const who = usePoll<Who>("/api/v1/whoami", 300000).data;
  const [range, setRangeState] = useState<Range>(loadRange);
  const setRange = (r: Range) => {
    setRangeState(r);
    try { localStorage.setItem("nash-noc-range", r); } catch { /* not persisted */ }
  };
  const prom = usePoll<History>(`/api/v1/history?range=${range}`, 60000).data;

  // Keep a rolling in-browser history so sparklines and the CPU chart have something to draw
  // until Prometheus is wired in. It is real data, just only since the page was opened.
  const [history, setHistory] = useState<Sample[]>([]);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!summary || !updated || updated === last.current) return;
    last.current = updated;
    const byNode: Record<string, number | null> = {};
    summary.nodes.forEach((n) => { byNode[n.name] = n.cpu_pct; });
    setHistory((h) => [...h, {
      t: updated, cpu: summary.cpu_pct, mem: summary.mem_pct, running: summary.pods_running,
      problems: summary.pods.filter((p) => p.health !== "ok" && p.phase !== "Succeeded").length,
      warnings: summary.warnings_1h, byNode,
    }].slice(-MAX_SAMPLES));
  }, [summary, updated]);

  const path = hash.slice(1).split("?")[0] || "/";
  const node = path.match(/^\/nodes\/(.+)$/);
  let route = "#/", title = "Cluster command", crumbs: [string, string][] = [["Dashboards", "#/"], ["Operations", "#/"]];
  let page = <Overview cy={skin === "cyber"} />;
  if (node) {
    const name = decodeURIComponent(node[1]);
    route = "#/infrastructure"; title = name; crumbs = [["Infrastructure", "#/infrastructure"], ["Nodes", "#/infrastructure"]];
    page = <NodePage key={name} name={name} />;
  } else if (path === "/incidents") {
    route = "#/incidents"; title = "Incident console"; crumbs = [["Operations", "#/"]]; page = <Incidents />;
  } else if (path === "/infrastructure") {
    route = "#/infrastructure"; title = "Infrastructure"; crumbs = [["Dashboards", "#/"]]; page = <Infrastructure />;
  } else if (path === "/services") {
    route = "#/services"; title = "Services"; crumbs = [["Dashboards", "#/"]]; page = <Services />;
  } else if (path === "/network") {
    route = "#/network"; title = "Network"; crumbs = [["Dashboards", "#/"]]; page = <Network />;
  } else if (path === "/diagnostics") {
    route = "#/diagnostics"; title = "Diagnostics"; crumbs = [["Tools", "#/diagnostics"]]; page = <Diagnostics />;
  }

  return (
    <LiveContext.Provider value={{ summary, error, updated, latency, history, who, range, setRange, prom }}>
      <Shell skin={skin} setSkin={setSkin} route={route} title={title} crumbs={crumbs}>
        {page}
      </Shell>
    </LiveContext.Provider>
  );
}
