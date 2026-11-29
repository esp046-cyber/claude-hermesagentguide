/* Hermes + Claude Guide — service worker
 * Bump VERSION on every deploy: the browser only detects an update when this
 * file's bytes change, and that is what triggers the in-app "update available" banner.
 */
'use strict';

const VERSION = 'hcg-2026-11-29-v1';
const STATIC_CACHE = VERSION + '-static';

// Scope is e.g. https://esp046-cyber.github.io/claude-hermesagentguide/
const SCOPE = self.registration.scope;
const abs = (p) => new URL(p, SCOPE).href;

const CORE = [
  './',
  'index.html',
  'offline.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'favicon.svg',
  'favicon.ico',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-192.png',
  'icons/icon-maskable-512.png'
].map(abs);

const OPTIONAL = [
  'icons/icon-72.png',
  'icons/icon-96.png',
  'icons/icon-128.png',
  'icons/icon-144.png',
  'icons/icon-152.png',
  'icons/icon-384.png'
].map(abs);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
    await Promise.all(OPTIONAL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('hcg-') && k !== STATIC_CACHE).map((k) => caches.delete(k))
    );
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.disable(); } catch (e) { /* ignore */ }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'GET_VERSION' && event.source) {
    event.source.postMessage({ type: 'VERSION', version: VERSION });
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(SCOPE)) return;

  if (req.mode === 'navigate') {
    event.respondWith(handleNavigation(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
  ]);
}

async function handleNavigation(req) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const res = await withTimeout(fetch(req), 5000);
    if (res && res.ok && new URL(req.url).pathname === new URL(SCOPE).pathname) {
      cache.put(abs('./'), res.clone());
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (new URL(req.url).pathname === new URL(SCOPE).pathname) {
      const home = (await cache.match(abs('./'))) || (await cache.match(abs('index.html')));
      if (home) return home;
    }
    const offline = await cache.match(abs('offline.html'));
    return offline || new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });

  const network = fetch(req)
    .then((res) => {
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);

  if (cached) {
    // keep the worker alive until the background refresh finishes
    return cached;
  }
  const res = await network;
  return res || Response.error();
}
