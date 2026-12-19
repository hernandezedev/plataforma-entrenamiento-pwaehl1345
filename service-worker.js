"use strict";

const CACHE_PREFIX = "plataforma-entrenamiento-shell-";
const CACHE_VERSION = "v17";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const SHELL_FILES = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "shell.js",
  "boxing-clock.js",
  "manifest.json",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "sounds/campana-inicio.wav",
  "sounds/campana-fin-asalto.wav",
  "sounds/campana-aviso-doble.wav"
];

function scopedUrl(path) {
  return new URL(path, self.registration.scope);
}

const ALLOWED_URLS = new Set(SHELL_FILES.map((path) => scopedUrl(path).href));
const INDEX_URL = scopedUrl("index.html").href;
const SCOPE_URL = self.registration.scope;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_FILES.map(scopedUrl));
    // En actualizaciones, esperar a que el usuario pulse «Actualizar ahora».
    // La primera instalación se activa normalmente porque no hay worker previo.
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  url.search = "";
  url.hash = "";
  const cacheKey = url.href;
  if (!ALLOWED_URLS.has(cacheKey) && cacheKey !== INDEX_URL) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(cacheKey, response.clone());
      }
      return response;
    } catch (error) {
      if (request.mode === "navigate") {
        return (await cache.match(INDEX_URL)) || (await cache.match(SCOPE_URL));
      }
      return new Response("Recurso no disponible sin conexión.", {
        status: 503,
        statusText: "Service Unavailable",
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
