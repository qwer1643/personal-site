/**
 * 用 Cloudflare REST API 直接部署 Worker，不依赖 wrangler/workerd。
 *
 * 需要的环境变量：
 *   CLOUDFLARE_API_TOKEN   Workers Scripts:Edit + Workers KV Storage:Edit
 *   CLOUDFLARE_ACCOUNT_ID  账户 ID
 *   ADMIN_PASSWORD         后台密码
 *   ALLOWED_ORIGINS        可选，默认 https://qwer1643.github.io
 *
 * 用法：node scripts/deploy.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://api.cloudflare.com/client/v4'
const WORKER_NAME = process.env.WORKER_NAME || 'prank-selfie-api'
const KV_TITLE = 'SELFIES'

const token = process.env.CLOUDFLARE_API_TOKEN
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
const adminPassword = process.env.ADMIN_PASSWORD
const allowedOrigins =
  process.env.ALLOWED_ORIGINS || 'https://qwer1643.github.io'

if (!token) throw new Error('缺少 CLOUDFLARE_API_TOKEN')
if (!accountId) throw new Error('缺少 CLOUDFLARE_ACCOUNT_ID')
if (!adminPassword) throw new Error('缺少 ADMIN_PASSWORD')

const here = path.dirname(fileURLToPath(import.meta.url))
const workerDir = path.resolve(here, '..')
const sourcePath = path.join(workerDir, 'src/index.js')
const source = fs.readFileSync(sourcePath, 'utf8')

async function cf(endpoint, init = {}) {
  const headers = new Headers(init.headers || {})
  headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(`${API}${endpoint}`, { ...init, headers })
  const raw = await res.text()
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    data = { success: false, errors: [{ message: raw.slice(0, 500) }] }
  }

  if (!res.ok || data.success === false) {
    const detail = (data.errors || [])
      .map((error) => error.message || JSON.stringify(error))
      .join('; ')
    throw new Error(`Cloudflare API ${res.status}: ${detail || '未知错误'}`)
  }
  return data.result
}

async function ensureKvNamespace() {
  const namespaces = await cf(
    `/accounts/${accountId}/storage/kv/namespaces?per_page=100`,
  )
  const found = namespaces.find((ns) => ns.title === KV_TITLE)
  if (found) {
    console.log(`使用已有 KV：${found.title} (${found.id})`)
    return found.id
  }

  const created = await cf(`/accounts/${accountId}/storage/kv/namespaces`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: KV_TITLE }),
  })
  console.log(`已创建 KV：${created.title} (${created.id})`)
  return created.id
}

async function deploy() {
  const kvId = await ensureKvNamespace()

  const metadata = {
    main_module: 'index.js',
    compatibility_date: '2026-11-01',
    bindings: [
      {
        type: 'kv_namespace',
        name: 'SELFIES',
        namespace_id: kvId,
      },
      {
        type: 'plain_text',
        name: 'ALLOWED_ORIGINS',
        text: allowedOrigins,
      },
      {
        type: 'secret_text',
        name: 'ADMIN_PASSWORD',
        text: adminPassword,
      },
    ],
  }

  const form = new FormData()
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  )
  form.append(
    'index.js',
    new Blob([source], { type: 'application/javascript+module' }),
    'index.js',
  )

  const result = await cf(
    `/accounts/${accountId}/workers/scripts/${WORKER_NAME}`,
    { method: 'PUT', body: form },
  )

  console.log(`Worker 已部署：${result.id || WORKER_NAME}`)

  // 每 2 天给 Supabase 发一次保活请求。
  await cf(`/accounts/${accountId}/workers/scripts/${WORKER_NAME}/schedules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([{ cron: '17 3 * * *' }]),
  })
  console.log('Cron 已设置：每天一次')

  let subdomain = ''
  try {
    const info = await cf(`/accounts/${accountId}/workers/subdomain`)
    subdomain = info.subdomain || ''
  } catch {
    // 取不到子域不影响部署，用户可以在控制台看。
  }

  if (subdomain) {
    const base = `https://${WORKER_NAME}.${subdomain}.workers.dev`
    console.log(`Worker 地址：${base}`)
    console.log(`健康检查：${base}/health`)
    console.log(`后台地址：${base}/admin`)
  }
}

deploy().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
