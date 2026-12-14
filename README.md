# NASH NOC

A read-only network operations dashboard for a small Kubernetes homelab.

- `api/`: FastAPI backend (Python 3.13). Never changes the cluster.
- `web/`: React + Vite frontend with Classic and Cyber skins.
- Images: `ghcr.io/<owner>/nash-noc-api` and `ghcr.io/<owner>/nash-noc-web`, built by GitHub Actions on every push to `main`.

Deployment manifests live in a separate private GitOps repository. This repo contains no real addresses, hostnames or credentials. Example data uses documentation ranges (192.0.2.0/24, 10.0.0.0/24).

## Local development

```bash
cd api && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements-dev.txt
uvicorn app.main:app --reload
cd web && npm install && npm run dev
```
