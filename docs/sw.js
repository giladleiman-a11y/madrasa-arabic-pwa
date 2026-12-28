// build.mjs updates the cache key and file list after generating local assets.
const cacheName = 'madrasa-shell-d171fb085521a28c'
const assets = ["./app.css","./app.js","./art.js","./city.svg","./data/curriculum.js","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon.svg","./icons/mark.svg","./index.html","./manifest.json","./study.js"]
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('madrasa-shell-') && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || request.method !== 'GET') return
  const basePath = new URL('./', self.location.href).pathname
  if (!url.pathname.startsWith(basePath)) return
  const rel = request.mode === 'navigate' ? './index.html' : './' + url.pathname.slice(basePath.length)
  if (!assets.includes(rel)) return
  const cacheKey = new URL(rel, self.location.href).href
  event.respondWith((async () => {
    try {
      const response = await fetch(request)
      if (response.ok) return response
    } catch { /* Offline or server unreachable */ }
    const cache = await caches.open(cacheName)
    return await cache.match(cacheKey) || Response.error()
  })())
})
