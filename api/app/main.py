"""NASH NOC API. Read-only by design: no endpoint here changes the cluster."""
import os
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Request

from . import shape
from .k8s import KubeError, make_client

VERSION = os.environ.get("NOC_VERSION", "dev")

app = FastAPI(title="NASH NOC API", version=VERSION, docs_url="/api/docs", openapi_url="/api/openapi.json")
kube = make_client()


async def view() -> dict:
    try:
        raw = await kube.snapshot()
    except KubeError as e:
        raise HTTPException(502, f"Kubernetes API: {e}")
    except Exception as e:  # network errors, timeouts
        raise HTTPException(502, f"Kubernetes API unreachable: {type(e).__name__}")
    pods = shape.shape_pods(raw["pods"], raw.get("pod_metrics"))
    nodes = shape.shape_nodes(raw["nodes"], raw["node_metrics"], pods)
    hosts = shape.service_hostnames(raw["ingressroutes"], raw["ingresses"])
    services = shape.shape_services(raw["services"], pods, hosts)
    events = shape.shape_events(raw["events"])
    return {"pods": pods, "nodes": nodes, "services": services, "events": events}


def _public_pod(p: dict) -> dict:
    return {k: v for k, v in p.items() if k != "labels"}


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


@app.get("/api/v1/summary")
async def summary():
    v = await view()
    s = shape.summarize(v["nodes"], v["pods"], v["services"], v["events"])
    s["nodes"] = v["nodes"]
    s["events"] = v["events"][:20]
    s["pods"] = [_public_pod(p) for p in v["pods"]]
    s["services"] = v["services"]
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
