#!/usr/bin/env node
// Release gate: fails CI if the build output is not shippable.
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const errors = [], warns = [];
const err = (m) => errors.push(m), warn = (m) => warns.push(m);
const json = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { err(`${p}: invalid JSON (${e.message})`); return null; } };

function pngSize(p) {
  const b = readFileSync(p);
  if (b.toString('ascii', 1, 4) !== 'PNG') return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

for (const [site, html, manifest] of [['customer', 'index.html', 'manifest.webmanifest'], ['admin', 'admin.html', 'admin.webmanifest']]) {
  const d = join(dist, site);
  const missing = [html, manifest, 'sw.js', 'vercel.json', 'robots.txt'].filter((f) => !existsSync(join(d, f)));
  missing.forEach((f) => err(`${site}: missing ${f}`));
  if (missing.length) continue;

  const page = readFileSync(join(d, html), 'utf8');
  if (!/<meta name="viewport"/.test(page)) err(`${site}: ${html} has no viewport meta`);
  if (!/<link rel="manifest"/.test(page)) err(`${site}: ${html} does not link a manifest`);
  if (!/<title>[^<]+<\/title>/.test(page)) err(`${site}: ${html} has no <title>`);

  const m = json(join(d, manifest));
  if (m) {
    for (const k of ['name', 'short_name', 'start_url', 'display', 'icons']) if (!m[k]) err(`${site}: manifest missing "${k}"`);
    if (!m.icons?.some((i) => i.sizes === '192x192')) err(`${site}: manifest needs a 192x192 icon`);
    if (!m.icons?.some((i) => i.sizes === '512x512')) err(`${site}: manifest needs a 512x512 icon`);
    if (!m.icons?.some((i) => i.purpose === 'maskable')) warn(`${site}: no maskable icon (Android adaptive icons)`);
    for (const i of m.icons || []) {
      const p = join(d, i.src);
      if (!existsSync(p)) { err(`${site}: icon missing: ${i.src}`); continue; }
      const s = pngSize(p), want = i.sizes.split('x').map(Number);
      if (!s) err(`${site}: ${i.src} is not a PNG`);
      else if (s[0] !== want[0] || s[1] !== want[1]) err(`${site}: ${i.src} is ${s.join('x')} but manifest says ${i.sizes}`);
    }
  }

  // Every service-worker precache entry must exist, or install fails offline.
  const sw = readFileSync(join(d, 'sw.js'), 'utf8');
  const sm = sw.match(/SHELL=\[([^\]]*)\]/);
  if (!sm) err(`${site}: cannot read SHELL from sw.js`);
  else for (const f of [...sm[1].matchAll(/'([^']+)'/g)].map((x) => x[1])) {
    if (f !== './' && !existsSync(join(d, f))) err(`${site}: sw.js precaches missing file ${f}`);
  }

  const v = json(join(d, 'vercel.json'));
  const hs = JSON.stringify(v?.headers || []);
  for (const h of ['Strict-Transport-Security', 'X-Content-Type-Options', 'Content-Security-Policy']) {
    if (!hs.includes(h)) err(`${site}: vercel.json missing header ${h}`);
  }
}

if (existsSync(join(dist, 'customer', 'admin.html'))) err('customer build must not contain admin.html');
if (existsSync(join(dist, 'admin', 'index.html'))) err('admin build must not contain index.html');
const ci = join(dist, 'customer', 'index.html');
if (existsSync(ci) && /href=["'][^"']*admin(\.html)?["']/.test(readFileSync(ci, 'utf8'))) err('customer site links to the admin site');
const al = join(dist, 'customer', '.well-known', 'assetlinks.json');
if (existsSync(al) && /YOURNAME|PASTE/.test(readFileSync(al, 'utf8'))) err('assetlinks.json still has placeholders');

warns.forEach((w) => console.warn('warn:', w));
if (errors.length) { errors.forEach((e) => console.error('FAIL:', e)); process.exit(1); }
console.log('validate: OK');
