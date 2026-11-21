# 个人主页（React + Vite）

一个纯前端的个人展示站：首屏、关于、作品、技能、联系五个区块。
没有后端、没有数据库，构建产物是一堆静态文件，所以能放在任何静态托管上，全球可访问。

## 技术栈

- **React 18 + TypeScript**：页面由组件拼装，不是手写 HTML
- **Vite 5**：开发服务器与构建
- **纯 CSS**：自己写的设计系统（CSS 变量 + Grid/Flex），没有引入 UI 框架，产物很小

## 目录

```
personal-site/
├─ index.html            # 唯一的 HTML 外壳（挂载点 + SEO 标签）
├─ src/
│  ├─ main.tsx           # 入口
│  ├─ App.tsx            # 页面结构
│  ├─ styles.css         # 全站样式与设计变量
│  ├─ data/site.ts       # ★ 所有文案都在这里，改这个文件即可
│  ├─ components/        # Header / Hero / About / Projects / Skills / Contact / Footer
│  └─ hooks/useReveal.ts # 滚动揭示动画
└─ .github/workflows/deploy.yml  # GitHub Pages 自动部署
```

## 本地跑起来

```bash
cd personal-site
pnpm install      # 或 npm install
pnpm dev          # 打开 http://127.0.0.1:5173
pnpm build        # 产物在 dist/
pnpm preview      # 本地预览构建结果
```

## 换成你自己的内容

只需要改 `src/data/site.ts`：名字、身份、简介、作品列表、技能、社交账号都在里面，
带 `TODO` 注释的就是要替换的地方。改完保存，开发服务器会自动刷新。

顺手也把 `index.html` 里的 `<title>`、`description`、`og:*` 换成你的（这些决定搜索结果和分享卡片的显示）。

## 部署（三选一，都是免费、都能被所有人访问）

### A. Cloudflare Pages —— 最省事

两种方式任选：

1. **拖文件**：Cloudflare 控制台 → Workers & Pages → Create → Pages → Upload assets，
   把 `dist/` 整个文件夹拖进去，得到一个 `*.pages.dev` 域名。
2. **命令行**：

   ```bash
   pnpm build
   npx wrangler pages deploy dist --project-name 你的项目名
   ```

   第一次会要求登录（浏览器授权）。之后每次更新：`pnpm build && npx wrangler pages deploy dist`。

### B. Vercel

```bash
pnpm build
npx vercel --prod
```

Vercel 会自动识别 Vite，构建命令 `npm run build`、输出目录 `dist`。
得到的 `*.vercel.app` 域名可以直接发给别人。

> 注：`vercel` / `wrangler` 需要你本人登录自己的账号 —— 这两步我做不了，得你授权。

### C. GitHub Pages（仓库 + 自动部署）

1. 建一个仓库，把本项目推上去。
2. 仓库 Settings → Pages → Source 选 **GitHub Actions**。
3. 推送后 `.github/workflows/deploy.yml` 会自动构建并发布到
   `https://<用户名>.github.io/<仓库名>/`。

仓库名不是 `<用户名>.github.io` 时，站点在子路径下，工作流已经自动设置了
`BASE_PATH=/<仓库名>/`，不用手动改。

## 换成自己的域名

- Cloudflare Pages / Vercel：项目设置 → Custom domains → 按提示加一条 CNAME。
- GitHub Pages：仓库 Settings → Pages → Custom domain，然后在 DNS 加 CNAME 指向
  `<用户名>.github.io`。

## 说明 / 边界

- 这是**静态站**：没有登录、留言、上传。要这些功能得接后端（Supabase、Cloudflare
  Functions、自建 API 都行），可以再告诉我。
- 表单想收邮件又不想写后端，可以接 Formspree / Cloudflare 的静态表单服务。
- 页面里没有第三方统计和字体请求，所以打开很快，也不会有 cookie 弹窗。
