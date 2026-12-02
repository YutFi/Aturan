/*
 * Aturan service worker: an offline shell only.
 *
 * What it does
 *  - Keeps the app icons and the built JavaScript/CSS (immutable, hashed files) so the app opens quickly.
 *  - If you open a page while offline, shows /offline instead of the browser's error page.
 *
 * What it deliberately never does
 *  - It never stores pages, API responses or anything that comes from your account. Page requests always
 *    go to the network. Requests to /api/, /auth/ and to Supabase (another origin) are not touched at all.
 *    So nothing about your money is ever readable from this cache, even on a shared phone.
 *
 * Bump CACHE_VERSION to drop old caches after changing this file.
 */
const CACHE_VERSION = "v1";
const CACHE = `aturan-shell-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("aturan-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Only hashed build files and icons are cached. Everything else is left to the network. */
function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()),
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
