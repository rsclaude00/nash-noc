from datetime import datetime, timezone

from app import shape
from app.fixtures import FIXTURES
from app.quantity import cpu_cores, mem_bytes


def test_quantities():
    assert cpu_cores("250m") == 0.25
    assert cpu_cores("2") == 2
    assert abs(cpu_cores("123456789n") - 0.123456789) < 1e-12
    assert mem_bytes("1Ki") == 1024
    assert mem_bytes("2Gi") == 2 * 1024**3
    assert mem_bytes("1M") == 1e6
    assert mem_bytes(None) == 0


def _view():
    pods = shape.shape_pods(FIXTURES["pods"], FIXTURES["pod_metrics"])
    nodes = shape.shape_nodes(FIXTURES["nodes"], FIXTURES["node_metrics"], pods)
    hosts = shape.service_hostnames(FIXTURES["ingressroutes"], FIXTURES["ingresses"])
    svcs = shape.shape_services(FIXTURES["services"], pods, hosts)
    return pods, nodes, svcs


def test_pod_health():
    pods, _, _ = _view()
    by = {p["name"]: p for p in pods}
    assert by["loki-0"]["health"] == "bad" and by["loki-0"]["status"] == "CrashLoopBackOff"
    assert by["jobradar-29001"]["health"] == "ok"  # completed jobs are not problems
    assert by["noc-api-1"]["health"] == "ok"
    assert pods[0]["name"] == "loki-0"  # worst first


def test_nodes():
    _, nodes, _ = _view()
    assert nodes[0]["name"] == "k3s-master" and nodes[0]["roles"] == ["control-plane"]
    w2 = next(n for n in nodes if n["name"] == "k3s-worker2")
    assert w2["roles"] == ["worker", "dns"]
    assert 0 < w2["cpu_pct"] < 100 and w2["pods"] == 3


def test_services_ips_and_hosts():
    _, _, svcs = _view()
    by = {s["name"]: s for s in svcs}
    assert by["noc-web"]["hostnames"] == ["noc.example.home"]
    assert by["noc-web"]["nodes"] == ["k3s-worker1", "k3s-worker2"]
    assert by["traefik"]["lb_ips"] == ["192.0.2.225"]
    assert by["loki"]["health"] == "bad"
    assert by["kubernetes"]["health"] == "ok" and not by["kubernetes"]["has_selector"]


def test_summary():
    pods, nodes, svcs = _view()
    ev = shape.shape_events(FIXTURES["events"])
    s = shape.summarize(nodes, pods, svcs, ev)
    assert s["nodes_ready"] == 4 and s["status"] == "outage"  # loki: pods exist, none ready
    assert s["pods_problem"] == 1 and s["warnings_1h"] == 1


def test_host_parsing():
    assert shape._hosts_from_match("Host(`a.x`) || Host(`b.x`) && PathPrefix(`/p`)") == ["a.x", "b.x"]
    assert shape._hosts_from_match("Host(`a.x`, `b.x`)") == ["a.x", "b.x"]


def test_old_events_dropped():
    ev = {"items": [{"type": "Warning", "lastTimestamp": "2020-01-01T00:00:00Z", "involvedObject": {}}]}
    assert shape.shape_events(ev, now=datetime.now(timezone.utc)) == []


def test_completed_init_container_is_healthy():
    p = {"metadata": {"namespace": "x", "name": "speaker"}, "spec": {"containers": [{"name": "a"}]},
         "status": {"phase": "Running",
                    "initContainerStatuses": [{"state": {"terminated": {"reason": "Completed", "exitCode": 0}}}],
                    "containerStatuses": [{"ready": True, "restartCount": 8, "state": {"running": {}}}]}}
    v = shape.pod_view(p)
    assert v["health"] == "ok" and v["status"] == "Running"


def test_failed_init_container_is_flagged():
    p = {"metadata": {"namespace": "x", "name": "bad"}, "spec": {"containers": [{"name": "a"}]},
         "status": {"phase": "Pending",
                    "initContainerStatuses": [{"state": {"terminated": {"reason": "Error", "exitCode": 1}}}],
                    "containerStatuses": [{"ready": False, "state": {"waiting": {"reason": "PodInitializing"}}}]}}
    assert shape.pod_view(p)["status"] == "Error"


def test_pod_metrics_attached():
    pods = shape.shape_pods(FIXTURES["pods"], FIXTURES["pod_metrics"])
    by = {p["name"]: p for p in pods}
    assert by["prometheus-0"]["cpu"] == 0.38 and by["loki-0"]["cpu"] is None


def test_service_without_pods_is_idle_not_degraded():
    svc = {"items": [{"metadata": {"namespace": "x", "name": "scaled-down"}, "spec": {"selector": {"app": "gone"}, "ports": []}, "status": {}}]}
    s = shape.shape_services(svc, [], {})[0]
    assert s["health"] == "idle"
    summ = shape.summarize([], [], [s], [])
    assert summ["status"] == "ok" and summ["services_unhealthy"] == 0 and summ["services_idle"] == 1


def test_status_levels():
    def svc(h):
        return {"health": h, "type": "ClusterIP"}
    assert shape.summarize([], [], [svc("ok"), svc("idle")], [])["status"] == "ok"
    assert shape.summarize([], [], [svc("warn")], [])["status"] == "degraded"
    assert shape.summarize([], [], [svc("bad"), svc("warn")], [])["status"] == "outage"
