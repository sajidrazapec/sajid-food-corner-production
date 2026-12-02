# Deployment runbook

Time needed: about 30 minutes the first time.

## 0. Before anything else (security)
- The app ships with a **default owner PIN (2468)**. Open the admin site and change it in Settings first.
- The PIN and roles only control admin screens in the browser. **Real protection is your Firebase Realtime Database rules.** Paste the rules the admin shows (Cloud tab) and publish them.
- Keep the admin on its own domain, never linked from the customer site.

## 1. Put the code on GitHub
```bash
cd sajid-food-corner
git init -b main && git add . && git commit -m "Initial production setup"
# create an empty PRIVATE repo on github.com, then:
git remote add origin https://github.com/<you>/sajid-food-corner.git
git push -u origin main
```
Settings → Branches → protect `main` (require PR + the **CI** checks). Edit `.github/CODEOWNERS`.

## 2. Create two Vercel projects
Vercel → Add New → Project → import the repo **twice**, named `sfc-customer` and `sfc-admin`.
For both: Framework **Other**, leave build/output empty, then in Settings → Git set
**Ignored Build Step** to `exit 0` (GitHub Actions does the deploying; this stops double deploys).
Copy each project's **Project ID** (Settings → General) and your **Team/Org ID**.

## 3. Vercel token
Vercel → Account Settings → Tokens → create `github-actions`.

## 4. GitHub secrets and variables
Repo → Settings → Secrets and variables → Actions.

Secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_CUSTOMER`, `VERCEL_PROJECT_ID_ADMIN`

Variables (optional but recommended):
| Name | Example | Purpose |
|---|---|---|
| `SITE_URL_CUSTOMER` | `https://order.yourdomain.com` | sitemap + production smoke test |
| `SITE_URL_ADMIN` | `https://owner.yourdomain.com` | smoke test |
| `CSP_MODE` | `report-only` → `enforce` | see step 7 |
| `ANDROID_PACKAGE`, `ANDROID_SHA256` | see step 8 | Play Store link verification |

Settings → Environments: create `preview`, `production-customer`, `production-admin`.
Add yourself as **required reviewer** on `production-admin`.

## 5. Domains
Vercel → each project → Settings → Domains. Example: `order.yourdomain.com` (customer),
`owner.yourdomain.com` (admin). HTTPS is automatic.

## 6. Firebase (needed for live orders)
- Authentication → Settings → **Authorized domains**: add both domains.
- Google sign-in for admin: Google Cloud Console → Credentials → your Web client →
  **Authorized JavaScript origins**: add the admin domain.
- Then in the admin site: Cloud tab → Connect → Tools → **Download updated site**, and replace
  `src/index.html` (customer) with the downloaded file, commit, push. That is how the customer site learns your database URL.
- Set a budget alert in Google Cloud Billing; export your database JSON from the Firebase console monthly as a backup.

## 7. Content-Security-Policy
The pipeline ships CSP in **report-only** mode first (nothing can break). Open both live sites,
use ordering / admin login / Google sign-in, check the browser console for "Content-Security-Policy" messages.
None → set variable `CSP_MODE=enforce` and re-run the deploy workflow. Other security headers are enforced from day one.
Note: the app uses inline scripts, so the policy has to allow `'unsafe-inline'` until the app is refactored.

## 8. Mobile
**Android / iOS install (no store, works now):** open the customer URL on the phone →
Android Chrome: menu → *Install app*; iPhone Safari: Share → *Add to Home Screen*.
Admin: do the same on the admin URL (the owner's phone only).

**Google Play app (Trusted Web Activity):**
1. Edit `twa/twa-manifest.json` (package id, your domain).
2. `npm i -g @bubblewrap/cli` → `bubblewrap init --manifest https://order.yourdomain.com/manifest.webmanifest` → `bubblewrap build` (or use pwabuilder.com — no install).
3. Upload the `.aab` to Play Console (one-time $25 developer account). Turn on Play App Signing.
4. Play Console → App integrity → copy the **SHA-256** certificate fingerprint.
5. Set GitHub variables `ANDROID_PACKAGE` and `ANDROID_SHA256`, re-run the deploy workflow.
   This publishes `/.well-known/assetlinks.json` so the app opens full-screen without a browser bar.
6. Privacy policy URL for Play: `https://order.yourdomain.com/#privacy`.
Keep the keystore out of git (already in `.gitignore`) and back it up somewhere safe.

## 9. Day-to-day
- Change anything via a branch + PR. The PR gets a preview URL for each site; test on your phone.
- Merge → production deploys. Every deploy gets a new service-worker cache id, so customers receive updates on next open.
- Tag `v1.x.x` to publish downloadable zips (release workflow).
- Add free uptime monitoring (UptimeRobot / Better Stack) on both URLs.

## 10. Alternatives
- **GitHub Pages (customer site only):** Actions → *Deploy customer site to GitHub Pages* → Run. Enable Pages with source "GitHub Actions". No security headers there.
- **Self-host:** `docker build --build-arg SITE=customer -t sfc-customer .` then run behind any TLS proxy (Cloud Run, Fly.io, VPS).

## Troubleshooting
| Symptom | Fix |
|---|---|
| Deploy says "Missing secret" | step 4, check exact names |
| Site shows old version | hard refresh once; service worker updates on next load |
| Google sign-in fails | admin domain missing in Firebase Authorized domains or OAuth origins (step 6) |
| Console CSP warnings after `enforce` | set `CSP_MODE=report-only`, redeploy, tell me the blocked URL |
| `assetlinks.json` 404 | variables not set, or deploy not re-run |
