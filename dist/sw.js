// build.mjs updates the cache key and file list after generating local assets.
const cacheName = 'madrasa-shell-f191aeef89b74c17'
const assets = ["./app.css","./app.js","./art.js","./audio/conv1_t1.mp3","./audio/conv1_t1_r.mp3","./audio/conv1_t2.mp3","./audio/conv1_t2_r.mp3","./audio/conv1_t3.mp3","./audio/conv1_t3_r.mp3","./audio/conv1_t4.mp3","./audio/conv1_t4_r.mp3","./audio/conv2_t1.mp3","./audio/conv2_t1_r.mp3","./audio/conv2_t2.mp3","./audio/conv2_t2_r.mp3","./audio/conv2_t3.mp3","./audio/conv2_t3_r.mp3","./audio/conv2_t4.mp3","./audio/conv2_t4_r.mp3","./audio/conv3_t1.mp3","./audio/conv3_t1_r.mp3","./audio/conv3_t2.mp3","./audio/conv3_t2_r.mp3","./audio/conv3_t3.mp3","./audio/conv3_t3_r.mp3","./audio/conv3_t4.mp3","./audio/conv3_t4_r.mp3","./audio/conv4_t1.mp3","./audio/conv4_t1_r.mp3","./audio/conv4_t2.mp3","./audio/conv4_t2_r.mp3","./audio/conv4_t3.mp3","./audio/conv4_t3_r.mp3","./audio/conv4_t4.mp3","./audio/conv4_t4_r.mp3","./audio/conv5_t1.mp3","./audio/conv5_t1_r.mp3","./audio/conv5_t2.mp3","./audio/conv5_t2_r.mp3","./audio/conv5_t3.mp3","./audio/conv5_t3_r.mp3","./audio/conv5_t4.mp3","./audio/conv5_t4_r.mp3","./audio/l0_i1.mp3","./audio/l0_i21.mp3","./audio/l0_i24.mp3","./audio/l0_i28.mp3","./audio/l0_i29.mp3","./audio/l0_i5.mp3","./audio/l0_i6.mp3","./audio/l1_i1.mp3","./audio/l1_i10.mp3","./audio/l1_i11.mp3","./audio/l1_i12.mp3","./audio/l1_i13.mp3","./audio/l1_i14.mp3","./audio/l1_i15.mp3","./audio/l1_i16.mp3","./audio/l1_i17.mp3","./audio/l1_i18.mp3","./audio/l1_i19.mp3","./audio/l1_i2.mp3","./audio/l1_i20.mp3","./audio/l1_i21.mp3","./audio/l1_i22.mp3","./audio/l1_i23.mp3","./audio/l1_i24.mp3","./audio/l1_i26.mp3","./audio/l1_i27.mp3","./audio/l1_i28.mp3","./audio/l1_i29.mp3","./audio/l1_i3.mp3","./audio/l1_i30.mp3","./audio/l1_i31.mp3","./audio/l1_i36.mp3","./audio/l1_i37.mp3","./audio/l1_i38.mp3","./audio/l1_i4.mp3","./audio/l1_i41.mp3","./audio/l1_i42.mp3","./audio/l1_i43.mp3","./audio/l1_i44.mp3","./audio/l1_i45.mp3","./audio/l1_i47.mp3","./audio/l1_i48.mp3","./audio/l1_i49.mp3","./audio/l1_i5.mp3","./audio/l1_i52.mp3","./audio/l1_i53.mp3","./audio/l1_i55.mp3","./audio/l1_i6.mp3","./audio/l1_i61.mp3","./audio/l1_i62.mp3","./audio/l1_i63.mp3","./audio/l1_i64.mp3","./audio/l1_i65.mp3","./audio/l1_i66.mp3","./audio/l1_i67.mp3","./audio/l1_i68.mp3","./audio/l1_i7.mp3","./audio/l1_i8.mp3","./audio/l1_i9.mp3","./audio/l2_i1.mp3","./audio/l2_i10.mp3","./audio/l2_i12.mp3","./audio/l2_i13.mp3","./audio/l2_i16.mp3","./audio/l2_i17.mp3","./audio/l2_i2.mp3","./audio/l2_i26.mp3","./audio/l2_i29.mp3","./audio/l2_i3.mp3","./audio/l2_i33.mp3","./audio/l2_i34.mp3","./audio/l2_i37.mp3","./audio/l2_i38.mp3","./audio/l2_i4.mp3","./audio/l2_i42.mp3","./audio/l2_i44.mp3","./audio/l2_i5.mp3","./audio/l2_i6.mp3","./audio/l2_i7.mp3","./audio/l2_i8.mp3","./audio/l2_i9.mp3","./audio/l3_i1.mp3","./audio/l3_i10.mp3","./audio/l3_i11.mp3","./audio/l3_i2.mp3","./audio/l3_i26.mp3","./audio/l3_i27.mp3","./audio/l3_i28.mp3","./audio/l3_i29.mp3","./audio/l3_i3.mp3","./audio/l3_i30.mp3","./audio/l3_i31.mp3","./audio/l3_i32.mp3","./audio/l3_i33.mp3","./audio/l3_i36.mp3","./audio/l3_i37.mp3","./audio/l3_i4.mp3","./audio/l3_i40.mp3","./audio/l3_i41.mp3","./audio/l3_i42.mp3","./audio/l3_i44.mp3","./audio/l3_i6.mp3","./audio/l3_i7.mp3","./audio/l3_i8.mp3","./audio/l3_i9.mp3","./audio/l4_i1.mp3","./audio/l4_i10.mp3","./audio/l4_i11.mp3","./audio/l4_i12.mp3","./audio/l4_i18.mp3","./audio/l4_i2.mp3","./audio/l4_i23.mp3","./audio/l4_i3.mp3","./audio/l4_i30.mp3","./audio/l4_i5.mp3","./audio/l4_i6.mp3","./audio/l4_i7.mp3","./audio/l4_i8.mp3","./audio/l4_i9.mp3","./audio/l5_i10.mp3","./audio/l5_i11.mp3","./audio/l5_i2.mp3","./audio/l5_i21.mp3","./audio/l5_i22.mp3","./audio/l5_i23.mp3","./audio/l5_i28.mp3","./audio/l5_i29.mp3","./audio/l5_i3.mp3","./audio/l5_i30.mp3","./audio/l5_i33.mp3","./audio/l5_i34.mp3","./audio/l5_i35.mp3","./audio/l5_i36.mp3","./audio/l5_i37.mp3","./audio/l5_i38.mp3","./audio/l5_i39.mp3","./audio/l5_i5.mp3","./audio/l5_i6.mp3","./audio/l5_i8.mp3","./audio/l5_i9.mp3","./audio/l6_i1.mp3","./audio/l6_i10.mp3","./audio/l6_i11.mp3","./audio/l6_i13.mp3","./audio/l6_i15.mp3","./audio/l6_i19.mp3","./audio/l6_i2.mp3","./audio/l6_i28.mp3","./audio/l6_i3.mp3","./audio/l6_i36.mp3","./audio/l6_i40.mp3","./audio/l6_i5.mp3","./audio/l6_i6.mp3","./audio/l6_i7.mp3","./audio/l6_i8.mp3","./audio/l6_i9.mp3","./audio/l7_i1.mp3","./audio/l7_i2.mp3","./audio/l7_i21.mp3","./audio/l7_i3.mp3","./audio/l7_i31.mp3","./audio/l7_i6.mp3","./audio/l7_i7.mp3","./audio/l7_i8.mp3","./audio/l7_i9.mp3","./audio/l8_i1.mp3","./audio/l8_i13.mp3","./audio/l8_i14.mp3","./audio/l8_i15.mp3","./audio/l8_i2.mp3","./audio/l8_i20.mp3","./audio/l8_i27.mp3","./audio/l8_i4.mp3","./audio/l8_i5.mp3","./audio/l8_i6.mp3","./audio/l8_i8.mp3","./city.svg","./data/conversations.js","./data/curriculum.js","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon.svg","./icons/mark.svg","./index.html","./manifest.json","./pattern.svg","./privacy.html","./progress.js","./study.js","./supabase-config.js","./supabase-sync.js","./terms.html"]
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
// Recordings and icons rarely change: serve them from the cache first.
const cacheFirst = rel => rel.startsWith('./audio/') || rel.startsWith('./icons/')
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
    const cache = await caches.open(current)
    if (cacheFirst(rel)) {
      const hit = await cache.match(cacheKey)
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok) await cache.put(cacheKey, response.clone())
      return response
    }
    // HTML, JS and curriculum data: network first, so a new deploy shows up right away.
    try {
      const response = await fetch(request, { cache: 'no-cache' })
      if (response.ok) {
        await cache.put(cacheKey, response.clone())
        return response
      }
      return await cache.match(cacheKey) || response
    } catch {
      return await cache.match(cacheKey) || Response.error()
    }
  })())
})
