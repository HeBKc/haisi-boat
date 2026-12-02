# Cloudflare Pages 拖拽部署

## GitHub 自动部署到 Workers

将 GitHub 仓库连接到名为 `haisi-boat` 的 Workers 项目，生产分支选 `main`，根目录使用仓库根目录，部署命令使用默认的 `npx wrangler deploy`。仓库中的 `wrangler.jsonc` 会自动运行静态构建和上传。控制台的额外 Build command 可以留空。若曾在控制台设置带 `--assets` 的 Deploy command，请恢复默认命令，以使用仓库的资源目录配置。 [Workers Builds 配置](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

Workers 和 Pages 共用同一个静态构建脚本。Workers 每次部署会重新生成 `.haisi-workers-assets/`，仓库根目录的 ZIP 不在上传范围内。可在仓库根目录运行 `npx wrangler deploy --dry-run` 核验构建和资源目录。

## Pages 手动上传

把完整的 `deploy/` 文件夹拖进 Cloudflare 的 **Workers & Pages → Create application → Drag and drop your files**。已有的 Direct Upload 项目可在 **Create a new deployment** 中上传。同样可以上传 `deploy.zip`，其解压根目录直接包含 `index.html`。 [Cloudflare Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

部署文件夹的根目录包括学习中心、自由船坞、刺桐港、货物馆、看图寻港和旧版科普入口。`game/`、`vendor/`、`examples/`、`src/` 和 `research/` 保留站点运行所需的资源。WebAssembly 和第三方许可随站点上传。研究目录只包含公开页面及其运行数据。

部署后 `/` 打开学习中心，`/?play=1` 直接打开自由船坞。教学、工作台和旧查询参数入口继续有效。手机 WebGPU 可以使用 Pages 分配的 HTTPS 地址。浏览器存档按站点地址隔离，可从原站导出蓝图 JSON，再在新站导入。

CMD 和静态部署共用船坞入口。部署生成的 `_headers` 要求浏览器重新验证入口和程序资源的缓存，并指定 WebAssembly MIME 类型。如果 Cloudflare 自定义缓存规则覆盖网站响应头，应让船坞页面和程序资源遵循源站的 `Cache-Control`。船坞会分别提示程序资源加载失败与 WebGL 2 上下文创建失败。

## 从源码生成

在项目根目录用 Node.js 22 或更新版本运行 `npm run build:pages`。默认输出到 `deploy/`。更新时可先移动上一份 `deploy/`，也可用 `npm run build:pages -- /path/to/new-folder` 指定新目录。成品无须安装依赖或运行服务器程序。可用 `wrangler pages dev deploy` 在本地预览。

拖拽上传上限为 1,000 个文件，单文件上限为 25 MiB。生成脚本会检查两项限制。已使用 Git 集成创建的 Pages 项目可使用该项目原有的 Git 发布流程，或另建 Direct Upload 项目使用拖拽。 [Cloudflare Direct Upload 限制](https://developers.cloudflare.com/pages/get-started/direct-upload/#limits)
