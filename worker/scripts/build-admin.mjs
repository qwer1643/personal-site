/**
 * 把 src/admin.html 编成 base64，写回 src/index.js 的 ADMIN_HTML_B64。
 *
 * 这样 Worker 源码里没有大段 HTML 和反引号，手机网页编辑器粘贴时
 * 不容易把模板字符串弄坏。
 *
 * 用法：npm run build:admin
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const workerDir = path.resolve(here, '..')
const htmlPath = path.join(workerDir, 'src/admin.html')
const indexPath = path.join(workerDir, 'src/index.js')

const html = fs.readFileSync(htmlPath, 'utf8')
const base64 = Buffer.from(html, 'utf8').toString('base64')
const chunks = base64.match(/.{1,100}/g) ?? []

const block = [
  'const ADMIN_HTML_B64 =',
  ...chunks.map((chunk, index) => {
    const suffix = index < chunks.length - 1 ? ' +' : ''
    return `  '${chunk}'${suffix}`
  }),
  '',
  'const ADMIN_HTML = new TextDecoder().decode(',
  '  Uint8Array.from(atob(ADMIN_HTML_B64), (char) => char.charCodeAt(0)),',
  ')',
  '',
].join('\n')

const source = fs.readFileSync(indexPath, 'utf8')
const start = source.indexOf('const ADMIN_HTML_B64 =')
if (start < 0) throw new Error('index.js 里找不到 ADMIN_HTML_B64')

fs.writeFileSync(indexPath, source.slice(0, start) + block)
console.log(`已写入 ${path.relative(workerDir, indexPath)}（HTML ${html.length} 字符）`)
