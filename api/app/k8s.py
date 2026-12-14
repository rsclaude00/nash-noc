"""Read-only access to the Kubernetes API.

In the cluster this uses the pod's ServiceAccount token (bound to a ClusterRole that can only
get/list/watch, and never Secrets). Outside the cluster, or with NOC_FIXTURES=1, it serves
built-in sample data so the UI can be developed without a cluster.
"""
import asyncio
import os
import time
from pathlib import Path

SA = Path("/var/run/secrets/kubernetes.io/serviceaccount")

PATHS = {
    "nodes": "/api/v1/nodes",
    "pods": "/api/v1/pods",
    "services": "/api/v1/services",
    "events": "/api/v1/events",
    "node_metrics": "/apis/metrics.k8s.io/v1beta1/nodes",
    "pod_metrics": "/apis/metrics.k8s.io/v1beta1/pods",
    "ingressroutes": "/apis/traefik.io/v1alpha1/ingressroutes",
    "ingresses": "/apis/networking.k8s.io/v1/ingresses",
    "kustomizations": "/apis/kustomize.toolkit.fluxcd.io/v1/kustomizations",
    "helmreleases": "/apis/helm.toolkit.fluxcd.io/v2/helmreleases",
    "gitrepositories": "/apis/source.toolkit.fluxcd.io/v1/gitrepositories",
}
# Optional APIs: missing (404) or forbidden (403) just means "no data", not an error.
OPTIONAL = {"node_metrics", "pod_metrics", "ingressroutes", "ingresses", "events", "kustomizations", "helmreleases", "gitrepositories"}


class KubeError(Exception):
    pass


class KubeClient:
    def __init__(self, ttl: float = 5.0):
        import httpx  # imported lazily so fixture mode needs nothing extra

        host = os.environ["KUBERNETES_SERVICE_HOST"]
        port = os.environ.get("KUBERNETES_SERVICE_PORT", "443")
        self.base = f"https://{host}:{port}"
        self.http = httpx.AsyncClient(verify=str(SA / "ca.crt"), timeout=8.0)
        self.ttl = ttl
        self.cache: dict[str, tuple[float, dict]] = {}
        self.lock = asyncio.Lock()

    async def get(self, key: str) -> dict:
        hit = self.cache.get(key)
        if hit and time.monotonic() - hit[0] < self.ttl:
            return hit[1]
        token = (SA / "token").read_text().strip()  # re-read: projected tokens rotate
        r = await self.http.get(self.base + PATHS[key], headers={"Authorization": f"Bearer {token}"})
        if r.status_code in (403, 404) and key in OPTIONAL:
            data = {"items": []}
        elif r.status_code != 200:
            raise KubeError(f"{PATHS[key]} returned {r.status_code}")
        else:
            data = r.json()
        self.cache[key] = (time.monotonic(), data)
        return data

    async def snapshot(self) -> dict:
        keys = list(PATHS)
        values = await asyncio.gather(*(self.get(k) for k in keys))
        return dict(zip(keys, values))


class FixtureClient:
    async def get(self, key: str) -> dict:
        from .fixtures import FIXTURES

        return FIXTURES[key]

    async def snapshot(self) -> dict:
        from .fixtures import FIXTURES

        return FIXTURES


def make_client():
    if os.environ.get("NOC_FIXTURES") == "1" or not (SA / "token").exists():
        return FixtureClient()
    return KubeClient()
