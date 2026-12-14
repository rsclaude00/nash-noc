import { useState } from "react";
import type { Node, Pod, Service } from "../api";

// Cyber-skin "netrun" topology: WAN → gateway → Traefik/MetalLB → nodes, with live node state
// and click-a-node blast radius (what would go down with it).
export default function Topology({ nodes, pods, services }: { nodes: Node[]; pods: Pod[]; services: Service[] }) {
  const [host, setHost] = useState<string | null>(null);
  const traefik = services.find((s) => s.name === "traefik" && s.lb_ips.length);
  const shown = nodes.slice(0, 6);
  const gap = 270 / (shown.length + 1);
  const NY = shown.map((_, i) => Math.round(gap * (i + 1)));
  const box = (y: number) => `M425 ${y - 9} L434 ${y - 18} H550 V${y + 9} L541 ${y + 18} H425 Z`;
  const PAL = ["#00E5FF", "#7CFFCB", "#A98BFF", "#FF5FD2", "#FFE45E", "#7CFFCB"];

  const blast = (name: string) => {
    const mine = pods.filter((p) => p.node === name && p.phase === "Running");
    const only = services.filter((s) => s.nodes.length === 1 && s.nodes[0] === name).map((s) => s.name);
    const ns = [...new Set(mine.map((p) => p.namespace))];
    return only.length
      ? `${only.slice(0, 5).join(", ")}${only.length > 5 ? ` +${only.length - 5}` : ""} lose all endpoints`
      : `${mine.length} pods across ${ns.length} namespaces reschedule; no service loses all endpoints`;
  };

  return (
    <section className="pn" aria-label="Netrun topology">
      <div style={{ padding: "14px 16px 8px" }}>
        <div style={{ position: "relative", width: "100%", maxWidth: 960, margin: "0 auto", aspectRatio: "600 / 270" }}>
          <svg width="100%" height="100%" viewBox="0 0 600 270" role="img" aria-label="Topology: WAN to gateway to Traefik to the cluster nodes">
            <path d="M70 135 H100" stroke="#00E5FF" strokeWidth="1.5" strokeDasharray="4 10" style={{ animation: "flow 1s linear infinite" }} opacity=".85" />
            <path d="M216 135 H262" stroke="#00E5FF" strokeWidth="1.5" strokeDasharray="4 10" style={{ animation: "flow .9s linear infinite" }} />
            {shown.map((n, i) => {
              const on = host === n.name;
              const c = on ? "#FF2E97" : n.health === "bad" ? "#FF4545" : n.pods_unhealthy ? "#FF6B6B" : PAL[i];
              return <path key={n.name} d={`M350 135 C390 135 395 ${NY[i]} 425 ${NY[i]}`} stroke={c} strokeWidth="1.5" strokeDasharray="4 10" fill="none" style={{ animation: `flow ${0.8 + (i % 4) * 0.15}s linear infinite` }} />;
            })}
            <g><path d="M30 120 L40 110 H70 V150 L60 160 H30 Z" fill="#0A1520" stroke="#00E5FF" strokeWidth="1" /><text x="50" y="139" fill="#BFE9F5" fontSize="8.5" textAnchor="middle" letterSpacing="1.5" fontFamily="Chakra Petch, sans-serif">WAN</text></g>
            <g><path d="M100 118 L110 108 H216 V152 L206 162 H100 Z" fill="#0A1520" stroke="#00E5FF" strokeWidth="1" /><text x="158" y="132" fill="#DDF6FF" fontSize="9.5" textAnchor="middle" letterSpacing="1.5" fontFamily="Chakra Petch, sans-serif">GATEWAY</text><text x="158" y="146" fill="#6C8B9C" fontSize="7.5" textAnchor="middle" fontFamily="JetBrains Mono, monospace">LAN</text></g>
            <g><path d="M262 112 L272 102 H350 V158 L340 168 H262 Z" fill="#0A1520" stroke="#FF2E97" strokeWidth="1.2" /><text x="306" y="128" fill="#FFFFFF" fontSize="9.5" textAnchor="middle" letterSpacing="1.5" fontFamily="Chakra Petch, sans-serif">TRAEFIK</text><text x="306" y="141" fill="#FF8BC6" fontSize="7.5" textAnchor="middle" fontFamily="JetBrains Mono, monospace">METALLB</text><text x="306" y="153" fill="#6C8B9C" fontSize="7.5" textAnchor="middle" fontFamily="JetBrains Mono, monospace">{traefik ? traefik.lb_ips[0] : "no LB"}</text></g>
            {shown.map((n, i) => {
              const y = NY[i], on = host === n.name, dim = host && !on;
              const bad = n.health === "bad" || n.pods_unhealthy > 0, warn = !bad && (n.health === "warn" || (n.mem_pct ?? 0) >= 85);
              const stroke = on ? "#FF2E97" : bad ? "#FF4545" : warn ? "#FFB020" : "#1E5B70";
              const sub = n.health === "bad" ? "NOT READY" : n.pods_unhealthy ? `${n.pods_unhealthy} POD${n.pods_unhealthy > 1 ? "S" : ""} FAILING` : warn ? `MEM ${Math.round(n.mem_pct ?? 0)}%` : `CPU ${n.cpu_pct == null ? "—" : Math.round(n.cpu_pct) + "%"} · ${n.roles[n.roles.length - 1].toUpperCase()}`;
              return (
                <g key={n.name} style={{ transition: "opacity .2s", opacity: dim ? 0.3 : 1, filter: on ? "drop-shadow(0 0 6px #FF2E97)" : undefined }}>
                  {(bad || warn) && <circle cx="425" cy={y} r="6" fill="none" stroke={bad ? "#FF4545" : "#FFB020"} strokeWidth="1.5" style={{ transformBox: "fill-box", transformOrigin: "center", animation: `ring ${bad ? 1.4 : 2}s ease-out infinite` }} />}
                  <path d={box(y)} fill={bad ? "#140A0E" : warn ? "#14110A" : "#0A1520"} stroke={stroke} strokeWidth="1.2" />
                  <text x="487" y={y - 2} fill={bad || warn ? "#FFFFFF" : "#DDF6FF"} fontSize="9" textAnchor="middle" letterSpacing="1.2" fontFamily="Chakra Petch, sans-serif">{n.name.toUpperCase()}</text>
                  <text x="487" y={y + 10} fill={bad ? "#FF8B8B" : warn ? "#FFCF70" : "#6C8B9C"} fontSize="7.5" textAnchor="middle" fontFamily="JetBrains Mono, monospace">{sub}</text>
                </g>
              );
            })}
          </svg>
          {shown.map((n, i) => (
            <button key={n.name} aria-label={`Select ${n.name} to show its blast radius`} aria-pressed={host === n.name}
              onClick={() => setHost(host === n.name ? null : n.name)}
              style={{ position: "absolute", left: `${(425 / 600) * 100}%`, top: `${((NY[i] - 18) / 270) * 100}%`, width: `${(125 / 600) * 100}%`, height: `${(36 / 270) * 100}%`, border: 0, padding: 0, background: "transparent", cursor: "pointer" }} />
          ))}
        </div>
        <div className="m" style={{ fontSize: 11, letterSpacing: ".1em", padding: "8px 10px", marginTop: 6, border: `1px solid ${host ? "#5A4416" : "#132131"}`, color: host ? "#FFCF70" : "#6C8B9C", background: host ? "rgba(255,176,32,.06)" : undefined }}>
          {host ? `BLAST RADIUS // ${host.toUpperCase()} DOWN → ${blast(host).toUpperCase()}` : "SELECT A NODE FOR ITS BLAST RADIUS"}
        </div>
      </div>
    </section>
  );
}
