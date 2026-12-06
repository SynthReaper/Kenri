// Replace the early preview's cache-first worker so clients can load fresh rules.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await caches.delete("kenri-v1");
    await self.clients.claim();
    await self.registration.unregister();
  })());
});
