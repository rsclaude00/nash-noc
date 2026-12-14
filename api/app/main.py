"""NASH NOC API. Read-only by design: no endpoint here changes the cluster."""
import os
from datetime import datetime, timezone

from fastapi import FastAPI, Request

VERSION = os.environ.get("NOC_VERSION", "dev")

app = FastAPI(title="NASH NOC API", version=VERSION, docs_url="/api/docs", openapi_url="/api/openapi.json")


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.get("/api/v1/version")
def version():
    return {"version": VERSION, "time": datetime.now(timezone.utc).isoformat()}


@app.get("/api/v1/whoami")
def whoami(request: Request):
    # Authelia's forward-auth sets these headers; anything reaching us went through it.
    return {
        "user": request.headers.get("Remote-User"),
        "name": request.headers.get("Remote-Name"),
        "groups": [g for g in request.headers.get("Remote-Groups", "").split(",") if g],
    }
