"""Sample cluster data for local development and tests.

Uses documentation address ranges only (RFC 5737 192.0.2.0/24, 10.0.0.0/24 style cluster IPs).
"""
from datetime import datetime, timedelta, timezone


def _ago(**kw) -> str:
    return (datetime.now(timezone.utc) - timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _node(name, ip, roles, role_label=None, cpu="4", mem="7900Mi", ready=True):
    labels = {f"node-role.kubernetes.io/{r}": "true" for r in roles}
    labels["kubernetes.io/hostname"] = name
    if role_label:
        labels["role"] = role_label
    return {
        "metadata": {"name": name, "labels": labels, "creationTimestamp": _ago(days=210)},
        "spec": {},
        "status": {
            "conditions": [{"type": "Ready", "status": "True" if ready else "False"},
                           {"type": "MemoryPressure", "status": "False"}],
            "addresses": [{"type": "InternalIP", "address": ip}, {"type": "Hostname", "address": name}],
            "allocatable": {"cpu": cpu, "memory": mem, "pods": "110"},
            "nodeInfo": {"kubeletVersion": "v1.34.5+k3s1", "osImage": "Ubuntu 24.04 LTS",
                         "kernelVersion": "6.8.0", "architecture": "amd64",
                         "containerRuntimeVersion": "containerd://2.0"},
        },
    }


def _pod(ns, name, node, app, ip, phase="Running", ready=True, restarts=0, waiting=None, owner="ReplicaSet"):
    state = {"waiting": {"reason": waiting}} if waiting else {"running": {}}
    return {
        "metadata": {"namespace": ns, "name": name, "labels": {"app": app},
                     "creationTimestamp": _ago(hours=30), "ownerReferences": [{"kind": owner}]},
        "spec": {"nodeName": node, "containers": [{"name": app}]},
        "status": {"phase": phase, "podIP": ip,
                   "containerStatuses": [{"ready": ready, "restartCount": restarts, "state": state}]},
    }


def _svc(ns, name, app, cip, typ="ClusterIP", lb=None, port=80):
    s = {"metadata": {"namespace": ns, "name": name},
         "spec": {"type": typ, "clusterIP": cip, "selector": {"app": app} if app else None,
                  "ports": [{"port": port, "protocol": "TCP"}]},
         "status": {}}
    if lb:
        s["status"]["loadBalancer"] = {"ingress": [{"ip": lb}]}
    return s


FIXTURES = {
    "nodes": {"items": [
        _node("k3s-master", "192.0.2.10", ["control-plane", "master"]),
        _node("k3s-worker1", "192.0.2.11", []),
        _node("k3s-worker2", "192.0.2.12", [], "dns"),
        _node("k3s-worker3", "192.0.2.13", [], "observability"),
    ]},
    "node_metrics": {"items": [
        {"metadata": {"name": "k3s-master"}, "usage": {"cpu": "820m", "memory": "3100Mi"}},
        {"metadata": {"name": "k3s-worker1"}, "usage": {"cpu": "1450m", "memory": "4200Mi"}},
        {"metadata": {"name": "k3s-worker2"}, "usage": {"cpu": "600m", "memory": "2500Mi"}},
        {"metadata": {"name": "k3s-worker3"}, "usage": {"cpu": "3100m", "memory": "6900Mi"}},
    ]},
    "pods": {"items": [
        _pod("noc", "noc-api-1", "k3s-worker1", "noc-api", "10.42.1.20"),
        _pod("noc", "noc-web-1", "k3s-worker1", "noc-web", "10.42.1.21"),
        _pod("noc", "noc-web-2", "k3s-worker2", "noc-web", "10.42.2.21"),
        _pod("authelia", "authelia-1", "k3s-worker2", "authelia", "10.42.2.30"),
        _pod("adguard", "adguard-1", "k3s-worker2", "adguard", "10.42.2.40"),
        _pod("monitoring", "grafana-1", "k3s-worker3", "grafana", "10.42.3.10"),
        _pod("monitoring", "prometheus-0", "k3s-worker3", "prometheus", "10.42.3.11", owner="StatefulSet"),
        _pod("monitoring", "loki-0", "k3s-worker3", "loki", "10.42.3.12", restarts=7, ready=False,
             waiting="CrashLoopBackOff", owner="StatefulSet"),
        _pod("jobradar", "jobradar-29001", "k3s-worker1", "jobradar", "10.42.1.50", phase="Succeeded",
             ready=False, owner="Job"),
        _pod("traefik", "traefik-1", "k3s-master", "traefik", "10.42.0.9"),
    ]},
    "services": {"items": [
        _svc("noc", "noc-api", "noc-api", "10.43.0.20", port=8000),
        _svc("noc", "noc-web", "noc-web", "10.43.0.21", port=8080),
        _svc("authelia", "authelia", "authelia", "10.43.0.30", port=9091),
        _svc("adguard", "adguard-dns", "adguard", "10.43.0.40", "LoadBalancer", "192.0.2.227", 53),
        _svc("monitoring", "grafana", "grafana", "10.43.0.50"),
        _svc("monitoring", "loki", "loki", "10.43.0.51", port=3100),
        _svc("traefik", "traefik", "traefik", "10.43.0.9", "LoadBalancer", "192.0.2.225", 443),
        _svc("default", "kubernetes", None, "10.43.0.1", port=443),
    ]},
    "ingressroutes": {"items": [
        {"metadata": {"namespace": "noc"}, "spec": {"routes": [
            {"match": "Host(`noc.example.home`) && PathPrefix(`/api`)", "services": [{"name": "noc-api"}]},
            {"match": "Host(`noc.example.home`)", "services": [{"name": "noc-web"}]}]}},
        {"metadata": {"namespace": "monitoring"}, "spec": {"routes": [
            {"match": "Host(`grafana.example.home`)", "services": [{"name": "grafana"}]}]}},
    ]},
    "ingresses": {"items": []},
    "pod_metrics": {"items": [
        {"metadata": {"namespace": ns, "name": n}, "containers": [{"usage": {"cpu": c, "memory": "64Mi"}}]}
        for ns, n, c in [("noc", "noc-api-1", "4m"), ("noc", "noc-web-1", "1m"), ("noc", "noc-web-2", "1m"),
                         ("authelia", "authelia-1", "3m"), ("adguard", "adguard-1", "12m"),
                         ("monitoring", "grafana-1", "40m"), ("monitoring", "prometheus-0", "380m"),
                         ("traefik", "traefik-1", "25m")]
    ]},
    "events": {"items": [
        {"type": "Warning", "reason": "BackOff", "message": "Back-off restarting failed container loki",
         "count": 14, "lastTimestamp": _ago(minutes=3),
         "involvedObject": {"kind": "Pod", "namespace": "monitoring", "name": "loki-0"}},
        {"type": "Normal", "reason": "Pulled", "message": "ok", "lastTimestamp": _ago(minutes=1),
         "involvedObject": {"kind": "Pod", "namespace": "noc", "name": "noc-api-1"}},
    ]},
}


# ---- Flux objects, alerts and Prometheus samples for fixture mode -------------------------------

FIXTURES["kustomizations"] = {"items": [
    {"metadata": {"name": "apps"}, "status": {"lastAppliedRevision": "main@sha1:4e1c9a2f00aa",
     "conditions": [{"type": "Ready", "status": "True", "lastTransitionTime": _ago(minutes=42),
                     "message": "Applied revision: main@sha1:4e1c9a2f00aa"}]}},
    {"metadata": {"name": "infra-auth"}, "status": {"lastAppliedRevision": "main@sha1:0f8d71dc11bb",
     "conditions": [{"type": "Ready", "status": "True", "lastTransitionTime": _ago(hours=20),
                     "message": "Applied revision: main@sha1:0f8d71dc11bb"}]}},
]}
FIXTURES["helmreleases"] = {"items": [
    {"metadata": {"name": "sealed-secrets"}, "status": {
        "conditions": [{"type": "Ready", "status": "True", "lastTransitionTime": _ago(days=1)}],
        "history": [{"chartName": "sealed-secrets", "chartVersion": "2.22.0", "appVersion": "0.41.2",
                     "status": "deployed", "lastDeployed": _ago(days=1)}]}},
]}
FIXTURES["gitrepositories"] = {"items": [
    {"metadata": {"name": "flux-system"}, "status": {"artifact": {"revision": "main@sha1:4e1c9a2f00aa", "lastUpdateTime": _ago(minutes=43)}}},
]}

_ALERTS = [
    {"labels": {"alertname": "KubePodCrashLooping", "severity": "warning", "namespace": "monitoring", "pod": "loki-0"},
     "annotations": {"summary": "Pod is crash looping.", "description": "Pod monitoring/loki-0 is in waiting state (reason: CrashLoopBackOff).",
                     "runbook_url": "https://runbooks.prometheus-operator.dev/runbooks/kubernetes/kubepodcrashlooping"},
     "startsAt": _ago(minutes=38), "status": {"state": "active"}},
    {"labels": {"alertname": "Watchdog", "severity": "none"}, "annotations": {}, "startsAt": _ago(days=3), "status": {"state": "active"}},
]


class FixtureAlerts:
    async def alerts(self):
        return _ALERTS

    def status(self):
        return "ok"


class FixtureProm:
    import math as _m

    NODES = ["k3s-master", "k3s-worker1", "k3s-worker2", "k3s-worker3"]

    def status(self):
        return "ok"

    def _wave(self, base, amp, seed, n):
        return [max(0.1, base + amp * self._m.sin(i / 7 + seed) + amp * 0.4 * self._m.sin(i / 2.3 + seed * 3)) for i in range(n)]

    async def range(self, q, rng):
        import time

        from .prom import Q, RANGES

        span, step = RANGES[rng]
        end = int(time.time()) // step * step
        start = end - span
        n = span // step + 1
        ts = [start + i * step for i in range(n)]

        def series(labels, vals):
            return {"metric": labels, "values": [[t, str(v)] for t, v in zip(ts, vals)]}

        if q == Q["cpu_node"]:
            res = [series({"nodename": nm}, self._wave(b, 6, i, n)) for i, (nm, b) in enumerate(zip(self.NODES, [20, 34, 15, 72]))]
        elif q == Q["mem_node"]:
            res = [series({"nodename": nm}, self._wave(b, 2, i, n)) for i, (nm, b) in enumerate(zip(self.NODES, [40, 53, 31, 86]))]
        elif q == Q["latency"]:
            paths = [("Gateway DNS", 1.2, 0.4), ("AdGuard DNS", 6, 3), ("Traefik", 0.9, 0.3), ("Internet HTTPS", 24, 8)]
            res = [series({"path": p}, self._wave(b, a, i, n)) for i, (p, b, a) in enumerate(paths)]
        else:
            base = {"cpu_cluster": 37, "mem_cluster": 53, "pods_running": 9, "pods_problem": 1}
            k = next((k for k, v in Q.items() if v == q), "x")
            res = [series({}, [round(v) if k.startswith("pods") else v for v in self._wave(base.get(k, 1), 1, 1, n)])]
        return res, start, end, step

    async def instant(self, q):
        from .prom import Q

        def v(labels, x):
            return {"metric": labels, "value": [0, str(x)]}

        G = 1024**3
        fs = [("k3s-worker3", "/var/lib/longhorn", "/dev/sdb1", 256 * G, 41 * G, -2.6 * G / 86400),
              ("k3s-master", "/", "/dev/sda2", 64 * G, 30 * G, -0.1 * G / 86400),
              ("k3s-worker1", "/var/lib/longhorn", "/dev/sdb1", 256 * G, 160 * G, -0.4 * G / 86400)]
        lab = lambda n, m, d: {"nodename": n, "mountpoint": m, "device": d}  # noqa: E731
        if q == Q["fs_avail"]:
            return [v(lab(n, m, d), a) for n, m, d, s, a, r in fs]
        if q == Q["fs_size"]:
            return [v(lab(n, m, d), s) for n, m, d, s, a, r in fs]
        if q == Q["fs_deriv"]:
            return [v(lab(n, m, d), r) for n, m, d, s, a, r in fs]
        pv = [("monitoring", "storage-loki-0", 50 * G, 38 * G, 1.1 * G / 86400), ("authelia", "authelia-data", 0.25 * G, 0.01 * G, 0)]
        if q == Q["pvc_used"]:
            return [v({"namespace": ns, "persistentvolumeclaim": n}, u) for ns, n, c, u, r in pv]
        if q == Q["pvc_cap"]:
            return [v({"namespace": ns, "persistentvolumeclaim": n}, c) for ns, n, c, u, r in pv]
        if q == Q["pvc_deriv"]:
            return [v({"namespace": ns, "persistentvolumeclaim": n}, r) for ns, n, c, u, r in pv]
        if q == Q["probe_ok"]:
            return [v({"path": p}, 1) for p in ["Gateway DNS", "AdGuard DNS", "Traefik", "Internet HTTPS"]]
        return []
