# 安全检查整蛊站

一个朋友之间的整蛊页面：

1. 仿安全检查页，勾选「请验证您是真人」；
2. 进入「真人验证」，要求把脸放进圆圈，并眨两次眼；
3. 人脸居中 + 眨眼通过后，圆圈变成彩色闪烁的“正在验证是否是真人”状态，随后自动拍照；
4. 勾选「允许上传到本站后台」后，照片才会发到你的私有后台；
5. 上传结束跳转到翻脸页：「哈哈哈哈哈哈，你个老牧师你被骗了」，并展示刚拍的照片。

前端是 React + Vite，部署在 GitHub Pages。  
照片接收端是 Cloudflare Worker + 私有 KV，后台带密码。

> GitHub Pages 是静态托管，**不能直接收文件**。只做前端的话，照片只会留在对方手机上。
> 所以「你能在后台看到照片」需要把 `worker/` 也部署一次，见下文。

---

## 目录

```text
personal-site/
├─ src/
│  ├─ App.tsx                # 验证 → 拍照 → 上传 → 翻脸
│  ├─ lib/upload.ts          # 调后台上传照片
│  └─ styles.css
├─ worker/                   # Cloudflare Worker 接收端 + 密码后台
│  ├─ src/index.js
│  ├─ test/worker.test.mjs
│  └─ wrangler.toml
└─ .github/workflows/deploy.yml
```

## 本机跑起来

```bash
pnpm install
pnpm dev
```

默认打开 `http://127.0.0.1:5173`。

前端已经把照片后台上传到这个地址：

```text
https://prank-selfie-api.qwerasdfjjbl.workers.dev
```

地址写在 `src/lib/upload.ts` 的 `ENDPOINT` 常量里。

## 接上照片后台

完整步骤在 **[worker/README.md](worker/README.md)**，大概顺序：

```bash
cd worker
npm install
npx wrangler login
npx wrangler kv namespace create SELFIES
# 把输出的 id 填进 wrangler.toml
npx wrangler secret put ADMIN_PASSWORD
npm run deploy
```

后台地址是：

```text
https://prank-selfie-api.qwerasdfjjbl.workers.dev/admin
```

- 用户名：`admin`
- 密码：部署时设置的 `ADMIN_PASSWORD`
- 照片写入 KV 时设置 7 天过期，后台也可以手动删除

## 部署到 GitHub Pages

1. 推送到 GitHub；
2. 仓库 **Settings → Pages → Source** 选 **GitHub Actions**；
3. 推送后 `.github/workflows/deploy.yml` 会自动构建并发布。

站点地址是 `https://<用户名>.github.io/<仓库名>/`。
如果换了自定义域名，记得把新域名加进 `worker/wrangler.toml` 的
`ALLOWED_ORIGINS`，然后重新 `npm run deploy`。

## 真人检测怎么做的

- 浏览器端使用 MediaPipe Face Landmarker，在设备上检测人脸位置和眨眼，不上传视频流；
- 模型和 WASM 文件放在 `public/mediapipe/`；进入拍照页就开始预加载，和看说明的时间重叠；
- WASM 提供 gzip 版本（14MB → 4MB），由 `public/sw.js` 解压并写入 CacheStorage；
- 模型和 WASM 会被 Service Worker 长期缓存，第二次打开基本是秒开；
- 人脸进入圆圈、连续眨两次眼后，显示 1.8 秒的彩色验证环，然后自动拍照；
- 如果模型加载失败，会退回到“拍照并继续”的手动按钮，避免整蛊流程卡死；
- 只有用户勾选同意后，照片才会真正上传到 Worker 后台。

## 照片与隐私

- 页面上的「上传并验证」只有在拍照并勾选同意后才可点；
- 上传请求还会带 `consent=true`，后台缺这个字段直接拒绝；
- 照片存私有 KV，不生成公开链接；后台接口和图片都要密码；
- 只接受 JPEG / PNG / WebP，校验文件头，单张上限 6 MB；
- 7 天自动删除，后台可随时手动删；
- 没有接入人脸识别或第三方识别服务。

请只用于朋友之间、且对方勾选同意的整蛊，不要把照片公开传播。
