import { createContext, useContext, useEffect, useRef, useState } from "react";

export type Health = "ok" | "warn" | "bad";

export type Node = {
  name: string; roles: string[]; ready: boolean; schedulable: boolean; pressure: string[]; health: Health;
  ip: string | null; hostname: string | null; kubelet: string; os: string; kernel: string; arch: string; runtime: string;
  cpu_cores: number; cpu_used: number | null; cpu_pct: number | null;
  mem_bytes: number; mem_used: number | null; mem_pct: number | null;
  pods: number; pods_max: number; pods_unhealthy: number; created: string;
};

export type Pod = {
  namespace: string; name: string; phase: string; status: string; health: Health; ready: number; containers: number;
  restarts: number; node: string | null; ip: string | null; owner: string | null; created: string;
  cpu: number | null; mem: number | null;
};

export type Service = {
  namespace: string; name: string; type: string; cluster_ip: string; lb_ips: string[]; ports: string[];
  hostnames: string[]; nodes: string[]; endpoints_ready: number; endpoints_total: number; has_selector: boolean; health: Health;
};

export type KEvent = { time: string; namespace: string; kind: string; object: string; reason: string; message: string; count: number };

export type Summary = {
  status: "ok" | "degraded" | "down";
  nodes_ready: number; nodes_total: number; pods_running: number; pods_total: number; pods_problem: number;
  services_total: number; services_unhealthy: number; loadbalancers: number; namespaces: number; warnings_1h: number;
  metrics_available: boolean; cpu_pct: number | null; mem_pct: number | null;
  nodes: Node[]; events: KEvent[]; pods: Pod[]; services: Service[];
};

export type NodeDetail = { node: Node; pods: Pod[]; services: Service[] };
export type Who = { user: string | null; name: string | null };
export type Sample = { t: number; cpu: number | null; mem: number | null; running: number; problems: number; warnings: number; byNode: Record<string, number | null> };

export function usePoll<T>(url: string, ms = 15000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    setData(null);
    setError(null);
    const load = async () => {
      const t0 = performance.now();
      try {
        const r = await fetch(url, { headers: { Accept: "application/json" } });
        if (r.status === 401 || r.status === 403) {
          window.location.reload(); // session expired: let Authelia take over
          return;
        }
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail || `HTTP ${r.status}`);
        const body = (await r.json()) as T;
        if (alive.current) {
          setData(body);
          setError(null);
          setUpdated(Date.now());
          setLatency(Math.round(performance.now() - t0));
        }
      } catch (e) {
        if (alive.current) setError(e instanceof Error ? e.message : String(e));
      }
    };
    load();
    const t = setInterval(load, ms);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [url, ms]);

  return { data, error, updated, latency };
}

export type Live = {
  summary: Summary | null; error: string | null; updated: number | null; latency: number | null;
  history: Sample[]; who: Who | null;
};

export const LiveContext = createContext<Live>({ summary: null, error: null, updated: null, latency: null, history: [], who: null });
export const useLive = () => useContext(LiveContext);

export function bytes(n: number | null | undefined): string {
  if (n == null) return "—";
  const u = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

export function age(ts: string | number | null | undefined): string {
  if (ts == null) return "—";
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 90) return `${Math.round(s)}s`;
  if (s < 5400) return `${Math.round(s / 60)}m`;
  if (s < 172800) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

export function hms(ts: string | null | undefined): string {
  if (!ts) return "--:--:--";
  const sec = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  const t = [h, m, x].map((v) => String(v).padStart(2, "0")).join(":");
  return d ? `${d}d ${t}` : t;
}

export function clock(d: Date | string, tz = "America/Los_Angeles"): string {
  try {
    return new Date(d).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "--:--:--";
  }
}

export const NODE_COLORS = ["var(--ac)", "var(--n1)", "var(--n2)", "var(--n3)", "var(--s0)", "var(--s1)", "var(--s2)", "var(--s3)"];
export function nodeColor(nodes: { name: string }[] | undefined, name: string | null | undefined): string {
  const i = (nodes ?? []).findIndex((n) => n.name === name);
  return i < 0 ? "var(--tx4)" : NODE_COLORS[i % NODE_COLORS.length];
}

export function copy(text: string) {
  navigator.clipboard?.writeText(text).catch(() => undefined);
}
