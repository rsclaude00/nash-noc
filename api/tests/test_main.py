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
