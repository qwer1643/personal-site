/**
 * 把 dist/ 里的产物压成一个自包含的 HTML：
 *  - <link rel=stylesheet href=...>  -> <style>...</style>
 *  - <script type=module src=...>    -> <script type=module>...</script>
 * 产物写到 single/index.html，可丢到任意静态位置，也能直接用 CDN 单文件访问。
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

const root = process.cwd()
const dist = join(root, 'dist')
let html = readFileSync(join(dist, 'index.html'), 'utf8')

// 资源路径可能带 base 前缀（GitHub Pages 子路径部署时是 /<repo>/assets/…），
// 统一裁到 assets/ 开头，再按 dist 目录去读
const toLocal = (p) => join(dist, 'assets/' + p.replace(/^.*?\/assets\//, ''))

// 内联样式
html = html.replace(
  /<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
  (_m, href) => {
    const css = readFileSync(toLocal(href), 'utf8')
    return `<style>${css}</style>`
  },
)

// 内联脚本（type=module 的还可能是 crossorigin 形式）
html = html.replace(
  /<script[^>]*src="([^"]+)"[^>]*><\/script>/g,
  (_m, src) => {
    const js = readFileSync(toLocal(src), 'utf8')
    return `<script type="module">${js}</script>`
  },
)

// 1) 仓库里的 single/index.html —— 给 jsDelivr / GitHack 等单文件 CDN 用
mkdirSync(join(root, 'single'), { recursive: true })
writeFileSync(join(root, 'single', 'index.html'), html)

// 2) dist/single/index.html —— 会随 Pages 一起发布，即 <站点>/single/
mkdirSync(join(dist, 'single'), { recursive: true })
writeFileSync(join(dist, 'single', 'index.html'), html)

const size = Buffer.byteLength(html)
console.log(`single/index.html  ${(size / 1024).toFixed(1)} KB`)
console.log('剩余外部引用:', (html.match(/src="[^"]+"/g) || []).length, '个')
