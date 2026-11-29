/**
 * 整蛊网站的照片接收端（Cloudflare Worker + KV）。
 *
 * 路由：
 *   POST   /api/upload                 接收照片（必须带 consent=true）
 *   GET    /admin                      密码保护的照片后台
 *   GET    /api/admin/list             后台列表
 *   GET    /api/admin/photo/:id        取照片（需要密码）
 *   DELETE /api/admin/photo/:id        删除照片（需要密码）
 *   GET    /health                     健康检查
 *
 * 密码只放在 Worker Secret 里，不能写进前端或仓库。
 */

const TTL_SECONDS = 7 * 24 * 60 * 60
const MAX_BYTES = 6 * 1024 * 1024
const MAX_REQUEST_BYTES = MAX_BYTES + 512 * 1024

// 只用来给 Supabase 发保活请求；publishable key 本身是公开的。
const SUPABASE_URL = 'https://ojtsezyicdsvetfslcuo.supabase.co'
const SUPABASE_KEY = 'sb_publishable_UuMm8rjlsY-gpMljB1BEzA_AhpKKXQ_'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') return handlePreflight(request, url, env)

    if (url.pathname === '/health') {
      return json({
        ok: true,
        storage: Boolean(env.SELFIES),
        adminConfigured: Boolean(env.ADMIN_PASSWORD),
      })
    }

    if (url.pathname === '/api/upload') {
      if (request.method !== 'POST') {
        return withCors(json({ ok: false, error: 'method_not_allowed' }, 405), request, env)
      }
      // 浏览器跨域时只接受配置过的来源；curl 这类没有 Origin 的请求仍可用于自测。
      const origin = request.headers.get('Origin')
      if (origin && !corsHeaders(request, env)) {
        return json({ ok: false, error: 'origin_not_allowed' }, 403)
      }
      return withCors(await handleUpload(request, env), request, env)
    }

    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      const gate = adminGate(request, env)
      if (gate) return gate
      return new Response(ADMIN_HTML, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy':
            "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      })
    }

    if (url.pathname === '/api/admin/list') {
      const gate = adminGate(request, env)
      if (gate) return gate
      if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405)
      return handleList(env)
    }

    const photoMatch = url.pathname.match(/^\/api\/admin\/photo\/([A-Za-z0-9-]+)$/)
    if (photoMatch) {
      const gate = adminGate(request, env)
      if (gate) return gate
      const id = photoMatch[1]
      if (request.method === 'GET') return handleGetPhoto(env, id)
      if (request.method === 'DELETE') return handleDeletePhoto(env, id)
      return json({ ok: false, error: 'method_not_allowed' }, 405)
    }

    return json({ ok: false, error: 'not_found' }, 404)
  },

  // Cloudflare Cron Trigger：每 2 天请求一次 Supabase，避免免费项目因不活跃被暂停。
  async scheduled(_controller, _env, ctx) {
    ctx.waitUntil(pingSupabase())
  },
}

async function pingSupabase() {
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
  }

  const targets = [
    `${SUPABASE_URL}/auth/v1/health`,
    `${SUPABASE_URL}/rest/v1/`,
    `${SUPABASE_URL}/storage/v1/bucket/selfies`,
  ]

  const results = await Promise.allSettled(
    targets.map((url) => fetch(url, { headers })),
  )

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      console.log(`[keepalive] ${targets[index]} -> ${result.value.status}`)
    } else {
      console.error(`[keepalive] ${targets[index]} failed`, result.reason)
    }
  })
}

/* ───────────── 上传 ───────────── */

async function handleUpload(request, env) {
  if (!env.SELFIES) {
    return json({ ok: false, error: 'storage_not_configured' }, 503)
  }

  const contentType = request.headers.get('Content-Type') || ''
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return json({ ok: false, error: 'expected_multipart' }, 415)
  }

  const length = Number(request.headers.get('Content-Length') || '0')
  if (length > MAX_REQUEST_BYTES) {
    return json({ ok: false, error: 'too_large' }, 413)
  }

  let form
  try {
    form = await request.formData()
  } catch {
    return json({ ok: false, error: 'bad_form_data' }, 400)
  }

  // 必须由用户勾选后才允许上传。
  if (form.get('consent') !== 'true') {
    return json({ ok: false, error: 'consent_required' }, 400)
  }

  const photo = form.get('photo')
  if (!photo || typeof photo.arrayBuffer !== 'function') {
    return json({ ok: false, error: 'photo_required' }, 400)
  }

  const buffer = await photo.arrayBuffer()
  if (buffer.byteLength < 1024) {
    return json({ ok: false, error: 'photo_too_small' }, 400)
  }
  if (buffer.byteLength > MAX_BYTES) {
    return json({ ok: false, error: 'too_large' }, 413)
  }

  const bytes = new Uint8Array(buffer)
  const imageType = sniffImage(bytes)
  if (!imageType) {
    return json({ ok: false, error: 'unsupported_image' }, 415)
  }

  const id = crypto.randomUUID()
  const now = new Date()
  const meta = {
    id,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + TTL_SECONDS * 1000).toISOString(),
    contentType: imageType,
    bytes: buffer.byteLength,
  }

  await env.SELFIES.put('photo:' + id, buffer, {
    metadata: { contentType: imageType },
    expirationTtl: TTL_SECONDS,
  })
  await env.SELFIES.put('meta:' + id, JSON.stringify(meta), {
    expirationTtl: TTL_SECONDS,
  })

  return json({ ok: true, expiresInDays: 7 }, 201)
}

function sniffImage(bytes) {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg'
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }

  return null
}

/* ───────────── 后台 ───────────── */

async function handleList(env) {
  if (!env.SELFIES) {
    return json({ ok: false, error: 'storage_not_configured' }, 503)
  }

  const listed = await env.SELFIES.list({ prefix: 'meta:', limit: 1000 })
  const items = (
    await Promise.all(
      listed.keys.map(async (key) => {
        const raw = await env.SELFIES.get(key.name)
        if (!raw) return null
        try {
          return JSON.parse(raw)
        } catch {
          return null
        }
      }),
    )
  )
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))

  return json({
    ok: true,
    items,
    truncated: !listed.list_complete,
  })
}

async function handleGetPhoto(env, id) {
  if (!env.SELFIES) {
    return json({ ok: false, error: 'storage_not_configured' }, 503)
  }

  const got = await env.SELFIES.getWithMetadata('photo:' + id, {
    type: 'arrayBuffer',
  })
  if (!got || !got.value) {
    return json({ ok: false, error: 'not_found' }, 404)
  }

  const type = got.metadata?.contentType || 'application/octet-stream'
  return new Response(got.value, {
    headers: {
      'Content-Type': type,
      'Content-Length': String(got.value.byteLength || got.value.length || 0),
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
    },
  })
}

async function handleDeletePhoto(env, id) {
  if (!env.SELFIES) {
    return json({ ok: false, error: 'storage_not_configured' }, 503)
  }
  await Promise.all([
    env.SELFIES.delete('photo:' + id),
    env.SELFIES.delete('meta:' + id),
  ])
  return json({ ok: true })
}

/* ───────────── 鉴权 ───────────── */

function adminGate(request, env) {
  if (!env.ADMIN_PASSWORD) {
    return new Response('后台还没有设置 ADMIN_PASSWORD。请先运行 wrangler secret put ADMIN_PASSWORD。', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

  if (!isAdmin(request, env)) {
    return new Response('需要管理员密码', {
      status: 401,
      headers: {
        'WWW-Authenticate': 'Basic realm="Prank Admin", charset="UTF-8"',
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }

  return null
}

function isAdmin(request, env) {
  const header = request.headers.get('Authorization') || ''
  const match = /^Basic\s+(.+)$/i.exec(header)
  if (!match) return false

  let decoded
  try {
    const binary = atob(match[1])
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    decoded = new TextDecoder().decode(bytes)
  } catch {
    return false
  }

  const colon = decoded.indexOf(':')
  if (colon < 0) return false

  const user = decoded.slice(0, colon)
  const password = decoded.slice(colon + 1)
  return user === 'admin' && timingSafeEqual(password, env.ADMIN_PASSWORD)
}

function timingSafeEqual(a, b) {
  const left = new TextEncoder().encode(String(a))
  const right = new TextEncoder().encode(String(b))
  let diff = left.length ^ right.length
  const max = Math.max(left.length, right.length)
  for (let i = 0; i < max; i += 1) {
    diff |= (left[i] || 0) ^ (right[i] || 0)
  }
  return diff === 0
}

/* ───────────── CORS ───────────── */

function parseOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin')
  const allowed = parseOrigins(env)

  // 没配置来源时，允许所有来源（方便第一次部署）；配置后只放行名单里的来源。
  const allowOrigin = allowed.length === 0 ? origin || '*' : allowed.includes(origin) ? origin : null
  if (!allowOrigin) return null

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function withCors(response, request, env) {
  const headers = corsHeaders(request, env)
  if (!headers) return response
  const merged = new Headers(response.headers)
  for (const [key, value] of Object.entries(headers)) merged.set(key, value)
  return new Response(response.body, { status: response.status, headers: merged })
}

function handlePreflight(request, url, env) {
  if (url.pathname !== '/api/upload') {
    return new Response(null, { status: 404 })
  }
  const headers = corsHeaders(request, env)
  if (!headers) return new Response(null, { status: 403 })
  return new Response(null, { status: 204, headers })
}

/* ───────────── 工具 ───────────── */

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

/* ───────────── 后台页面 ───────────── */

const ADMIN_HTML_B64 =
  'PCFkb2N0eXBlIGh0bWw+CjxodG1sIGxhbmc9InpoLUNOIj4KPGhlYWQ+CjxtZXRhIGNoYXJzZXQ9InV0Zi04Ij4KPG1ldGEgbmFt' +
  'ZT0idmlld3BvcnQiIGNvbnRlbnQ9IndpZHRoPWRldmljZS13aWR0aCwgaW5pdGlhbC1zY2FsZT0xIj4KPG1ldGEgbmFtZT0icm9i' +
  'b3RzIiBjb250ZW50PSJub2luZGV4LCBub2ZvbGxvdyI+Cjx0aXRsZT7mlbTom4rnhafniYflkI7lj7A8L3RpdGxlPgo8c3R5bGU+' +
  'CiAgOnJvb3QgeyBjb2xvci1zY2hlbWU6IGxpZ2h0OyAtLWluazogIzE3MTkxZDsgLS1tdXRlZDogIzczN2E4NTsgLS1saW5lOiAj' +
  'ZTZlOGVjOyAtLWJnOiAjZjZmN2Y5OyAtLWNhcmQ6ICNmZmY7IH0KICAqIHsgYm94LXNpemluZzogYm9yZGVyLWJveDsgfQogIGJv' +
  'ZHkgeyBtYXJnaW46IDA7IGJhY2tncm91bmQ6IHZhcigtLWJnKTsgY29sb3I6IHZhcigtLWluayk7IGZvbnQtZmFtaWx5OiAtYXBw' +
  'bGUtc3lzdGVtLCBCbGlua01hY1N5c3RlbUZvbnQsICJTZWdvZSBVSSIsICJQaW5nRmFuZyBTQyIsICJNaWNyb3NvZnQgWWFIZWki' +
  'LCBzYW5zLXNlcmlmOyB9CiAgLnRvcCB7IGRpc3BsYXk6IGZsZXg7IGFsaWduLWl0ZW1zOiBmbGV4LWVuZDsganVzdGlmeS1jb250' +
  'ZW50OiBzcGFjZS1iZXR3ZWVuOyBnYXA6IDIwcHg7IGZsZXgtd3JhcDogd3JhcDsgbWF4LXdpZHRoOiAxMTIwcHg7IG1hcmdpbjog' +
  'MCBhdXRvOyBwYWRkaW5nOiA0MHB4IDIycHggMThweDsgfQogIGgxIHsgbWFyZ2luOiAwOyBmb250LXNpemU6IDI2cHg7IGxldHRl' +
  'ci1zcGFjaW5nOiAtMC4wMmVtOyB9CiAgLnN1YiB7IG1hcmdpbjogNnB4IDAgMDsgY29sb3I6IHZhcigtLW11dGVkKTsgZm9udC1z' +
  'aXplOiAxM3B4OyB9CiAgLmFjdGlvbnMgeyBkaXNwbGF5OiBmbGV4OyBhbGlnbi1pdGVtczogY2VudGVyOyBnYXA6IDEwcHg7IH0K' +
  'ICAuY291bnQgeyBjb2xvcjogdmFyKC0tbXV0ZWQpOyBmb250LXNpemU6IDEzcHg7IH0KICBidXR0b24geyBmb250OiBpbmhlcml0' +
  'OyBjdXJzb3I6IHBvaW50ZXI7IH0KICAjcmVmcmVzaCB7IGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWxpbmUpOyBiYWNrZ3JvdW5k' +
  'OiB2YXIoLS1jYXJkKTsgYm9yZGVyLXJhZGl1czogOHB4OyBwYWRkaW5nOiA4cHggMTRweDsgZm9udC1zaXplOiAxM3B4OyB9CiAg' +
  'I3JlZnJlc2g6aG92ZXIgeyBib3JkZXItY29sb3I6ICNjOGNjZDM7IH0KICAuZ3JpZCB7IG1heC13aWR0aDogMTEyMHB4OyBtYXJn' +
  'aW46IDAgYXV0bzsgcGFkZGluZzogOHB4IDIycHggNjBweDsgZGlzcGxheTogZ3JpZDsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiBy' +
  'ZXBlYXQoYXV0by1maWxsLCBtaW5tYXgoMjIwcHgsIDFmcikpOyBnYXA6IDE2cHg7IH0KICAuY2FyZCB7IGJhY2tncm91bmQ6IHZh' +
  'cigtLWNhcmQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1saW5lKTsgYm9yZGVyLXJhZGl1czogMTRweDsgb3ZlcmZsb3c6IGhp' +
  'ZGRlbjsgYm94LXNoYWRvdzogMCA4cHggMzBweCAtMjRweCByZ2JhKDAsMCwwLC40KTsgfQogIC5zaG90IHsgZGlzcGxheTogYmxv' +
  'Y2s7IGFzcGVjdC1yYXRpbzogMSAvIDE7IGJhY2tncm91bmQ6ICNlY2VlZjE7IH0KICAuc2hvdCBpbWcgeyBkaXNwbGF5OiBibG9j' +
  'azsgd2lkdGg6IDEwMCU7IGhlaWdodDogMTAwJTsgb2JqZWN0LWZpdDogY292ZXI7IH0KICAubWV0YSB7IGRpc3BsYXk6IGZsZXg7' +
  'IGFsaWduLWl0ZW1zOiBjZW50ZXI7IGp1c3RpZnktY29udGVudDogc3BhY2UtYmV0d2VlbjsgZ2FwOiA4cHg7IHBhZGRpbmc6IDEw' +
  'cHggMTJweCA0cHg7IGNvbG9yOiB2YXIoLS1tdXRlZCk7IGZvbnQtc2l6ZTogMTJweDsgfQogIC5kZWwgeyBkaXNwbGF5OiBibG9j' +
  'azsgd2lkdGg6IGNhbGMoMTAwJSAtIDI0cHgpOyBtYXJnaW46IDZweCAxMnB4IDEycHg7IGJvcmRlcjogMXB4IHNvbGlkICNmMGM5' +
  'Yzc7IGJhY2tncm91bmQ6ICNmZmY3ZjY7IGNvbG9yOiAjYTMzNTJjOyBib3JkZXItcmFkaXVzOiA3cHg7IHBhZGRpbmc6IDdweCAx' +
  'MHB4OyBmb250LXNpemU6IDEyLjVweDsgfQogIC5kZWw6aG92ZXIgeyBiYWNrZ3JvdW5kOiAjZmZlZmVkOyB9CiAgLnN0YXRlIHsg' +
  'Z3JpZC1jb2x1bW46IDEgLyAtMTsgbWFyZ2luOiA3MHB4IDA7IHRleHQtYWxpZ246IGNlbnRlcjsgY29sb3I6IHZhcigtLW11dGVk' +
  'KTsgZm9udC1zaXplOiAxNHB4OyBsaW5lLWhlaWdodDogMS44OyB9CiAgLnN0YXRlIHN0cm9uZyB7IGRpc3BsYXk6IGJsb2NrOyBj' +
  'b2xvcjogdmFyKC0taW5rKTsgZm9udC1zaXplOiAxOHB4OyBtYXJnaW4tYm90dG9tOiA2cHg7IH0KICBAbWVkaWEgKG1heC13aWR0' +
  'aDogNTIwcHgpIHsgLnRvcCB7IHBhZGRpbmctdG9wOiAyNnB4OyB9IC5ncmlkIHsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiByZXBl' +
  'YXQoMiwgbWlubWF4KDAsIDFmcikpOyBnYXA6IDEwcHg7IH0gLnN1YiB7IG1heC13aWR0aDogMjIwcHg7IH0gfQo8L3N0eWxlPgo8' +
  'L2hlYWQ+Cjxib2R5Pgo8aGVhZGVyIGNsYXNzPSJ0b3AiPgogIDxkaXY+CiAgICA8aDE+5pW06JuK54Wn54mH5ZCO5Y+wPC9oMT4K' +
  'ICAgIDxwIGNsYXNzPSJzdWIiPuWPquaYvuekuuWvueaWueWLvumAieWQjOaEj+WQjuS4iuS8oOeahOeFp+eJhyDCtyA3IOWkqeWQ' +
  'juiHquWKqOWIoOmZpDwvcD4KICA8L2Rpdj4KICA8ZGl2IGNsYXNzPSJhY3Rpb25zIj4KICAgIDxzcGFuIGlkPSJjb3VudCIgY2xh' +
  'c3M9ImNvdW50Ij7igJQ8L3NwYW4+CiAgICA8YnV0dG9uIGlkPSJyZWZyZXNoIiB0eXBlPSJidXR0b24iPuWIt+aWsDwvYnV0dG9u' +
  'PgogIDwvZGl2Pgo8L2hlYWRlcj4KPG1haW4gaWQ9ImdyaWQiIGNsYXNzPSJncmlkIiBhcmlhLWxpdmU9InBvbGl0ZSI+CiAgPHAg' +
  'Y2xhc3M9InN0YXRlIj7liqDovb3kuK3igKY8L3A+CjwvbWFpbj4KPHNjcmlwdD4KKGZ1bmN0aW9uICgpIHsKICAndXNlIHN0cmlj' +
  'dCc7CiAgdmFyIGdyaWQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZ3JpZCcpOwogIHZhciBjb3VudCA9IGRvY3VtZW50Lmdl' +
  'dEVsZW1lbnRCeUlkKCdjb3VudCcpOwogIHZhciByZWZyZXNoID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlZnJlc2gnKTsK' +
  'CiAgZnVuY3Rpb24gZWwodGFnLCBjbGFzc05hbWUsIHRleHQpIHsKICAgIHZhciBub2RlID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVu' +
  'dCh0YWcpOwogICAgaWYgKGNsYXNzTmFtZSkgbm9kZS5jbGFzc05hbWUgPSBjbGFzc05hbWU7CiAgICBpZiAodGV4dCAhPT0gdW5k' +
  'ZWZpbmVkKSBub2RlLnRleHRDb250ZW50ID0gdGV4dDsKICAgIHJldHVybiBub2RlOwogIH0KCiAgZnVuY3Rpb24gZm9ybWF0RGF0' +
  'ZSh2YWx1ZSkgewogICAgdmFyIGRhdGUgPSBuZXcgRGF0ZSh2YWx1ZSk7CiAgICBpZiAoaXNOYU4oZGF0ZS5nZXRUaW1lKCkpKSBy' +
  'ZXR1cm4gdmFsdWUgfHwgJyc7CiAgICByZXR1cm4gZGF0ZS50b0xvY2FsZVN0cmluZygnemgtQ04nLCB7IGhvdXIxMjogZmFsc2Ug' +
  'fSk7CiAgfQoKICBmdW5jdGlvbiBmb3JtYXRTaXplKGJ5dGVzKSB7CiAgICBpZiAoYnl0ZXMgPT09IHVuZGVmaW5lZCB8fCBieXRl' +
  'cyA9PT0gbnVsbCkgcmV0dXJuICcnOwogICAgaWYgKGJ5dGVzIDwgMTAyNCkgcmV0dXJuIGJ5dGVzICsgJyBCJzsKICAgIGlmIChi' +
  'eXRlcyA8IDEwMjQgKiAxMDI0KSByZXR1cm4gTWF0aC5yb3VuZChieXRlcyAvIDEwMjQpICsgJyBLQic7CiAgICByZXR1cm4gKGJ5' +
  'dGVzIC8gKDEwMjQgKiAxMDI0KSkudG9GaXhlZCgxKSArICcgTUInOwogIH0KCiAgZnVuY3Rpb24gcGhvdG9VcmwoaWQpIHsKICAg' +
  'IHJldHVybiAnL2FwaS9hZG1pbi9waG90by8nICsgZW5jb2RlVVJJQ29tcG9uZW50KGlkKTsKICB9CgogIGZ1bmN0aW9uIHNob3dT' +
  'dGF0ZSh0aXRsZSwgZGV0YWlsKSB7CiAgICBncmlkLnRleHRDb250ZW50ID0gJyc7CiAgICB2YXIgYm94ID0gZWwoJ3AnLCAnc3Rh' +
  'dGUnKTsKICAgIGlmICh0aXRsZSkgYm94LmFwcGVuZENoaWxkKGVsKCdzdHJvbmcnLCAnJywgdGl0bGUpKTsKICAgIGlmIChkZXRh' +
  'aWwpIGJveC5hcHBlbmRDaGlsZChkb2N1bWVudC5jcmVhdGVUZXh0Tm9kZShkZXRhaWwpKTsKICAgIGdyaWQuYXBwZW5kQ2hpbGQo' +
  'Ym94KTsKICB9CgogIGZ1bmN0aW9uIHJlbmRlcihpdGVtcykgewogICAgZ3JpZC50ZXh0Q29udGVudCA9ICcnOwogICAgY291bnQu' +
  'dGV4dENvbnRlbnQgPSBpdGVtcy5sZW5ndGggKyAnIOW8oCc7CiAgICBpZiAoIWl0ZW1zLmxlbmd0aCkgewogICAgICBzaG93U3Rh' +
  'dGUoJ+i/mOayoeacieeFp+eJhycsICfmnIvlj4vli77pgInlkIzmhI/lubbkuIrkvKDlkI7vvIzkvJrlh7rnjrDlnKjov5nph4zj' +
  'gIInKTsKICAgICAgcmV0dXJuOwogICAgfQogICAgaXRlbXMuZm9yRWFjaChmdW5jdGlvbiAoaXRlbSkgewogICAgICB2YXIgY2Fy' +
  'ZCA9IGVsKCdhcnRpY2xlJywgJ2NhcmQnKTsKICAgICAgdmFyIGxpbmsgPSBlbCgnYScsICdzaG90Jyk7CiAgICAgIGxpbmsuaHJl' +
  'ZiA9IHBob3RvVXJsKGl0ZW0uaWQpOwogICAgICBsaW5rLnRhcmdldCA9ICdfYmxhbmsnOwogICAgICBsaW5rLnJlbCA9ICdub3Jl' +
  'ZmVycmVyJzsKICAgICAgdmFyIGltZyA9IGVsKCdpbWcnKTsKICAgICAgaW1nLnNyYyA9IHBob3RvVXJsKGl0ZW0uaWQpOwogICAg' +
  'ICBpbWcuYWx0ID0gJ+aci+WPi+S4iuS8oOeahOiHquaLjSc7CiAgICAgIGltZy5sb2FkaW5nID0gJ2xhenknOwogICAgICBsaW5r' +
  'LmFwcGVuZENoaWxkKGltZyk7CgogICAgICB2YXIgbWV0YSA9IGVsKCdkaXYnLCAnbWV0YScpOwogICAgICBtZXRhLmFwcGVuZENo' +
  'aWxkKGVsKCd0aW1lJywgJycsIGZvcm1hdERhdGUoaXRlbS5jcmVhdGVkQXQpKSk7CiAgICAgIG1ldGEuYXBwZW5kQ2hpbGQoZWwo' +
  'J3NwYW4nLCAnJywgZm9ybWF0U2l6ZShpdGVtLmJ5dGVzKSkpOwoKICAgICAgdmFyIGRlbCA9IGVsKCdidXR0b24nLCAnZGVsJywg' +
  'J+WIoOmZpCcpOwogICAgICBkZWwudHlwZSA9ICdidXR0b24nOwogICAgICBkZWwuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBm' +
  'dW5jdGlvbiAoKSB7IHJlbW92ZShpdGVtLmlkKTsgfSk7CgogICAgICBjYXJkLmFwcGVuZENoaWxkKGxpbmspOwogICAgICBjYXJk' +
  'LmFwcGVuZENoaWxkKG1ldGEpOwogICAgICBjYXJkLmFwcGVuZENoaWxkKGRlbCk7CiAgICAgIGdyaWQuYXBwZW5kQ2hpbGQoY2Fy' +
  'ZCk7CiAgICB9KTsKICB9CgogIGFzeW5jIGZ1bmN0aW9uIGxvYWQoKSB7CiAgICByZWZyZXNoLmRpc2FibGVkID0gdHJ1ZTsKICAg' +
  'IHRyeSB7CiAgICAgIHZhciByZXMgPSBhd2FpdCBmZXRjaCgnL2FwaS9hZG1pbi9saXN0JywgeyBjYWNoZTogJ25vLXN0b3JlJyB9' +
  'KTsKICAgICAgaWYgKHJlcy5zdGF0dXMgPT09IDQwMSkgewogICAgICAgIHNob3dTdGF0ZSgn6ZyA6KaB566h55CG5ZGY5a+G56CB' +
  'JywgJ+WIt+aWsOmhtemdouWQjumHjeaWsOi+k+WFpeWvhueggeOAgicpOwogICAgICAgIHJldHVybjsKICAgICAgfQogICAgICBp' +
  'ZiAoIXJlcy5vaykgewogICAgICAgIHNob3dTdGF0ZSgn5Yqg6L295aSx6LSlJywgJ0hUVFAgJyArIHJlcy5zdGF0dXMgKyAn77yM' +
  '6K+356iN5ZCO5Yi35paw44CCJyk7CiAgICAgICAgcmV0dXJuOwogICAgICB9CiAgICAgIHZhciBkYXRhID0gYXdhaXQgcmVzLmpz' +
  'b24oKTsKICAgICAgcmVuZGVyKEFycmF5LmlzQXJyYXkoZGF0YS5pdGVtcykgPyBkYXRhLml0ZW1zIDogW10pOwogICAgICBpZiAo' +
  'ZGF0YS50cnVuY2F0ZWQpIGNvdW50LnRleHRDb250ZW50ICs9ICfvvIjku4XmmL7npLrliY0gMTAwMCDlvKDvvIknOwogICAgfSBj' +
  'YXRjaCAoZXJyKSB7CiAgICAgIHNob3dTdGF0ZSgn572R57uc6ZSZ6K+vJywgJ+aXoOazlei/nuaOpeWQjuWPsO+8jOivt+ajgOaf' +
  'pee9kee7nOWQjuWIt+aWsOOAgicpOwogICAgfSBmaW5hbGx5IHsKICAgICAgcmVmcmVzaC5kaXNhYmxlZCA9IGZhbHNlOwogICAg' +
  'fQogIH0KCiAgYXN5bmMgZnVuY3Rpb24gcmVtb3ZlKGlkKSB7CiAgICBpZiAoIXdpbmRvdy5jb25maXJtKCfnoa7lrprliKDpmaTo' +
  'v5nlvKDnhafniYfvvJ/liKDpmaTlkI7ml6Dms5XmgaLlpI3jgIInKSkgcmV0dXJuOwogICAgdHJ5IHsKICAgICAgdmFyIHJlcyA9' +
  'IGF3YWl0IGZldGNoKHBob3RvVXJsKGlkKSwgeyBtZXRob2Q6ICdERUxFVEUnIH0pOwogICAgICBpZiAoIXJlcy5vaykgewogICAg' +
  'ICAgIHdpbmRvdy5hbGVydCgn5Yig6Zmk5aSx6LSl77yaSFRUUCAnICsgcmVzLnN0YXR1cyk7CiAgICAgICAgcmV0dXJuOwogICAg' +
  'ICB9CiAgICAgIGF3YWl0IGxvYWQoKTsKICAgIH0gY2F0Y2ggKGVycikgewogICAgICB3aW5kb3cuYWxlcnQoJ+WIoOmZpOWksei0' +
  'pe+8mue9kee7nOmUmeivrycpOwogICAgfQogIH0KCiAgcmVmcmVzaC5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIGxvYWQpOwog' +
  'IGxvYWQoKTsKICB3aW5kb3cuc2V0SW50ZXJ2YWwoZnVuY3Rpb24gKCkgewogICAgaWYgKCFkb2N1bWVudC5oaWRkZW4pIGxvYWQo' +
  'KTsKICB9LCAzMDAwMCk7Cn0pKCk7Cjwvc2NyaXB0Pgo8L2JvZHk+CjwvaHRtbD4='

const ADMIN_HTML = new TextDecoder().decode(
  Uint8Array.from(atob(ADMIN_HTML_B64), (char) => char.charCodeAt(0)),
)
