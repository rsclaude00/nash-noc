from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_healthz():
    assert client.get("/healthz").json() == {"ok": True}


def test_version():
    body = client.get("/api/v1/version").json()
    assert "version" in body and "time" in body


def test_whoami_reads_authelia_headers():
    body = client.get("/api/v1/whoami", headers={"Remote-User": "riley", "Remote-Groups": "admins,noc"}).json()
    assert body["user"] == "riley"
    assert body["groups"] == ["admins", "noc"]


def test_whoami_without_headers():
    assert client.get("/api/v1/whoami").json()["user"] is None
