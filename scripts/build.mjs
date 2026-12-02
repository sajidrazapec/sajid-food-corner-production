#!/usr/bin/env node
// Splits src/ into two independently deployable sites:
//   dist/customer  -> public ordering site (no admin.html shipped)
//   dist/admin     -> owner dashboard (own domain, noindex)
// Zero dependencies. Env (all optional):
//   GITHUB_SHA / VERCEL_GIT_COMMIT_SHA  cache-busts the service worker per commit
//   SITE_URL_CUSTOMER                   e.g. https://order.example.com (adds sitemap)
//   CSP_MODE                            'enforce' | 'report-only' (default)
//   ANDROID_PACKAGE, ANDROID_SHA256     writes .well-known/assetlinks.json (Play Store app)
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { vercelConfig, nginxFiles } from './headers.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const env = process.env;
const sha = (env.GITHUB_SHA || env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7);
const mode = env.CSP_MODE === 'enforce' ? 'enforce' : 'report-only';

const SITES = {
  customer: { html: 'index.html', manifest: 'manifest.webmanifest', url: env.SITE_URL_CUSTOMER },
  admin: { html: 'admin.html', manifest: 'admin.webmanifest', url: env.SITE_URL_ADMIN },
};

const write = (p, c) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, c); };

rmSync(dist, { recursive: true, force: true });

for (const [site, cfg] of Object.entries(SITES)) {
  const out = join(dist, site);
  mkdirSync(out, { recursive: true });
  cpSync(join(src, cfg.html), join(out, cfg.html));
  cpSync(join(src, cfg.manifest), join(out, cfg.manifest));
  cpSync(join(src, 'icons'), join(out, 'icons'), { recursive: true });
  write(join(out, '.nojekyll'), '');

  // Service worker: per-site shell + per-commit cache name.
  let sw = readFileSync(join(src, 'sw.js'), 'utf8');
  const re = /const V='[^']*',SHELL=\[[^\]]*\];/;
  if (!re.test(sw)) throw new Error('src/sw.js: expected "const V=...,SHELL=[...];" line not found');
  const shell = ['./', cfg.html, cfg.manifest, 'icons/icon-192.png', 'icons/icon-512.png'];
  sw = sw.replace(re, `const V='sfc-${site}-${sha}',SHELL=${JSON.stringify(shell).replace(/"/g, "'")};`);
  if (site === 'admin') {
    if (!sw.includes("caches.match('index.html')")) throw new Error('src/sw.js: offline fallback not found');
    sw = sw.replaceAll("caches.match('index.html')", "caches.match('admin.html')");
  }
  write(join(out, 'sw.js'), sw);

  // robots / sitemap
  if (site === 'admin') {
    write(join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  } else {
    let robots = 'User-agent: *\nAllow: /\n';
    if (cfg.url) {
      const base = cfg.url.replace(/\/$/, '');
      robots += `Sitemap: ${base}/sitemap.xml\n`;
      write(join(out, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc></url></urlset>\n`);
    }
    write(join(out, 'robots.txt'), robots);
  }

  // Play Store (Trusted Web Activity) domain verification
  if (site === 'customer' && env.ANDROID_PACKAGE && env.ANDROID_SHA256) {
    write(join(out, '.well-known/assetlinks.json'), JSON.stringify([{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: env.ANDROID_PACKAGE,
        sha256_cert_fingerprints: env.ANDROID_SHA256.split(',').map((s) => s.trim()) },
    }], null, 2) + '\n');
  }

  write(join(out, 'vercel.json'), JSON.stringify(vercelConfig(site, mode), null, 2) + '\n');

  // Docker / nginx config lives outside the served folders on purpose.
  const n = nginxFiles(site, mode);
  write(join(dist, '_config', `${site}.headers.conf`), n.headers);
  write(join(dist, '_config', `${site}.nginx.conf`), n.conf);
}

console.log(`built dist/customer and dist/admin  (cache id: ${sha}, CSP: ${mode})`);
