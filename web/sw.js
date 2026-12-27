// Tiene una copia di Postilla sul dispositivo: si apre anche senza rete.
// I documenti non passano da qui: stanno in IndexedDB (vedi piattaforma.js).
const VERSIONE = "__VERSIONE__", FILE = __FILE__;
self.addEventListener("install", e => e.waitUntil((async () => {
  await (await caches.open(VERSIONE)).addAll(FILE.map(f => new Request(f, { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("postilla-") && k !== VERSIONE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSIONE);
    return await c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true }) ?? fetch(e.request);
  })());
});
