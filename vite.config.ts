import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages 部署在 https://<user>.github.io/<repo>/ 时，用 BASE_PATH=/<repo>/ 构建。
// Cloudflare Pages / Vercel 部署在域名根目录，保持默认 '/' 即可。
export default defineConfig({
  plugins: [react()],
  base: process.env.BASE_PATH || '/',
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
})
