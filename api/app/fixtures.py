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
