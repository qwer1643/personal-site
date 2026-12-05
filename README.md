# 安全检查整蛊站

一个朋友之间的整蛊页面：

1. 仿安全检查页，勾选「请验证您是真人」；
2. 进入「真人验证」，要求把脸放进圆圈，并眨两次眼；
3. 检测通过的那一刻立刻拍照，圆圈变成彩色闪烁的“正在验证是否是真人”；
4. 勾选「允许上传到后台」后，照片才会发到 Supabase 私有 bucket；
5. 上传结束跳转到翻脸页：「吧哈哈哈哈哈哈，你个老牧师你被骗了」，并展示刚拍的照片。

前端是 React + Vite，部署在 GitHub Pages。  
照片存到 **Supabase Storage**，你在 Supabase 控制台看。

---

## 目录

```text
personal-site/
├─ src/
│  ├─ App.tsx                # 验证 → 拍照 → 上传 → 翻脸
│  ├─ lib/upload.ts          # 调 Supabase Storage 上传
│  └─ styles.css
├─ public/
│  ├─ mediapipe/             # 人脸模型 + WASM
│  └─ sw.js                  # 缓存模型/WASM
├─ worker/                   # Cloudflare Worker（只负责每天 ping Supabase 保活）
└─ .github/workflows/deploy.yml
```

## 本机跑起来

```bash
pnpm install
pnpm dev
```

默认打开 `http://127.0.0.1:5173`。

前端把照片上传到：

```text
https://ojtsezyicdsvetfslcuo.supabase.co
```

bucket 是 `selfies`，配置在 `src/lib/upload.ts`。

## Supabase 后台

打开：

https://supabase.com/dashboard/project/ojtsezyicdsvetfslcuo

- 左侧 **Storage → selfies** 看朋友上传的照片
- 可以预览、下载、删除
- 照片是私有的，不会生成公开 CDN 地址
- 前端只带 publishable key；service_role key 不要放前端

当前策略只允许匿名 **insert**，不允许匿名读取或删除。
照片目前靠管理员手动清理，没有自动过期。

## Supabase 保活

免费项目 7 天不活动会被暂停。`worker` 里的 Cloudflare Worker 配了一个
每天一次的 Cron Trigger，会访问 Supabase 的 auth / REST / storage 接口，
让项目保持活跃。

- Cron：`17 3 * * *`（UTC，每天一次）
- 保活代码在 `worker/src/index.js` 的 `scheduled()` 和 `pingSupabase()`
- 部署 Worker 时 `worker/scripts/deploy.mjs` 会自动设置这个 Cron

## 部署到 GitHub Pages

1. 推送到 GitHub；
2. 仓库 **Settings → Pages → Source** 选 **GitHub Actions**；
3. 推送后 `.github/workflows/deploy.yml` 会自动构建并发布。

站点地址：`https://qwer1643.github.io/personal-site/`

## 真人检测怎么做的

- 浏览器端使用 MediaPipe Face Landmarker，在设备上检测人脸位置和眨眼，不上传视频流；
- 模型和 WASM 文件放在 `public/mediapipe/`；进入拍照页就开始预加载；
- WASM 提供 gzip 版本（14MB → 4MB），由 `public/sw.js` 解压并写入 CacheStorage；
- 模型和 WASM 会被 Service Worker 长期缓存，第二次打开基本是秒开；
- GPU 初始化超过 5 秒会自动改用 CPU，模型精度不变；
- 人脸进入圆圈、连续眨两次眼后，立即拍照，彩色圈只是验证动画；
- 如果模型加载失败，会退回到“拍照并继续”的手动按钮；
- 只有用户勾选同意后，照片才会真正上传。

## 照片与隐私

- 页面上的上传只有勾选同意后才发生；
- 没勾选时会弹「照片已拍好，是否允许上传」确认框；
- 照片存 Supabase 私有 bucket，匿名用户不能读取；
- 只上传 JPEG，单张限制在 6MB 内；
- 没有接入人脸识别或第三方识别服务；
- 请只用于朋友之间、且对方勾选同意的整蛊，不要把照片公开传播。
