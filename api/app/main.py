"""NASH NOC API. Read-only by design: no endpoint here changes the cluster."""
import asyncio
import os
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Request

from . import ops, shape
from .k8s import FixtureClient, KubeError, make_client
from .prom import Q, RANGES, Alerts, Prom, Unlinked, grid

VERSION = os.environ.get("NOC_VERSION", "dev")

app = FastAPI(title="NASH NOC API", version=VERSION, docs_url="/api/docs", openapi_url="/api/openapi.json")
kube = make_client()
if isinstance(kube, FixtureClient):
    from .fixtures import FixtureAlerts, FixtureProm

    prom, am = FixtureProm(), FixtureAlerts()
else:
    prom, am = Prom(), Alerts()


async def raw() -> dict:
    try:
        return await kube.snapshot()
    except KubeError as e:
        raise HTTPException(502, f"Kubernetes API: {e}")
    except Exception as e:  # network errors, timeouts
        raise HTTPException(502, f"Kubernetes API unreachable: {type(e).__name__}")


async def view() -> dict:
    r = await raw()
    pods = shape.shape_pods(r["pods"], r.get("pod_metrics"))
    nodes = shape.shape_nodes(r["nodes"], r["node_metrics"], pods)
    hosts = shape.service_hostnames(r["ingressroutes"], r["ingresses"])
    services = shape.shape_services(r["services"], pods, hosts)
    events = shape.shape_events(r["events"])
    changes = ops.changes(r.get("kustomizations"), r.get("helmreleases"), r.get("gitrepositories"), r["events"])
    return {"pods": pods, "nodes": nodes, "services": services, "events": events, "changes": changes}


async def incidents() -> list[dict] | None:
    """Grouped Alertmanager incidents, or None when Alertmanager isn't linked or reachable."""
    try:
        return ops.group_alerts(await am.alerts())
    except Exception:
        return None


def sources() -> dict:
    return {"prometheus": prom.status(), "alertmanager": am.status()}


def _public_pod(p: dict) -> dict:
    return {k: v for k, v in p.items() if k != "labels"}


def _range(r: str) -> str:
    if r not in RANGES:
        raise HTTPException(400, f"range must be one of {', '.join(RANGES)}")
    return r


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.get("/api/v1/version")
def version():
    return {"version": VERSION, "time": datetime.now(timezone.utc).isoformat(),
            "source": type(kube).__name__.replace("Client", "").lower()}


@app.get("/api/v1/whoami")
def whoami(request: Request):
    # Authelia's forward-auth sets these headers; anything reaching us went through it.
    return {
        "user": request.headers.get("Remote-User"),
        "name": request.headers.get("Remote-Name"),
        "groups": [g for g in request.headers.get("Remote-Groups", "").split(",") if g],
    }


async def prom_ping() -> None:
    """Touch Prometheus so the footer reports its real state from the first page load."""
    try:
        await prom.instant("vector(1)")
    except Exception:
        pass


@app.get("/api/v1/summary")
async def summary():
    v, inc, _ = await asyncio.gather(view(), incidents(), prom_ping())
    s = shape.summarize(v["nodes"], v["pods"], v["services"], v["events"])
    live = [i for i in (inc or []) if i["state"] == "Triggered"]
    s["alerts"] = None if inc is None else {
        "critical": sum(1 for i in live if i["severity"] == "critical"),
        "warning": sum(1 for i in live if i["severity"] != "critical"),
        "silenced": sum(1 for i in inc if i["state"] == "Silenced"),
    }
    if s["status"] != "down" and any(i["severity"] == "critical" for i in live):
        s["status"] = "outage"
    elif live and s["status"] == "ok":
        s["status"] = "degraded"
    s["incidents"] = inc
    s["nodes"] = v["nodes"]
    s["events"] = v["events"][:20]
    s["changes"] = v["changes"][:20]
    s["pods"] = [_public_pod(p) for p in v["pods"]]
    s["services"] = v["services"]
    s["sources"] = sources()
    return s


@app.get("/api/v1/nodes")
async def nodes():
    return (await view())["nodes"]


@app.get("/api/v1/nodes/{name}")
async def node(name: str):
    v = await view()
    match = [n for n in v["nodes"] if n["name"] == name]
    if not match:
        raise HTTPException(404, "no such node")
    return {
        "node": match[0],
        "pods": [_public_pod(p) for p in v["pods"] if p["node"] == name],
        "services": [s for s in v["services"] if name in s["nodes"]],
    }


@app.get("/api/v1/services")
async def services():
    return (await view())["services"]


@app.get("/api/v1/pods")
async def pods(namespace: str | None = None):
    return [_public_pod(p) for p in (await view())["pods"] if not namespace or p["namespace"] == namespace]


@app.get("/api/v1/events")
async def events():
    return (await view())["events"]


@app.get("/api/v1/changes")
async def changes():
    return (await view())["changes"]


async def _prom(fn):
    try:
        return {"linked": True, **(await fn())}
    except Unlinked:
        return {"linked": False}
    except Exception as e:
        raise HTTPException(502, f"Prometheus: {type(e).__name__}")


@app.get("/api/v1/history")
async def history(range: str = "6h"):
    rng = _range(range)

    async def go():
        keys = ["cpu_node", "mem_node", "cpu_cluster", "mem_cluster", "pods_running", "pods_problem"]
        res = await asyncio.gather(*(prom.range(Q[k], rng) for k in keys))
        out = {}
        for k, (result, start, end, step) in zip(keys, res):
            out[k] = grid(result, "nodename" if k.endswith("_node") else k, start, end, step)
        return {"range": rng, **out}

    return await _prom(go)


@app.get("/api/v1/latency")
async def latency(range: str = "6h"):
    rng = _range(range)

    async def go():
        (result, start, end, step), ok = await asyncio.gather(prom.range(Q["latency"], rng), prom.instant(Q["probe_ok"]))
        return {"range": rng, **grid(result, "path", start, end, step),
                "up": {r["metric"].get("path"): float(r["value"][1]) == 1 for r in ok}}

    return await _prom(go)


@app.get("/api/v1/forecast")
async def forecast():
    async def go():
        keys = ["fs_avail", "fs_size", "fs_deriv", "pvc_used", "pvc_cap", "pvc_deriv"]
        res = await asyncio.gather(*(prom.instant(Q[k]) for k in keys))
        return {"window": "3d", "rows": ops.forecast(*res)}

    return await _prom(go)
