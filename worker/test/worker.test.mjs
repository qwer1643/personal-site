import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../src/index.js'

const ORIGIN = 'https://example.com'
const PASSWORD = 'test-pass'
const AUTH = 'Basic ' + Buffer.from(`admin:${PASSWORD}`).toString('base64')

class MockKV {
  constructor() {
    this.entries = new Map()
  }

  async put(key, value, options = {}) {
    let bytes
    if (typeof value === 'string') {
      bytes = new TextEncoder().encode(value)
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value.slice(0))
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(
        value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
      )
    } else {
      throw new TypeError('unsupported KV value')
    }

    this.entries.set(key, {
      bytes,
      metadata: options.metadata || null,
      expiresAt: options.expirationTtl
        ? Date.now() + options.expirationTtl * 1000
        : null,
    })
  }

  async get(key, options = {}) {
    const entry = this.entries.get(key)
    if (!entry) return null
    if (options.type === 'arrayBuffer') return entry.bytes.slice().buffer
    return new TextDecoder().decode(entry.bytes)
  }

  async getWithMetadata(key, options = {}) {
    const entry = this.entries.get(key)
    if (!entry) return { value: null, metadata: null }
    const value =
      options.type === 'arrayBuffer'
        ? entry.bytes.slice().buffer
        : new TextDecoder().decode(entry.bytes)
    return { value, metadata: entry.metadata }
  }

  async delete(key) {
    this.entries.delete(key)
  }

  async list(options = {}) {
    const prefix = options.prefix || ''
    const limit = options.limit || 1000
    const all = [...this.entries.keys()].filter((key) => key.startsWith(prefix)).sort()
    const page = all.slice(0, limit)
    return {
      keys: page.map((name) => ({ name })),
      list_complete: page.length === all.length,
      cursor: undefined,
    }
  }
}

function makeEnv(overrides = {}) {
  return {
    SELFIES: new MockKV(),
    ADMIN_PASSWORD: PASSWORD,
    ALLOWED_ORIGINS: ORIGIN,
    ...overrides,
  }
}

function jpeg(size = 2048) {
  const bytes = new Uint8Array(size)
  bytes.set([0xff, 0xd8, 0xff, 0xe0])
  return bytes
}

function uploadRequest({ consent = true, bytes = jpeg(), origin = ORIGIN } = {}) {
  const form = new FormData()
  form.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'selfie.jpg')
  if (consent !== null) form.append('consent', String(consent))

  return new Request('https://api.test/api/upload', {
    method: 'POST',
    body: form,
    headers: origin ? { Origin: origin } : {},
  })
}

function adminRequest(path, init = {}) {
  const headers = new Headers(init.headers)
  headers.set('Authorization', AUTH)
  return new Request(`https://api.test${path}`, { ...init, headers })
}

test('CORS 预检只放行配置过的来源', async () => {
  const env = makeEnv()
  const ok = await worker.fetch(
    new Request('https://api.test/api/upload', {
      method: 'OPTIONS',
      headers: {
        Origin: ORIGIN,
        'Access-Control-Request-Method': 'POST',
      },
    }),
    env,
  )
  assert.equal(ok.status, 204)
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), ORIGIN)

  const denied = await worker.fetch(
    new Request('https://api.test/api/upload', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'POST',
      },
    }),
    env,
  )
  assert.equal(denied.status, 403)
})

test('没有勾选同意时拒绝上传', async () => {
  const env = makeEnv()
  const res = await worker.fetch(uploadRequest({ consent: false }), env)
  assert.equal(res.status, 400)
  assert.equal((await res.json()).error, 'consent_required')
  assert.equal(env.SELFIES.entries.size, 0)
})

test('非图片文件会被拒绝', async () => {
  const env = makeEnv()
  const bytes = new TextEncoder().encode('not an image'.repeat(200))
  const res = await worker.fetch(uploadRequest({ bytes }), env)
  assert.equal(res.status, 415)
  assert.equal((await res.json()).error, 'unsupported_image')
})

test('未授权来源不能上传', async () => {
  const env = makeEnv()
  const res = await worker.fetch(
    uploadRequest({ origin: 'https://evil.example' }),
    env,
  )
  assert.equal(res.status, 403)
})

test('上传后后台能列出、查看、删除照片', async () => {
  const env = makeEnv()

  const upload = await worker.fetch(uploadRequest(), env)
  assert.equal(upload.status, 201)
  assert.equal((await upload.json()).ok, true)

  const unauth = await worker.fetch(
    new Request('https://api.test/api/admin/list'),
    env,
  )
  assert.equal(unauth.status, 401)

  const list = await worker.fetch(adminRequest('/api/admin/list'), env)
  assert.equal(list.status, 200)
  const data = await list.json()
  assert.equal(data.items.length, 1)
  assert.equal(data.items[0].contentType, 'image/jpeg')
  assert.ok(data.items[0].id)

  const photo = await worker.fetch(
    adminRequest(`/api/admin/photo/${data.items[0].id}`),
    env,
  )
  assert.equal(photo.status, 200)
  assert.equal(photo.headers.get('Content-Type'), 'image/jpeg')
  assert.equal((await photo.arrayBuffer()).byteLength, 2048)

  const remove = await worker.fetch(
    adminRequest(`/api/admin/photo/${data.items[0].id}`, { method: 'DELETE' }),
    env,
  )
  assert.equal(remove.status, 200)

  const after = await worker.fetch(adminRequest('/api/admin/list'), env)
  assert.equal((await after.json()).items.length, 0)
})

test('后台页面需要密码', async () => {
  const env = makeEnv()
  const denied = await worker.fetch(new Request('https://api.test/admin'), env)
  assert.equal(denied.status, 401)

  const page = await worker.fetch(adminRequest('/admin'), env)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /整蛊照片后台/)
})

test('没设置密码时后台给出明确提示', async () => {
  const env = makeEnv({ ADMIN_PASSWORD: '' })
  const res = await worker.fetch(new Request('https://api.test/admin'), env)
  assert.equal(res.status, 503)
  assert.match(await res.text(), /ADMIN_PASSWORD/)
})
