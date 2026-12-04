/*
 * The Groovy Gufo service worker: makes the prototype work offline after the first visit.
 *
 * IMPORTANT: change VERSION (gufo-v1 -> gufo-v2 -> ...) every time any file in app/ changes.
 * Phones keep serving the cached copy until VERSION changes.
 *
 * How a phone updates (borrowed from Let's Cook Together, gufo-v9 on): a new version INSTALLS in the
 * background but WAITS. app.js notices the waiting worker (on launch and whenever the app comes to the
 * front) and shows a "new version is ready, tap to update" banner at the top. The tap posts SKIP_WAITING
 * here, the new worker takes over, and app.js reloads once onto the new version. Until the tap, the
 * whole OLD version (page included) keeps running from its own cache, so old and new files never mix.
 *
 * TAKE_OVER_AT_ONCE is true only for gufo-v9, the bridge release: phones on gufo-v8 or earlier run an
 * app.js with no banner, so v9 must take over by itself, the old way. From gufo-v10 it is false.
 *
 * Two apps, one origin (gufo-v12 on): Gufo (stable, /gufo/) and Gufo Lab (/gufo-lab/) both live on
 * 09bensam.github.io and share its CacheStorage. Each worker controls only its own scope ('./'), names its caches
 * for its own app, and deletes only its own app's old caches, never the other's (gufo-v11 and earlier deleted every
 * cache but their own two). app.js registers Gufo Lab's worker as sw.js?channel=lab (from config.js's channel) and
 * Gufo's as plain sw.js, as before.
 *   Gufo:     gufo-v13, gufo-fonts-v1             (today's names, so nothing changes for an installed phone)
 *   Gufo Lab: gufo-lab-v13, gufo-lab-fonts-v1     (derived from VERSION)
 *
 * Trade alerts (gufo-v15 on): "push" shows the Gufo server's notification for a new fill (api-server push.js) and
 * sets the icon badge; "notificationclick" brings the Gufo forward on the trade (./#/performance?trade=...), where
 * app.js pulses that trade's card. Gufo Lab's demo alert is shown by app.js itself and taps the same way.
 */
const VERSION = 'gufo-v22';
const TAKE_OVER_AT_ONCE = false; // was true for gufo-v9 only (the bridge release)
const LAB = new URL(self.location.href).searchParams.get('channel') === 'lab';
const SHELL_CACHE = LAB ? VERSION.replace(/^gufo-/, 'gufo-lab-') : VERSION;
const FONT_CACHE = LAB ? 'gufo-lab-fonts-v1' : 'gufo-fonts-v1';
// This app's caches, old versions included; another app's never match (gufo-lab-... is not gufo-v... for Gufo).
const OWN_CACHE = LAB ? /^gufo-lab-(v\d+|fonts-v\d+)$/ : /^gufo-(v\d+|fonts-v\d+)$/;

// Must succeed for the install to count.
const CORE = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './trades.js',
  './chart.js',
  './app.js',
  './manifest.webmanifest'
];

// Nice to have offline; a missing file here will not break the install.
const EXTRAS = [
  './img/gufo.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
].concat(LAB ? [
  // GG-23: Gufo Lab's charting library (TradingView Lightweight Charts v4.2.3, chart.js), which the page loads only
  // when the demo chart opens; Gufo (stable) never fetches it. Never chart DATA: that is a POST, never cached.
  './vendor/lightweight-charts.standalone.production.js'
] : []);

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
    await Promise.all(EXTRAS.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
    ));
    if (TAKE_OVER_AT_ONCE) await self.skipWaiting();
  })());
});

// The in-app update banner's tap: take over now (then app.js reloads on controllerchange).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Only this app's own old caches: the other app on this origin keeps everything it has.
    const keep = [SHELL_CACHE, FONT_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter((name) => OWN_CACHE.test(name) && !keep.includes(name)).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

// API calls are never cached or answered from the cache: the Gufo's link server (api-server/, its own origin) and
// anything under an /api/ path go straight to the network. Its calls are POSTs anyway, which the next line also
// leaves alone, and every other cross-origin request except Google Fonts is left to the browser untouched.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(fonts(event));
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (/\/api\//.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(page(request));
    return;
  }

  event.respondWith(shell(request));
});

// Pages: cache first, so a phone keeps running one whole version (page + files) until the update banner is
// tapped; the network only when nothing is cached yet (first visit) or offline fallback fails.
// The page keeps its own address either way, so app.js still sees a return query such as SnapTrade's
// ?linked=snaptrade&status=... A page fetched WITH a query is never cached: a cached response remembers its
// full address, and a one-time return code must not end up stored on the phone.
async function page(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = (await cache.match('./index.html')) || (await cache.match('./'));
  if (hit) return hit;
  const hasQuery = new URL(request.url).search !== '';
  try {
    const response = await fetch(request);
    if (response && response.ok && !response.redirected && !hasQuery) {
      cache.put('./index.html', response.clone());
    }
    return response;
  } catch (err) {
    return Response.error();
  }
}

// App shell files: cache first, then network (and remember what we fetched).
async function shell(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    return Response.error();
  }
}

// Google Fonts: font files are cached forever; the stylesheet is served from cache and refreshed quietly.
async function fonts(event) {
  const request = event.request;
  const cache = await caches.open(FONT_CACHE);
  const hit = await cache.match(request);
  const isFontFile = new URL(request.url).hostname === 'fonts.gstatic.com';
  if (hit && isFontFile) return hit;

  const network = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => undefined);

  if (hit) {
    try { event.waitUntil(network); } catch (err) { /* refresh is best effort */ }
    return hit;
  }
  return (await network) || Response.error();
}

/* ---------- Trade alerts ---------- */

// Only an address inside this app's own scope (e.g. './#/performance?trade=...'); anything else opens the app's start.
function alertUrl(raw) {
  const scope = self.registration.scope;
  try {
    const url = new URL(typeof raw === 'string' && raw ? raw : './', scope);
    if (url.origin === self.location.origin && url.href.startsWith(scope)) return url.href;
  } catch (err) { /* not an address */ }
  return scope;
}

self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch (err) { msg = {}; }
  if (!msg || typeof msg !== 'object') msg = {};
  const info = msg.data && typeof msg.data === 'object' ? msg.data : {};
  const badge = Number.isInteger(info.badge) && info.badge >= 0 ? info.badge : 1;
  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const icon = new URL('icons/icon-192.png', self.registration.scope).href;
  event.waitUntil(Promise.all([
    self.registration.showNotification(text(msg.title, 120) || 'The Gufo', {
      body: text(msg.body, 240),
      icon,
      badge: icon,
      tag: text(msg.tag, 160) || undefined,
      data: { url: alertUrl(info.url), badge }
    }),
    self.navigator && self.navigator.setAppBadge
      ? (badge > 0 ? self.navigator.setAppBadge(badge) : self.navigator.clearAppBadge()).catch(() => undefined)
      : Promise.resolve()
  ]));
});

// Tap: an open Gufo window comes forward and goes to the trade (app.js listens for GUFO_OPEN); otherwise one opens there.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = alertUrl(event.notification.data && event.notification.data.url);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mine = windows.find((c) => c.url.startsWith(self.registration.scope));
    if (mine) {
      mine.postMessage({ type: 'GUFO_OPEN', url });
      try { return await mine.focus(); } catch (err) { return undefined; }
    }
    return self.clients.openWindow(url);
  })());
});
