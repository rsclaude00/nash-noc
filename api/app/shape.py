"""Turn raw Kubernetes API objects into the small, flat shapes the UI needs.

Pure functions: no I/O, so they're easy to test with fixtures.
"""
import re
from datetime import datetime, timezone

from .quantity import cpu_cores, mem_bytes

BAD_REASONS = {
    "CrashLoopBackOff", "ImagePullBackOff", "ErrImagePull", "CreateContainerConfigError",
    "CreateContainerError", "InvalidImageName", "OOMKilled", "Error", "RunContainerError",
}
HOST_RE = re.compile(r"Host\(([^)]*)\)")
TICK_RE = re.compile(r"`([^`]+)`")


def _items(obj):
    return (obj or {}).get("items") or []


def _meta(o):
    return o.get("metadata") or {}


def node_roles(labels: dict) -> list[str]:
    roles = {k.split("/", 1)[1] for k in labels if k.startswith("node-role.kubernetes.io/")}
    if "control-plane" in roles:
        roles -= {"master", "etcd"}
    out = sorted(r for r in roles if r) or ["worker"]
    if labels.get("role"):
        out.append(labels["role"])
    return out


def pod_view(p: dict) -> dict:
    m, spec, st = _meta(p), p.get("spec") or {}, p.get("status") or {}
    cs = st.get("containerStatuses") or []
    total = len(spec.get("containers") or []) or len(cs)
    ready = sum(1 for c in cs if c.get("ready"))
    restarts = sum(int(c.get("restartCount") or 0) for c in cs)
    phase = st.get("phase") or "Unknown"
    reason = None
    for c in (st.get("initContainerStatuses") or []) + cs:
        state = c.get("state") or {}
        if "waiting" in state and state["waiting"].get("reason"):
            reason = state["waiting"]["reason"]
            break
        term = state.get("terminated")
        # A container that exited 0 (e.g. a finished init container) is normal, not a problem.
        if term and term.get("exitCode", 0) != 0 and phase != "Succeeded":
            reason = term.get("reason") or "Error"
            break
    if m.get("deletionTimestamp"):
        reason = "Terminating"
    status = reason or st.get("reason") or phase

    if phase == "Succeeded":
        health = "ok"
    elif phase == "Failed" or (reason in BAD_REASONS):
        health = "bad"
    elif phase == "Running" and ready == total and not reason:
        health = "ok"
    else:
        health = "warn"
    owners = m.get("ownerReferences") or []
    return {
        "namespace": m.get("namespace"),
        "name": m.get("name"),
        "phase": phase,
        "status": status,
        "health": health,
        "ready": ready,
        "containers": total,
        "restarts": restarts,
        "node": spec.get("nodeName"),
        "ip": st.get("podIP"),
        "owner": owners[0].get("kind") if owners else None,
        "created": m.get("creationTimestamp"),
        "labels": m.get("labels") or {},
    }


def shape_pods(pods: dict, pod_metrics: dict | None = None) -> list[dict]:
    use = {}
    for i in _items(pod_metrics):
        m = _meta(i)
        cs = i.get("containers") or []
        use[(m.get("namespace"), m.get("name"))] = (
            sum(cpu_cores((c.get("usage") or {}).get("cpu")) for c in cs),
            sum(mem_bytes((c.get("usage") or {}).get("memory")) for c in cs),
        )
    out = []
    for p in _items(pods):
        v = pod_view(p)
        u = use.get((v["namespace"], v["name"]))
        v["cpu"] = round(u[0], 4) if u else None
        v["mem"] = u[1] if u else None
        out.append(v)
    out.sort(key=lambda p: ({"bad": 0, "warn": 1, "ok": 2}[p["health"]], p["namespace"] or "", p["name"] or ""))
    return out


def shape_nodes(nodes: dict, node_metrics: dict, pods: list[dict]) -> list[dict]:
    usage = {_meta(i).get("name"): i.get("usage") or {} for i in _items(node_metrics)}
    out = []
    for n in _items(nodes):
        m, st, spec = _meta(n), n.get("status") or {}, n.get("spec") or {}
        name = m.get("name")
        conds = {c.get("type"): c.get("status") for c in st.get("conditions") or []}
        addrs = {a.get("type"): a.get("address") for a in st.get("addresses") or []}
        info = st.get("nodeInfo") or {}
        alloc = st.get("allocatable") or {}
        cpu_alloc = cpu_cores(alloc.get("cpu"))
        mem_alloc = mem_bytes(alloc.get("memory"))
        u = usage.get(name)
        cpu_used = cpu_cores(u.get("cpu")) if u else None
        mem_used = mem_bytes(u.get("memory")) if u else None
        on_node = [p for p in pods if p["node"] == name and p["phase"] in ("Running", "Pending")]
        ready = conds.get("Ready") == "True"
        pressure = [t for t in ("MemoryPressure", "DiskPressure", "PIDPressure") if conds.get(t) == "True"]
        out.append({
            "name": name,
            "roles": node_roles(m.get("labels") or {}),
            "ready": ready,
            "schedulable": not spec.get("unschedulable", False),
            "pressure": pressure,
            "health": "bad" if not ready else ("warn" if pressure or spec.get("unschedulable") else "ok"),
            "ip": addrs.get("InternalIP"),
            "hostname": addrs.get("Hostname"),
            "kubelet": info.get("kubeletVersion"),
            "os": info.get("osImage"),
            "kernel": info.get("kernelVersion"),
            "arch": info.get("architecture"),
            "runtime": info.get("containerRuntimeVersion"),
            "cpu_cores": cpu_alloc,
            "cpu_used": cpu_used,
            "cpu_pct": round(cpu_used / cpu_alloc * 100, 1) if cpu_used is not None and cpu_alloc else None,
            "mem_bytes": mem_alloc,
            "mem_used": mem_used,
            "mem_pct": round(mem_used / mem_alloc * 100, 1) if mem_used is not None and mem_alloc else None,
            "pods": len(on_node),
            "pods_max": int(alloc.get("pods") or 0),
            "pods_unhealthy": sum(1 for p in on_node if p["health"] != "ok"),
            "created": m.get("creationTimestamp"),
        })
    out.sort(key=lambda n: (0 if "control-plane" in n["roles"] else 1, n["name"]))
    return out


def _hosts_from_match(match: str) -> list[str]:
    hosts = []
    for inner in HOST_RE.findall(match or ""):
        hosts += TICK_RE.findall(inner)
    return hosts


def service_hostnames(ingressroutes: dict, ingresses: dict) -> dict[tuple, set]:
    """Map (namespace, service) -> hostnames that route to it (Traefik IngressRoutes + Ingresses)."""
    out: dict[tuple, set] = {}
    for ir in _items(ingressroutes):
        ns = _meta(ir).get("namespace")
        for route in (ir.get("spec") or {}).get("routes") or []:
            hosts = _hosts_from_match(route.get("match", ""))
            for svc in route.get("services") or []:
                if svc.get("kind", "Service") != "Service":
                    continue
                key = (svc.get("namespace") or ns, svc.get("name"))
                out.setdefault(key, set()).update(hosts)
    for ing in _items(ingresses):
        ns = _meta(ing).get("namespace")
        for rule in (ing.get("spec") or {}).get("rules") or []:
            for path in ((rule.get("http") or {}).get("paths")) or []:
                name = (((path.get("backend") or {}).get("service")) or {}).get("name")
                if name and rule.get("host"):
                    out.setdefault((ns, name), set()).add(rule["host"])
    return out


def shape_services(services: dict, pods: list[dict], hostnames: dict) -> list[dict]:
    out = []
    for s in _items(services):
        m, spec, st = _meta(s), s.get("spec") or {}, s.get("status") or {}
        ns, name = m.get("namespace"), m.get("name")
        selector = spec.get("selector") or {}
        backing = []
        if selector:
            backing = [
                p for p in pods
                if p["namespace"] == ns and p["phase"] in ("Running", "Pending")
                and all(p["labels"].get(k) == v for k, v in selector.items())
            ]
        ready = sum(1 for p in backing if p["health"] == "ok")
        if not selector:
            health = "ok"
        elif not backing:
            health = "idle"  # nothing scheduled behind it (scaled to 0, unused): not an incident
        elif ready == 0:
            health = "bad"
        elif ready < len(backing):
            health = "warn"
        else:
            health = "ok"
        lb = [i.get("ip") or i.get("hostname") for i in (st.get("loadBalancer") or {}).get("ingress") or []]
        ports = []
        for p in spec.get("ports") or []:
            txt = f"{p.get('port')}/{p.get('protocol', 'TCP')}"
            if p.get("nodePort"):
                txt += f" (node {p['nodePort']})"
            ports.append(txt)
        out.append({
            "namespace": ns,
            "name": name,
            "type": spec.get("type", "ClusterIP"),
            "cluster_ip": spec.get("clusterIP") if spec.get("clusterIP") != "None" else "headless",
            "lb_ips": [x for x in lb if x],
            "ports": ports,
            "hostnames": sorted(hostnames.get((ns, name), set())),
            "nodes": sorted({p["node"] for p in backing if p["node"]}),
            "endpoints_ready": ready,
            "endpoints_total": len(backing),
            "has_selector": bool(selector),
            "health": health,
        })
    out.sort(key=lambda s: ({"bad": 0, "warn": 1, "ok": 2, "idle": 3}[s["health"]], s["namespace"], s["name"]))
    return out


def _ts(e: dict):
    return e.get("lastTimestamp") or e.get("eventTime") or (e.get("metadata") or {}).get("creationTimestamp") or ""


def shape_events(events: dict, limit: int = 50, max_age_s: int = 3600, now: datetime | None = None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    out = []
    for e in _items(events):
        if e.get("type") != "Warning":
            continue
        ts = _ts(e)
        try:
            age = (now - datetime.fromisoformat(ts.replace("Z", "+00:00"))).total_seconds()
        except ValueError:
            continue
        if age > max_age_s:
            continue
        obj = e.get("involvedObject") or {}
        out.append({
            "time": ts,
            "namespace": obj.get("namespace") or _meta(e).get("namespace"),
            "kind": obj.get("kind"),
            "object": obj.get("name"),
            "reason": e.get("reason"),
            "message": (e.get("message") or "")[:300],
            "count": e.get("count") or 1,
        })
    out.sort(key=lambda x: x["time"], reverse=True)
    return out[:limit]


def summarize(nodes: list[dict], pods: list[dict], services: list[dict], events: list[dict]) -> dict:
    cpu_total = sum(n["cpu_cores"] for n in nodes)
    mem_total = sum(n["mem_bytes"] for n in nodes)
    cpu_used = sum(n["cpu_used"] or 0 for n in nodes)
    mem_used = sum(n["mem_used"] or 0 for n in nodes)
    metrics = any(n["cpu_used"] is not None for n in nodes)
    problems = [p for p in pods if p["health"] != "ok"]
    return {
        "nodes_ready": sum(1 for n in nodes if n["ready"]),
        "nodes_total": len(nodes),
        "pods_running": sum(1 for p in pods if p["phase"] == "Running"),
        "pods_total": len(pods),
        "pods_problem": len(problems),
        "services_total": len(services),
        "services_unhealthy": sum(1 for s in services if s["health"] in ("bad", "warn")),
        "services_idle": sum(1 for s in services if s["health"] == "idle"),
        "loadbalancers": sum(1 for s in services if s["type"] == "LoadBalancer"),
        "namespaces": len({p["namespace"] for p in pods}),
        "warnings_1h": len(events),
        "metrics_available": metrics,
        "cpu_pct": round(cpu_used / cpu_total * 100, 1) if metrics and cpu_total else None,
        "mem_pct": round(mem_used / mem_total * 100, 1) if metrics and mem_total else None,
        "problems": [
            {k: p[k] for k in ("namespace", "name", "status", "health", "node", "restarts")} for p in problems[:25]
        ],
        # Red/yellow/green. Node down > outage (a service with pods but none ready) > degraded (any
        # unhealthy pod or partly-ready service) > ok. Alerts are folded in by the API. Idle services
        # (no pods at all) never count.
        "status": ("down" if any(not n["ready"] for n in nodes)
                   else "outage" if any(s["health"] == "bad" for s in services)
                   else "degraded" if problems or any(s["health"] == "warn" for s in services)
                   else "ok"),
    }
