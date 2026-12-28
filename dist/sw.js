// build.mjs updates the cache key and file list after generating local assets.
const cacheName = 'madrasa-shell-f2da620d65e3a749'
const assets = ["./app.css","./app.js","./art.js","./city.svg","./data/curriculum.js","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon.svg","./icons/mark.svg","./index.html","./manifest.json","./pattern.svg","./privacy.html","./progress.js","./study.js","./supabase-config.js","./supabase-sync.js","./terms.html"]
const prefix = 'madrasa:' + self.registration.scope + ':'
const current = prefix + cacheName
self.addEventListener('install', event => {
  event.waitUntil(caches.open(current).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== current) await caches.delete(name)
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
    // Serve one complete, versioned shell while the next version installs.
    const cache = await caches.open(current)
    return await cache.match(cacheKey) || fetch(request)
  })())
})
