# Sajid Food Corner — production repo

Restaurant ordering PWA, deployed as **two separate sites** from one repo:

| Site | Source | Who uses it | Deployed as |
|---|---|---|---|
| Customer | `src/index.html` | the public | Vercel project `sfc-customer` |
| Admin (owner) | `src/admin.html` | owner + staff | Vercel project `sfc-admin` (own private domain) |

```
src/                 your app (unchanged)
scripts/             build, validate, serve, headers (zero dependencies)
.github/workflows/   ci, deploy (Vercel), pages (optional), release
Dockerfile, nginx    self-hosting option
twa/                 Android (Play Store) wrapper config
docs/DEPLOYMENT.md   step-by-step runbook
```

## Commands
```bash
npm test                 # build + validate (same gate CI uses)
npm run serve:customer   # http://localhost:8080  (after npm run build)
npm run serve:admin      # http://localhost:8081
docker compose up --build
```

## Flow
PR → CI (build, validate, secret scan, Lighthouse, Docker build) → preview URL on the PR →
merge to `main` → production deploy of both sites → smoke test.
Rollback: Vercel dashboard → Deployments → previous one → **Instant Rollback**.

Full setup: **docs/DEPLOYMENT.md**.
