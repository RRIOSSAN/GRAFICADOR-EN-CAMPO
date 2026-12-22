const CACHE = "replanteo-espejo-5";
const CACHE_PREFIX = "replanteo-espejo-";
const APP_SHELL = [
  "./",
  "./index.html",
  "./acceso.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.hostname.includes("arcgisonline.com")) {
    event.respondWith(
      fetch(event.request).catch(() => new Response("", { status: 503 })),
    );
    return;
  }
  if (event.request.mode === "navigate") {
    const scopePath = new URL("./", self.location.href).pathname;
    if (
      url.origin !== self.location.origin ||
      (url.pathname !== scopePath && url.pathname !== `${scopePath}index.html`)
    ) return;
    event.respondWith(
      fetch(event.request, { cache: "no-store" })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html")),
    );
    return;
  }
  event.respondWith(
    fetch(event.request, url.pathname.endsWith("/acceso.js") ? { cache: "no-store" } : {})
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});
