const CACHE = "replanteo-pwa-capas-10";
const CACHE_PREFIX = "replanteo-pwa-capas-";
const APP_SHELL = [
  "./",
  "./index.html",
  "./clave-principal.js",
  "./dxf-referencia.js",
  "./dxf-referencia-worker.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
];
const OFFLINE_LIBRARIES = [
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.11.0/proj4.js",
  "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
  "https://unpkg.com/jszip@3.10.1/dist/jszip.min.js",
  "https://unpkg.com/@tmcw/togeojson@6.0.1/dist/togeojson.umd.js",
  "https://unpkg.com/dxf-parser@1.1.2/dist/dxf-parser.js",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        await cache.addAll(APP_SHELL);
        await Promise.all(OFFLINE_LIBRARIES.map((url) =>
          cache.add(url).catch((error) =>
            console.error(`No se pudo guardar la biblioteca para uso sin conexión: ${url}`, error),
          ),
        ));
      })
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
    fetch(event.request, url.pathname.endsWith("/clave-principal.js") ? { cache: "no-store" } : {})
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});
