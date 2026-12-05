/**
 * 在进入网站时就开始下载人脸模型和 WASM，而不是等用户点“开启摄像头”。
 * Service Worker 已就绪时，.wasm 请求会被它替换成 4MB 的 gzip 解压版。
 */

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')
let started = false

function waitForServiceWorker(ms: number): Promise<void> {
  if (!('serviceWorker' in navigator)) return Promise.resolve()
  return Promise.race([
    navigator.serviceWorker.ready.then(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, ms)),
  ])
}

export function preloadFaceAssets() {
  if (started || typeof window === 'undefined') return
  started = true

  void waitForServiceWorker(1500).then(() => {
    const urls = [
      `${BASE}/mediapipe/wasm/vision_wasm_internal.wasm`,
      `${BASE}/mediapipe/face_landmarker.task`,
    ]
    for (const url of urls) {
      fetch(url, { cache: 'force-cache' }).catch(() => {})
    }
  })
}
