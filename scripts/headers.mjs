// One place that defines security + cache headers. build.mjs turns it into
// vercel.json (Vercel) and nginx snippets (Docker / self-hosting).

const FIREBASE = [
  'https://*.firebaseio.com', 'https://*.firebasedatabase.app',
  'wss://*.firebaseio.com', 'wss://*.firebasedatabase.app',
  'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com',
];

export function csp(site) {
  const admin = site === 'admin';
  const d = {
    'default-src': ["'self'"],
    // The app ships inline <script>/<style> and inline onclick handlers, so
    // 'unsafe-inline' is required today. Moving to nonces needs an app refactor.
    'script-src': ["'self'", "'unsafe-inline'", ...(admin ? ['https://accounts.google.com/gsi/client'] : [])],
    'style-src': ["'self'", "'unsafe-inline'", ...(admin ? ['https://accounts.google.com/gsi/style'] : [])],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", ...FIREBASE, ...(admin ? ['https://accounts.google.com'] : [])],
    'frame-src': admin ? ['https://accounts.google.com'] : ["'none'"],
    'manifest-src': ["'self'"],
    'worker-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(d).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ') + '; upgrade-insecure-requests';
}

// mode: 'enforce' | 'report-only'
export function securityHeaders(site, mode) {
  const h = [
    [mode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only', csp(site)],
    ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload'],
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['Permissions-Policy', 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)'],
    ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'], // keeps Google sign-in popup working
  ];
  if (site === 'admin') h.push(['X-Robots-Tag', 'noindex, nofollow, noarchive']);
  return h;
}

const kv = (arr) => arr.map(([key, value]) => ({ key, value }));

export function vercelConfig(site, mode) {
  const cfg = {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    cleanUrls: true,
    trailingSlash: false,
    headers: [
      { source: '/(.*)', headers: kv(securityHeaders(site, mode)) },
      { source: '/sw.js', headers: kv([['Cache-Control', 'no-cache, no-store, must-revalidate'], ['Service-Worker-Allowed', '/']]) },
      { source: '/(.*)\\.webmanifest', headers: kv([['Content-Type', 'application/manifest+json'], ['Cache-Control', 'public, max-age=3600']]) },
      { source: '/icons/(.*)', headers: kv([['Cache-Control', 'public, max-age=604800']]) },
      { source: '/.well-known/assetlinks.json', headers: kv([['Content-Type', 'application/json'], ['Cache-Control', 'public, max-age=3600']]) },
    ],
  };
  if (site === 'admin') cfg.rewrites = [{ source: '/', destination: '/admin.html' }];
  return cfg;
}

export function nginxFiles(site, mode) {
  const index = site === 'admin' ? 'admin.html' : 'index.html';
  const esc = (s) => s.replace(/"/g, '\\"');
  const headers = securityHeaders(site, mode).map(([k, v]) => `add_header ${k} "${esc(v)}" always;`).join('\n');
  // nginx drops inherited add_header when a location sets its own, so every
  // location includes the shared snippet.
  const conf = `server {
  listen 8080;
  root /usr/share/nginx/html;
  index ${index};
  charset utf-8;
  server_tokens off;
  gzip on;
  gzip_types text/css application/javascript application/json application/manifest+json image/svg+xml;

  location = /sw.js {
    add_header Cache-Control "no-cache, no-store, must-revalidate" always;
    include /etc/nginx/snippets/security-headers.conf;
  }
  location ~* \\.webmanifest$ {
    default_type application/manifest+json;
    add_header Cache-Control "public, max-age=3600" always;
    include /etc/nginx/snippets/security-headers.conf;
  }
  location /icons/ {
    add_header Cache-Control "public, max-age=604800" always;
    include /etc/nginx/snippets/security-headers.conf;
  }
  location / {
    try_files $uri $uri.html $uri/ /${index};
    add_header Cache-Control "public, max-age=0, must-revalidate" always;
    include /etc/nginx/snippets/security-headers.conf;
  }
}
`;
  return { headers: headers + '\n', conf };
}
