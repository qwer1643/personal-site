> 说明：线上照片已经改用 Supabase Storage。本 Worker 现在只负责每天 ping 一次 Supabase，防止免费项目因不活跃被暂停；旧的上传/后台代码保留但前端不再调用。

# 照片接收端（Cloudflare Worker + KV）

GitHub Pages 只能放静态文件，收不了照片。这个小 Worker 负责：

- 接收勾选同意后上传的自拍；
- 存进私有 KV（不生成公开图片链接）；
- 提供带密码的后台，查看 / 删除照片；
- 照片写入时设置 **7 天自动过期**。

后台用户名固定为 `admin`，密码通过 Cloudflare Secret 设置。

---

## 1. 准备

需要一个 Cloudflare 账号（免费版即可），以及 Node.js 20+。

```bash
cd worker
npm install
npx wrangler login
```

`wrangler login` 会打开浏览器让你授权自己的 Cloudflare 账号。

## 2. 创建 KV 存储

```bash
npx wrangler kv namespace create SELFIES
```

输出里会有一行 `id = "xxxxxxxx..."`，把它填进 `wrangler.toml`：

```toml
[[kv_namespaces]]
binding = "SELFIES"
id = "刚刚拿到的 id"
```

同时把 `[vars]` 里的 `ALLOWED_ORIGINS` 改成你的站点来源。  
GitHub Pages 的仓库地址是 `https://qwer1643.github.io/personal-site/`，
那么来源（Origin）只写到域名：

```toml
ALLOWED_ORIGINS = "https://qwer1643.github.io,http://localhost:5173"
```

## 3. 设置后台密码

```bash
npx wrangler secret put ADMIN_PASSWORD
```

按提示输入一个只有你知道的密码。它不会出现在代码或仓库里。

## 4. 部署

```bash
npm run deploy
```

部署成功后会得到一个地址，例如：

```text
https://prank-selfie-api.your-subdomain.workers.dev
```

先打开 `/health`，应看到：

```json
{ "ok": true, "storage": true, "adminConfigured": true }
```

后台地址是：

```text
https://prank-selfie-api.your-subdomain.workers.dev/admin
```

浏览器会弹窗要求登录：用户名 `admin`，密码是第 3 步设置的。

## 5. 让前端连上后台

前端把地址写死在 `src/lib/upload.ts` 的 `ENDPOINT` 常量里，默认是：

```text
https://prank-selfie-api.qwerasdfjjbl.workers.dev
```

如果以后换了 Worker 地址，改这个常量，再重新 `pnpm build` 即可。

---

## 本地开发

```bash
# 终端 A：Worker
cd worker
npm run dev

# 终端 B：前端
cd ..
pnpm dev
```

`wrangler dev` 默认在 `http://127.0.0.1:8787`。

## 测试

```bash
cd worker
npm test
```

测试使用内存版 KV，覆盖：CORS、未勾选拒绝上传、非图片拒绝、密码后台、
上传后列表 / 查看 / 删除。

## 数据与边界

- 只保存客户端 `consent=true` 的请求；页面按钮也只有在勾选后才可点。
- 图片存在私有 KV，后台接口需要 Basic Auth，不暴露公开 CDN 地址。
- KV 的 `expirationTtl` 为 7 天，到期自动删除；后台也能手动删。
- 上传大小上限 6 MB，只接受 JPEG / PNG / WebP，并校验文件头。
- 不做人脸识别，也不调用任何第三方识别服务。
- 请只用于朋友之间、且对方勾选同意的整蛊；不要公开发布这些照片。
