"""Incidents (from Alertmanager) and the change timeline (from Flux objects and events)."""
from datetime import datetime, timezone

IGNORE_ALERTS = {"Watchdog", "InfoInhibitor"}
FLUX_KINDS = {"Kustomization", "HelmRelease", "GitRepository", "HelmRepository", "HelmChart", "OCIRepository"}


def _ts(s: str | None) -> str | None:
    if not s or s.startswith("0001"):
        return None
    return s


def group_alerts(alerts: list[dict]) -> list[dict]:
    groups: dict[tuple, dict] = {}
    for a in alerts or []:
        lab = a.get("labels") or {}
        name = lab.get("alertname", "Alert")
        if name in IGNORE_ALERTS:
            continue
        sev = lab.get("severity", "warning")
        scope = lab.get("namespace") or lab.get("node") or lab.get("instance") or "cluster"
        key = (name, scope)
        ann = a.get("annotations") or {}
        st = (a.get("status") or {}).get("state", "active")
        g = groups.setdefault(key, {
            "id": f"{name}/{scope}", "alertname": name, "scope": scope, "severity": sev,
            "summary": ann.get("summary") or ann.get("message") or name,
            "description": ann.get("description") or "", "runbook": ann.get("runbook_url"),
            "started": a.get("startsAt"), "count": 0, "active": 0, "silenced": 0, "targets": [],
        })
        g["count"] += 1
        if st == "suppressed":
            g["silenced"] += 1
        else:
            g["active"] += 1
        if sev == "critical":
            g["severity"] = "critical"
        if a.get("startsAt") and (not g["started"] or a["startsAt"] < g["started"]):
            g["started"] = a["startsAt"]
        tgt = lab.get("pod") or lab.get("node") or lab.get("instance") or lab.get("persistentvolumeclaim") or lab.get("job")
        if tgt and tgt not in g["targets"]:
            g["targets"].append(tgt)
    out = list(groups.values())
    for g in out:
        g["state"] = "Silenced" if g["active"] == 0 else "Triggered"
        g["targets"] = g["targets"][:6]
    rank = {"critical": 0, "warning": 1}
    out.sort(key=lambda g: (g["state"] == "Silenced", rank.get(g["severity"], 2), g["started"] or ""))
    return out


def _short(rev: str | None) -> str:
    if not rev:
        return "—"
    branch, _, sha = rev.partition("@")
    sha = sha.split(":")[-1] if sha else branch
    return f"{branch}@{sha[:7]}" if sha != branch else rev[:12]


def _ready(obj: dict) -> dict:
    for c in (obj.get("status") or {}).get("conditions") or []:
        if c.get("type") == "Ready":
            return c
    return {}


def changes(kustomizations: dict, helmreleases: dict, gitrepos: dict, events: dict, limit: int = 60) -> list[dict]:
    out: list[dict] = []
    for g in (gitrepos or {}).get("items") or []:
        art = (g.get("status") or {}).get("artifact") or {}
        if _ts(art.get("lastUpdateTime")):
            out.append({"time": art["lastUpdateTime"], "source": "GIT", "ok": True,
                        "object": f"GitRepository/{g['metadata']['name']}",
                        "message": f"fetched {_short(art.get('revision'))}", "revision": _short(art.get("revision"))})
    for k in (kustomizations or {}).get("items") or []:
        c, st = _ready(k), k.get("status") or {}
        if not _ts(c.get("lastTransitionTime")):
            continue
        ok = c.get("status") == "True"
        rev = _short(st.get("lastAppliedRevision"))
        msg = f"applied {rev}" if ok else (c.get("message") or "reconciliation failed")[:240]
        out.append({"time": c["lastTransitionTime"], "source": "FLUX", "ok": ok,
                    "object": f"Kustomization/{k['metadata']['name']}", "message": msg, "revision": rev})
    for h in (helmreleases or {}).get("items") or []:
        name = h["metadata"]["name"]
        for snap in ((h.get("status") or {}).get("history") or [])[:5]:
            t = _ts(snap.get("lastDeployed")) or _ts(snap.get("firstDeployed"))
            if not t:
                continue
            ok = snap.get("status") in ("deployed", "superseded")
            out.append({"time": t, "source": "HELM", "ok": ok, "object": f"HelmRelease/{name}",
                        "message": f"{snap.get('chartName', name)} {snap.get('chartVersion', '')} ({snap.get('appVersion', '')}) {snap.get('status', '')}".strip(),
                        "revision": snap.get("chartVersion")})
        c = _ready(h)
        if c and c.get("status") == "False" and _ts(c.get("lastTransitionTime")):
            out.append({"time": c["lastTransitionTime"], "source": "HELM", "ok": False, "object": f"HelmRelease/{name}",
                        "message": (c.get("message") or "release failed")[:240], "revision": None})
    for e in (events or {}).get("items") or []:
        obj = e.get("involvedObject") or {}
        if obj.get("kind") not in FLUX_KINDS or e.get("type") != "Warning":
            continue
        t = e.get("lastTimestamp") or e.get("eventTime")
        if t:
            out.append({"time": t, "source": "FLUX", "ok": False, "object": f"{obj['kind']}/{obj.get('name')}",
                        "message": (e.get("message") or e.get("reason") or "")[:240], "revision": None})
    out.sort(key=lambda x: x["time"], reverse=True)
    seen, uniq = set(), []
    for x in out:
        k = (x["time"], x["object"], x["message"])
        if k not in seen:
            seen.add(k)
            uniq.append(x)
    return uniq[:limit]


def days_to_full(free: float, growth_per_s: float) -> float | None:
    """growth_per_s > 0 means usage is rising. None means not filling."""
    if growth_per_s <= 0 or free <= 0:
        return None if free > 0 else 0.0
    return free / growth_per_s / 86400


def forecast(fs_avail, fs_size, fs_deriv, pvc_used, pvc_cap, pvc_deriv) -> list[dict]:
    def by(res, *keys):
        return {tuple(r["metric"].get(k) for k in keys): float(r["value"][1]) for r in res or []}

    rows = []
    fk = ("nodename", "mountpoint", "device")
    size, deriv = by(fs_size, *fk), by(fs_deriv, *fk)
    seen = set()
    for key, avail in by(fs_avail, *fk).items():
        node, mount, dev = key
        if (node, dev) in seen or not size.get(key):
            continue
        seen.add((node, dev))
        total = size[key]
        growth = -deriv.get(key, 0.0)
        d = days_to_full(avail, growth)
        rows.append({"kind": "filesystem", "name": f"{node}:{mount}", "node": node, "sub": dev,
                     "used_pct": round((1 - avail / total) * 100, 1), "size": total,
                     "trend_pct_day": round(growth * 86400 / total * 100, 2), "days_to_full": None if d is None else round(d, 1)})
    pk = ("namespace", "persistentvolumeclaim")
    cap, pd = by(pvc_cap, *pk), by(pvc_deriv, *pk)
    for key, used in by(pvc_used, *pk).items():
        total = cap.get(key)
        if not total:
            continue
        growth = pd.get(key, 0.0)
        d = days_to_full(total - used, growth)
        rows.append({"kind": "pvc", "name": key[1], "node": None, "sub": key[0],
                     "used_pct": round(used / total * 100, 1), "size": total,
                     "trend_pct_day": round(growth * 86400 / total * 100, 2), "days_to_full": None if d is None else round(d, 1)})
    rows.sort(key=lambda r: (r["days_to_full"] is None, r["days_to_full"] or 0, -r["used_pct"]))
    return rows


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
