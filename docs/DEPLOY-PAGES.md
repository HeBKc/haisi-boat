# Cloudflare Pages 拖拽部署

把完整的 `deploy/` 文件夹拖进 Cloudflare 的 **Workers & Pages → Create application → Drag and drop your files**。已有的 Direct Upload 项目可在 **Create a new deployment** 中上传。同样可以上传 `deploy.zip`，其解压根目录直接包含 `index.html`。 [Cloudflare Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

部署文件夹的根目录包括学习中心、自由船坞、刺桐港、货物馆、看图寻港和旧版科普入口。`game/`、`vendor/`、`examples/`、`src/` 和 `research/` 保留站点运行所需的资源。WebAssembly 和第三方许可随站点上传。研究目录只包含公开页面及其运行数据。

部署后 `/` 打开学习中心，`/?play=1` 直接打开自由船坞。教学、工作台和旧查询参数入口继续有效。手机 WebGPU 可以使用 Pages 分配的 HTTPS 地址。浏览器存档按站点地址隔离，可从原站导出蓝图 JSON，再在新站导入。

## 从源码生成

在项目根目录用 Node.js 22 或更新版本运行 `npm run build:pages`。默认输出到 `deploy/`。更新时可先移动上一份 `deploy/`，也可用 `npm run build:pages -- /path/to/new-folder` 指定新目录。成品无须安装依赖或运行服务器程序。可用 `wrangler pages dev deploy` 在本地预览。

拖拽上传上限为 1,000 个文件，单文件上限为 25 MiB。生成脚本会检查两项限制。已使用 Git 集成创建的 Pages 项目可使用该项目原有的 Git 发布流程，或另建 Direct Upload 项目使用拖拽。 [Cloudflare Direct Upload 限制](https://developers.cloudflare.com/pages/get-started/direct-upload/#limits)
