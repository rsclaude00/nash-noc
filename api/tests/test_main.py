import os

os.environ["NOC_FIXTURES"] = "1"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)


def test_healthz():
    assert client.get("/healthz").json() == {"ok": True}


def test_version():
    body = client.get("/api/v1/version").json()
    assert "version" in body and body["source"] == "fixture"


def test_whoami_reads_authelia_headers():
    body = client.get("/api/v1/whoami", headers={"Remote-User": "riley", "Remote-Groups": "admins,noc"}).json()
    assert body["user"] == "riley"
    assert body["groups"] == ["admins", "noc"]


def test_whoami_without_headers():
    assert client.get("/api/v1/whoami").json()["user"] is None


def test_summary_endpoint_fixture_mode():
    s = client.get("/api/v1/summary").json()
    assert s["nodes_total"] == 4 and s["status"] == "degraded"
    assert s["nodes"][0]["name"] == "k3s-master"


def test_node_detail_and_404():
    d = client.get("/api/v1/nodes/k3s-worker1").json()
    assert d["node"]["name"] == "k3s-worker1" and all("labels" not in p for p in d["pods"])
    assert client.get("/api/v1/nodes/nope").status_code == 404


def test_services_and_pods_endpoints():
    assert any(s["lb_ips"] for s in client.get("/api/v1/services").json())
    assert all(p["namespace"] == "noc" for p in client.get("/api/v1/pods?namespace=noc").json())


def test_summary_has_incidents_and_changes():
    s = client.get("/api/v1/summary").json()
    assert s["alerts"]["warning"] == 1 and s["incidents"][0]["alertname"] == "KubePodCrashLooping"
    assert s["changes"] and s["sources"]["prometheus"] == "ok"


def test_history_latency_forecast():
    h = client.get("/api/v1/history?range=1h").json()
    assert h["linked"] and set(h["cpu_node"]["series"]) >= {"k3s-master", "k3s-worker3"}
    assert len(h["cpu_node"]["times"]) == len(h["cpu_node"]["series"]["k3s-master"])
    lat = client.get("/api/v1/latency?range=6h").json()
    assert "AdGuard DNS" in lat["series"] and lat["up"]["Traefik"] is True
    f = client.get("/api/v1/forecast").json()
    assert f["rows"] and f["window"] == "3d"
    assert client.get("/api/v1/history?range=2y").status_code == 400
