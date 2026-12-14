from app import ops
from app.fixtures import _ALERTS, FIXTURES


def test_alerts_grouped_and_watchdog_dropped():
    inc = ops.group_alerts(_ALERTS + [dict(_ALERTS[0], labels=dict(_ALERTS[0]["labels"], pod="promtail-x"))])
    assert len(inc) == 1
    g = inc[0]
    assert g["alertname"] == "KubePodCrashLooping" and g["count"] == 2 and g["state"] == "Triggered"
    assert set(g["targets"]) == {"loki-0", "promtail-x"} and g["runbook"]


def test_silenced_incident():
    a = dict(_ALERTS[0], status={"state": "suppressed"})
    assert ops.group_alerts([a])[0]["state"] == "Silenced"


def test_changes_timeline():
    ch = ops.changes(FIXTURES["kustomizations"], FIXTURES["helmreleases"], FIXTURES["gitrepositories"], {"items": []})
    srcs = [c["source"] for c in ch]
    assert {"GIT", "FLUX", "HELM"} <= set(srcs)
    assert ch == sorted(ch, key=lambda c: c["time"], reverse=True)
    apps = next(c for c in ch if c["object"] == "Kustomization/apps")
    assert apps["message"] == "applied main@4e1c9a2" and apps["ok"]


def test_failed_kustomization_shows_message():
    k = {"items": [{"metadata": {"name": "apps"}, "status": {"conditions": [
        {"type": "Ready", "status": "False", "lastTransitionTime": "2026-12-14T08:00:00Z", "message": "kustomize build failed"}]}}]}
    c = ops.changes(k, None, None, None)[0]
    assert not c["ok"] and "kustomize build failed" in c["message"]


def test_days_to_full():
    assert ops.days_to_full(100, 0) is None
    assert ops.days_to_full(86400, 1) == 1
    assert ops.days_to_full(0, 1) == 0.0


def test_forecast_rows():
    import asyncio

    from app.fixtures import FixtureProm
    from app.prom import Q

    p = FixtureProm()
    res = [asyncio.run(p.instant(Q[k])) for k in ["fs_avail", "fs_size", "fs_deriv", "pvc_used", "pvc_cap", "pvc_deriv"]]
    rows = ops.forecast(*res)
    first = rows[0]
    assert first["days_to_full"] is not None and first["days_to_full"] < 20
    assert any(r["kind"] == "pvc" and r["name"] == "storage-loki-0" for r in rows)
    auth = next(r for r in rows if r["name"] == "authelia-data")
    assert auth["days_to_full"] is None
