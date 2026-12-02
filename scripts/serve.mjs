#!/usr/bin/env node
// Local preview: node scripts/serve.mjs dist/customer 8080
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';

const dir = resolve(process.argv[2] || 'dist/customer');
const port = Number(process.argv[3] || 8080);
const home = dir.endsWith('admin') ? 'admin.html' : 'index.html';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml' };

createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/' + home;
  let f = join(dir, p);
  if (!f.startsWith(dir)) return res.writeHead(403).end();
  try {
    if (!extname(f)) { try { await stat(f + '.html'); f += '.html'; } catch {} }
    const body = await readFile(f);
    res.writeHead(200, { 'Content-Type': types[extname(f)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, () => console.log(`serving ${dir} on http://localhost:${port}`));
