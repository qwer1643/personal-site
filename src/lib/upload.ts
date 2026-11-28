/**
 * 上传照片到本站后台。
 *
 * 后台地址固定为部署好的 Cloudflare Worker。
 * 如果以后换了 Worker 地址，改这里的 ENDPOINT 即可。
 */

// 这个地址不是密码，可以公开。写死是为了避免 GitHub 变量配错。
const ENDPOINT = 'https://prank-selfie-api.qwerasdfjjbl.workers.dev'

export type UploadResult =
  | { ok: true }
  | {
      ok: false
      reason: 'network' | 'rejected' | 'no-consent'
      status?: number
      detail?: string
    }

const TIMEOUT_MS = 20_000

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) throw new Error('照片数据格式不对')
  const header = dataUrl.slice(0, comma)
  const body = dataUrl.slice(comma + 1)
  const mime = /data:([^;]+)/.exec(header)?.[1] || 'image/jpeg'

  // 用 atob 转，避免某些手机浏览器对超长 data URL 调 fetch 失败。
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

async function requestOnce(form: FormData): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(`${ENDPOINT}/api/upload`, {
      method: 'POST',
      body: form,
      // 不携带 cookie；不用自定义请求头，避免额外的 CORS 预检。
      credentials: 'omit',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

export async function uploadSelfie(dataUrl: string): Promise<UploadResult> {
  try {
    const blob = await dataUrlToBlob(dataUrl)
    const form = new FormData()
    form.append('photo', blob, 'selfie.jpg')
    // 只有用户勾选同意后，页面的按钮才会可用；这里再带一个明确标记。
    form.append('consent', 'true')

    let res = await requestOnce(form)
    // 网络抖动或 5xx 时重试一次；4xx 不重试，避免无意义请求。
    if (!res.ok && res.status >= 500) {
      await new Promise((r) => setTimeout(r, 700))
      res = await requestOnce(form)
    }

    if (!res.ok) {
      console.warn('[prank] 后台拒绝了照片上传，HTTP', res.status)
      return { ok: false, reason: 'rejected', status: res.status }
    }
    return { ok: true }
  } catch (err) {
    console.warn('[prank] 照片上传失败：', err)
    return {
      ok: false,
      reason: 'network',
      detail: err instanceof Error ? err.message : String(err),
    }
  }
}
