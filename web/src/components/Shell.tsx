import { useEffect, useRef, useState, type ReactNode } from "react";
import { clock, RANGES, useLive, type SourceState } from "../api";
import { toStream } from "./tables";

export type Skin = "classic" | "cyber";

const NAV: [string, string][] = [
  ["Overview", "#/"], ["Incidents", "#/incidents"], ["Infrastructure", "#/infrastructure"],
  ["Services", "#/services"], ["Network", "#/network"], ["Diagnostics", "#/diagnostics"],
];

function useBoot(skin: Skin) {
  const [step, setStep] = useState(-1); // -1 = not booting
  const [fade, setFade] = useState(false);
  const prev = useRef<Skin | null>(null);
  const timers = useRef<number[]>([]);
  const clear = () => { timers.current.forEach((t) => clearTimeout(t)); timers.current = []; };
  const end = () => {
    clear();
    setStep(9);
    setFade(true);
    timers.current.push(window.setTimeout(() => { setStep(-1); setFade(false); }, 450));
  };
  useEffect(() => {
    const was = prev.current;
    prev.current = skin;
    if (skin !== "cyber" || was === "cyber") return;
    let reduce = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { /* ignore */ }
    if (reduce) return;
    clear();
    setFade(false);
    setStep(0);
    for (let i = 1; i <= 9; i++) timers.current.push(window.setTimeout(() => (i === 9 ? end() : setStep(i)), i * 150));
    return clear;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skin]);
  return { step, fade, skip: end };
}

export default function Shell({ skin, setSkin, route, title, crumbs, tools, children }: {
  skin: Skin; setSkin: (s: Skin) => void; route: string; title: string; crumbs: [string, string][];
  tools?: ReactNode; children: ReactNode;
}) {
  const { summary: s, who, latency, error, updated, range, setRange } = useLive();
  const [rangeOpen, setRangeOpen] = useState(false);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const boot = useBoot(skin);
  const cy = skin === "cyber";
  const liveInc = (s?.incidents ?? []).filter((i) => i.state === "Triggered");
  const covered = new Set(liveInc.flatMap((i) => i.targets));
  const problems = liveInc.length + (s?.pods ?? []).filter((p) => p.health !== "ok" && p.phase !== "Succeeded" && !covered.has(p.name)).length;
  const initials = (who?.name || who?.user || "").split(/[\s._-]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const BOOT: [string, string][] = [
    ["NASH//NOC skin swap · netrunner overlay", "i"],
    [`kube-apiserver · ${s ? `${s.nodes_ready}/${s.nodes_total} nodes ready` : "connecting"}`, s && s.nodes_ready === s.nodes_total ? "ok" : "warn"],
    [`workloads · ${s ? `${s.pods_running}/${s.pods_total} pods running` : "…"}`, s && s.pods_problem ? "warn" : "ok"],
    [`metrics-server · ${s?.metrics_available ? "online" : "no data"}`, s?.metrics_available ? "ok" : "warn"],
    [`services · ${s ? `${s.services_total} mapped · ${s.loadbalancers} load balancers` : "…"}`, "ok"],
    [`prometheus · ${s?.sources.prometheus === "ok" ? "linked" : s?.sources.prometheus ?? "…"} · alertmanager · ${s?.sources.alertmanager === "ok" ? "linked" : s?.sources.alertmanager ?? "…"}`, s?.sources.prometheus === "ok" && s?.sources.alertmanager === "ok" ? "ok" : "warn"],
    [`authelia session · operator ${who?.user ?? "unknown"} · forward-auth`, who?.user ? "ok" : "warn"],
    ["read-only service account · no secrets", "ok"],
    ["link established · rendering grid", "go"],
  ];
  const TAG: Record<string, [string, string, string]> = { i: ["      ", "#6C8B9C", "#BFE9F5"], ok: ["[ OK ]", "#B6FF3B", "#BFE9F5"], warn: ["[WARN]", "#FFB020", "#FFCF70"], go: ["  >>  ", "#FF2E97", "#FF8BC6"] };

  const TCOL: Record<string, string> = { ALERT: "#FF8B8B", K8S: "#FFCF70", FLUX: "#00E5FF", HELM: "#A98BFF", GIT: "#7CFFCB" };
  const alertFeed = (s?.incidents ?? []).filter((i) => i.state === "Triggered").map((i) => ({ time: i.started ?? "", source: "ALERT", ok: false, title: i.alertname, message: i.summary }));
  const feed = [...alertFeed, ...toStream(s?.changes ?? [], s?.events ?? [])].slice(0, 14)
    .map((e) => ({ t: e.time ? clock(e.time) : "--:--:--", src: `[${e.source}]`, col: e.ok ? TCOL[e.source] ?? "#BFE9F5" : TCOL[e.source] === "#FFCF70" ? "#FFCF70" : "#FF8B8B", msg: `${e.title} · ${e.message}` }));
  const quiet = { t: clock(now), src: "[OK]", col: "#B6FF3B", msg: "no alerts, changes or warnings" };
  const ticker = feed.length ? feed.concat(feed) : [quiet, quiet];

  const st = (x: SourceState | undefined): [string, string] =>
    x === "ok" ? ["var(--ok)", "live"] : x === "error" ? ["var(--cr)", "unreachable"] : x === "unlinked" ? ["var(--tx4)", "not linked"] : ["var(--tx4)", "checking"];
  const sources: [string, string, string][] = [
    ["Kubernetes API", error ? "var(--cr)" : s ? "var(--ok)" : "var(--tx4)", error ? "error" : latency != null ? `${latency} ms` : "…"],
    ["metrics-server", s?.metrics_available ? "var(--ok)" : "var(--wa)", s?.metrics_available ? "live" : "no data"],
    ["Prometheus", ...st(s?.sources.prometheus)],
    ["Alertmanager", ...st(s?.sources.alertmanager)],
  ];

  return (
    <div className={"sk skroot" + (cy ? " cy" : "")}>
      <div className="fx" aria-hidden="true" /><div className="fx2" aria-hidden="true" />{cy && boot.step >= 0 && <div className="flash" aria-hidden="true" />}

      {cy && boot.step >= 0 && (
        <div role="status" aria-label="Cyber skin boot sequence" style={{ position: "absolute", inset: 0, zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", background: "#05060A", transition: "opacity .45s", opacity: boot.fade ? 0 : 1, pointerEvents: boot.fade ? "none" : undefined }}>
          <div style={{ width: "min(640px, 88%)" }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: ".3em", color: "#FF2E97", marginBottom: 18 }}>NASH//NOC · NETRUNNER SKIN</div>
            {BOOT.slice(0, boot.step).map(([t, k], i) => (
              <div key={i} style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 12.5, lineHeight: 1.9, whiteSpace: "pre", overflow: "hidden", textOverflow: "ellipsis", color: TAG[k][2], textShadow: `0 0 8px ${TAG[k][1]}55` }}>{TAG[k][0]}  {t}</div>
            ))}
            <div style={{ marginTop: 18, height: 3, background: "#0F1B27" }}><div style={{ height: "100%", width: `${(Math.max(0, boot.step) / 9) * 100}%`, background: "linear-gradient(90deg,#00E5FF,#FF2E97)", boxShadow: "0 0 12px #FF2E97", transition: "width .15s" }} /></div>
            <button onClick={boot.skip} style={{ font: "inherit", cursor: "pointer", marginTop: 18, padding: "6px 12px", border: "1px solid #1E3346", background: "#0A1018", color: "#BFE9F5", fontFamily: "'Chakra Petch', sans-serif", letterSpacing: ".14em", textTransform: "uppercase", fontSize: 11.5 }}>Skip</button>
          </div>
        </div>
      )}

      <header style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", minHeight: 48, padding: "0 16px", borderBottom: "1px solid var(--l1)", background: "var(--bar)" }}>
        <a href="#/" style={{ display: "flex", alignItems: "center", gap: 10, paddingRight: 24, color: "var(--tx0)" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 20V4l18 16V4" stroke="#F2F3F5" strokeWidth="2.2" strokeLinejoin="round" /></svg>
          <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: ".14em" }}>NASH</span><span style={{ fontSize: 11, fontWeight: 500, letterSpacing: ".14em", color: "var(--tx3)" }}>NOC</span>
        </a>
        <nav aria-label="Product" style={{ display: "flex", alignItems: "stretch", flexWrap: "wrap" }}>
          {NAV.map(([label, href]) => {
            const on = route === href;
            const badge = label === "Incidents" && problems ? String(problems) : "";
            return (
              <a key={label} href={href} aria-current={on ? "page" : undefined} style={{ display: "flex", alignItems: "center", padding: "0 12px", fontSize: 13, color: on ? "var(--tx0)" : "var(--tx2)", boxShadow: on ? "inset 0 -2px 0 var(--ac)" : undefined, minHeight: 48 }}>
                {label}{badge && <span style={{ marginLeft: 7, fontSize: 10.5, padding: "0 6px", borderRadius: 8, background: "var(--crB)", color: "var(--crT)" }}>{badge}</span>}
              </a>
            );
          })}
        </nav>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div role="group" aria-label="Interface skin" style={{ display: "flex", height: 28, border: "1px solid var(--l3)", borderRadius: 4, overflow: "hidden" }}>
            {(["classic", "cyber"] as Skin[]).map((k) => (
              <button key={k} aria-pressed={skin === k} onClick={() => setSkin(k)} style={{ font: "inherit", cursor: "pointer", display: "flex", alignItems: "center", padding: "0 10px", border: 0, fontSize: 11.5, background: skin === k ? "var(--sel)" : "transparent", color: skin === k ? "var(--selT)" : "var(--tx2)" }}>{k === "classic" ? "Classic" : "Cyber"}</button>
            ))}
          </div>
          <div className="m" aria-label="Clocks" style={{ display: "flex", alignItems: "center", gap: 14, paddingRight: 6, fontSize: 11.5, color: "var(--tx3)" }}>
            <span>UTC <span style={{ color: "var(--tx5)" }}>{clock(now, "UTC")}</span></span><span>PST <span style={{ color: "var(--tx5)" }}>{clock(now)}</span></span>
          </div>
          <a href="#/incidents" className="px" aria-label={`Incidents, ${problems} open`} style={{ position: "relative", width: 32, height: 32 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" /></svg>
            {problems > 0 && <span style={{ position: "absolute", top: 5, right: 6, width: 7, height: 7, borderRadius: "50%", background: "var(--cr)", boxShadow: "0 0 0 2px var(--bar)" }} />}
          </a>
          {initials && <span title={`Signed in as ${who?.user}`} style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--sel)", color: "var(--acT)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600 }}>{initials}</span>}
        </div>
      </header>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "14px 16px 12px" }}>
        <div style={{ flex: "1 1 360px", minWidth: 0 }}>
          <div style={{ fontSize: 12, color: "var(--tx3)" }}>
            {crumbs.map(([l, h]) => <span key={l}><a href={h} style={{ color: "var(--tx2)" }}>{l}</a> <span style={{ padding: "0 4px" }}>/</span> </span>)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 2 }}>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 500, letterSpacing: "-.005em" }}><span className="gl" data-t={title}>{title}</span></h1>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {tools}
          <div style={{ position: "relative" }}>
            <button className="cb" onClick={() => setRangeOpen(!rangeOpen)} aria-expanded={rangeOpen}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></svg>
              {RANGES.find(([k]) => k === range)?.[1]}<span style={{ color: "var(--tx3)" }}>UTC</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {rangeOpen && (
              <div style={{ position: "absolute", right: 0, top: 38, zIndex: 5, width: 220, padding: 6, border: "1px solid var(--l4)", borderRadius: 6, background: "var(--pop)", boxShadow: "0 12px 32px rgba(0,0,0,.45)" }}>
                {RANGES.map(([k, l]) => (
                  <button key={k} onClick={() => { setRange(k); setRangeOpen(false); }} style={{ font: "inherit", display: "block", width: "100%", textAlign: "left", cursor: "pointer", padding: "8px 10px", border: 0, borderRadius: 4, fontSize: 12.5, background: range === k ? "var(--sel)" : "transparent", color: range === k ? "var(--selT)" : "var(--tx)" }}>{l}</button>
                ))}
              </div>
            )}
          </div>
          <span className="cb" aria-label="Auto refresh every 15 seconds" title={updated ? `Updated ${new Date(updated).toLocaleTimeString()}` : undefined} style={{ cursor: "default" }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>15s
          </span>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "0 16px 6px" }}>
        {[["env", "home lab"], ["cluster", "k3s-nash"], ["nodes", s ? String(s.nodes_total) : "…"], ["namespaces", s ? String(s.namespaces) : "…"]].map(([k, v]) => (
          <div key={k} style={{ display: "flex", height: 28, border: "1px solid var(--l3)", borderRadius: 4, overflow: "hidden", fontSize: 12 }}>
            <span style={{ display: "flex", alignItems: "center", padding: "0 9px", background: "var(--pn)", color: "var(--tx2)", borderRight: "1px solid var(--l3)" }}>{k}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 9px" }}>{v}</span>
          </div>
        ))}
      </div>

      <main style={{ flex: 1, padding: "0 16px 20px" }}>
        {error && <div style={{ margin: "8px 0", padding: "8px 12px", border: "1px solid var(--crL)", background: "var(--crP)", color: "var(--crT)", fontSize: 12.5 }}>Live data paused: {error}. Showing the last good reading.</div>}
        {children}
      </main>

      {cy && (
        <div aria-label="Event feed" style={{ position: "relative", zIndex: 4, overflow: "hidden", height: 32, flex: "none", borderTop: "1px solid #142335", background: "rgba(8,11,17,.92)" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, zIndex: 2, display: "flex", alignItems: "center", padding: "0 12px", background: "#FF2E97", color: "#05060A", fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 10.5, letterSpacing: ".22em", clipPath: "polygon(0 0, 100% 0, calc(100% - 10px) 100%, 0 100%)" }}>FEED</div>
          <div className="cytk" style={{ display: "flex", width: "max-content", height: "100%", alignItems: "center", paddingLeft: 70, animation: "tick 48s linear infinite" }}>
            {ticker.map((e, i) => (
              <span key={i} style={{ display: "inline-flex", gap: 10, paddingRight: 42, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, whiteSpace: "nowrap" }}>
                <span style={{ color: "#6C8B9C" }}>{e.t}</span><span style={{ color: e.col }}>{e.src}</span><span style={{ color: "#DDF6FF" }}>{e.msg}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      <footer style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 18, minHeight: 30, padding: "0 16px", borderTop: "1px solid var(--l1)", background: "var(--bar)", fontSize: 11.5, color: "var(--tx3)" }}>
        {sources.map(([n, c, l]) => (
          <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: c }} />{n}<span className="m" style={{ color: "var(--tx4)" }}>{l}</span>
          </span>
        ))}
        <span style={{ marginLeft: "auto" }}>Read-only session · Authelia SSO</span>
      </footer>
    </div>
  );
}
