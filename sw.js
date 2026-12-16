const CACHE = "dongne-ilbo-v2";
const FILES = [
  "./",
  "./manifest.json",
  "./install.html",
  "./images/install-qr.png",
  "./culture.html",
  "./economy.html",
  "./index.html",
  "./politics.html",
  "./society.html",
  "./images/41a9b8951d4cd26ffcb3eb8933a37390a1b56b0d66bf2178eb4992f9b769a87b.svg",
  "./images/e642d1fa4b1c7435da7fe345948c1650fb1beb6ed8be1337a4ef9ccaeb087723.svg",
  "./images/icon-192.png",
  "./images/icon-512.png"
];
const PAGES = new Set(FILES.map(file => new URL(file, self.registration.scope).href));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("dongne-ilbo-") && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !PAGES.has(event.request.url)) return;
  event.respondWith((async () => {
    try {
      return await fetch(event.request);
    } catch (error) {
      const cache = await caches.open(CACHE);
      return (await cache.match(event.request)) || Response.error();
    }
  })());
});
