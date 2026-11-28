/* 缓存 MediaPipe 的人脸模型和 WASM，避免每次打开都重新下载 18MB。 */
const CACHE = 'prank-mediapipe-v1'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names
          .filter((name) => name.startsWith('prank-mediapipe-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return

  if (url.pathname.endsWith('/mediapipe/wasm/vision_wasm_internal.wasm')) {
    event.respondWith(serveWasm(event.request))
    return
  }

  if (
    url.pathname.includes('/mediapipe/') ||
    url.pathname.includes('/assets/vision_bundle-')
  ) {
    event.respondWith(cacheFirst(event.request))
  }
})

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  if (hit) return hit

  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

async function serveWasm(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  if (hit) return hit

  // 优先拿 gzip 版本（14MB -> 4MB），在浏览器里解压后当成 .wasm 返回。
  try {
    const gz = await fetch(`${request.url}.gz`, { cache: 'force-cache' })
    if (gz.ok) {
      let buffer

      // 有些静态托管会对 .gz 自动加 Content-Encoding，此时 fetch 已经解压过了。
      if (gz.headers.get('content-encoding')) {
        buffer = await gz.arrayBuffer()
      } else if (typeof DecompressionStream !== 'undefined') {
        const stream = gz.body.pipeThrough(new DecompressionStream('gzip'))
        buffer = await new Response(stream).arrayBuffer()
      }

      if (buffer) {
        const response = new Response(buffer, {
          headers: {
            'Content-Type': 'application/wasm',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        })
        await cache.put(request, response.clone())
        return response
      }
    }
  } catch (error) {
    console.warn('[prank] WASM 压缩版加载失败，回退原文件', error)
  }

  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}
