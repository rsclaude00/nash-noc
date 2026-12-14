"""Prometheus and Alertmanager clients (plain HTTP inside the cluster).

URLs come from PROM_URL / ALERTMANAGER_URL, set in the deployment, so this public repo carries
no cluster addresses. Unset means "not linked" and the UI says so.
"""
import os
import time

RANGES = {"1h": (3600, 30), "6h": (21600, 120), "24h": (86400, 480), "7d": (604800, 3600)}

NODE = "* on(instance) group_left(nodename) node_uname_info"
FS = 'fstype=~"ext4|xfs|zfs|btrfs"'
Q = {
    "cpu_node": f'(100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{{mode="idle"}}[5m])))) {NODE}',
    "mem_node": f"(100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) {NODE}",
    "cpu_cluster": '100 * (1 - sum(rate(node_cpu_seconds_total{mode="idle"}[5m])) / sum(rate(node_cpu_seconds_total[5m])))',
    "mem_cluster": "100 * (1 - sum(node_memory_MemAvailable_bytes) / sum(node_memory_MemTotal_bytes))",
    "pods_running": 'sum(kube_pod_status_phase{phase="Running"})',
    "pods_problem": 'sum(kube_pod_status_phase{phase=~"Pending|Failed|Unknown"}) + sum(kube_pod_container_status_waiting_reason{reason=~"CrashLoopBackOff|ImagePullBackOff|ErrImagePull|CreateContainerConfigError"} or vector(0))',
    "latency": "max by (path) (probe_duration_seconds{path!=\"\"}) * 1000",
    "probe_ok": "min by (path) (probe_success{path!=\"\"})",
    "fs_avail": f"node_filesystem_avail_bytes{{{FS}}} {NODE}",
    "fs_size": f"node_filesystem_size_bytes{{{FS}}} {NODE}",
    "fs_deriv": f"deriv(node_filesystem_avail_bytes{{{FS}}}[3d]) {NODE}",
    "pvc_used": "max by (namespace, persistentvolumeclaim) (kubelet_volume_stats_used_bytes)",
    "pvc_cap": "max by (namespace, persistentvolumeclaim) (kubelet_volume_stats_capacity_bytes)",
    "pvc_deriv": "max by (namespace, persistentvolumeclaim) (deriv(kubelet_volume_stats_used_bytes[3d]))",
}


class Unlinked(Exception):
    pass


class _Http:
    def __init__(self, base: str | None, ttl: float):
        self.base = (base or "").rstrip("/")
        self.ttl = ttl
        self.cache: dict[str, tuple[float, object]] = {}
        self.http = None
        self.ok: bool | None = None  # last call result, for the footer
        self.err: str | None = None

    async def _get(self, path: str, params: dict) -> object:
        if not self.base:
            raise Unlinked()
        key = path + repr(sorted(params.items()))
        hit = self.cache.get(key)
        if hit and time.monotonic() - hit[0] < self.ttl:
            return hit[1]
        import httpx

        if self.http is None:
            self.http = httpx.AsyncClient(timeout=10.0)
        try:
            r = await self.http.get(self.base + path, params=params)
            r.raise_for_status()
            data = r.json()
            self.ok, self.err = True, None
        except Exception as e:
            self.ok, self.err = False, type(e).__name__
            raise
        self.cache[key] = (time.monotonic(), data)
        return data

    def status(self) -> str:
        if not self.base:
            return "unlinked"
        return "unknown" if self.ok is None else ("ok" if self.ok else "error")


class Prom(_Http):
    def __init__(self):
        super().__init__(os.environ.get("PROM_URL"), ttl=20)

    async def instant(self, q: str) -> list[dict]:
        d = await self._get("/api/v1/query", {"query": q})
        return d["data"]["result"]  # type: ignore[index]

    async def range(self, q: str, rng: str) -> tuple[list[dict], int, int, int]:
        span, step = RANGES.get(rng, RANGES["6h"])
        end = int(time.time()) // step * step
        start = end - span
        d = await self._get("/api/v1/query_range", {"query": q, "start": start, "end": end, "step": step})
        return d["data"]["result"], start, end, step  # type: ignore[index]


class Alerts(_Http):
    def __init__(self):
        super().__init__(os.environ.get("ALERTMANAGER_URL"), ttl=15)

    async def alerts(self) -> list[dict]:
        d = await self._get("/api/v2/alerts", {"active": "true", "silenced": "true", "inhibited": "false"})
        return d  # type: ignore[return-value]


def grid(result: list[dict], label: str, start: int, end: int, step: int) -> dict:
    """Turn a query_range result into {times: [...], series: {name: [v|None ...]}} on a fixed grid."""
    times = list(range(start, end + 1, step))
    idx = {t: i for i, t in enumerate(times)}
    series: dict[str, list] = {}
    for r in result:
        name = r["metric"].get(label) or label
        row = series.setdefault(name, [None] * len(times))
        for t, v in r.get("values", []):
            i = idx.get(int(float(t)))
            if i is not None:
                try:
                    row[i] = round(float(v), 3)
                except ValueError:
                    pass
    return {"times": [t * 1000 for t in times], "series": dict(sorted(series.items()))}
