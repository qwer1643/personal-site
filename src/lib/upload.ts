/**
 * 上传照片到 Supabase Storage 的私有 bucket。
 *
 * publishable key 是公开客户端 key，可以放在前端。
 * 真正的私密权限由 Supabase 的 Storage RLS 规则控制。
 */

const SUPABASE_URL = 'https://ojtsezyicdsvetfslcuo.supabase.co'
const SUPABASE_KEY =
  'sb_publishable_UuMm8rjlsY-gpMljB1BEzA_AhpKKXQ_'
const BUCKET = 'selfies'

export type UploadResult =
  | { ok: true }
  | {
      ok: false
      reason: 'network' | 'rejected' | 'no-consent'
      status?: number
      detail?: string
    }

const TIMEOUT_MS = 30_000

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

function makeObjectPath(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const random = crypto.randomUUID?.() || Math.random().toString(36).slice(2)
  return `selfie-${stamp}-${random}.jpg`
}

async function requestOnce(path: string, blob: Blob): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(
      `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURIComponent(path)}`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': blob.type || 'image/jpeg',
        },
        body: blob,
        credentials: 'omit',
        signal: controller.signal,
      },
    )
  } finally {
    clearTimeout(timer)
  }
}

export async function uploadSelfie(dataUrl: string): Promise<UploadResult> {
  try {
    const blob = await dataUrlToBlob(dataUrl)
    if (blob.size > 6 * 1024 * 1024) {
      return { ok: false, reason: 'rejected', status: 413, detail: '照片超过 6MB' }
    }
    const path = makeObjectPath()

    let res = await requestOnce(path, blob)
    // 网络抖动或 5xx 时重试一次；4xx 不重试。
    // 重试换一个新文件名，避免上次其实已写入导致 409。
    if (!res.ok && res.status >= 500) {
      await new Promise((r) => setTimeout(r, 700))
      res = await requestOnce(makeObjectPath(), blob)
    }

    if (!res.ok) {
      console.warn('[prank] Supabase 拒绝了照片上传，HTTP', res.status)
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
