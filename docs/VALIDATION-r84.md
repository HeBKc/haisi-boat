# r84 海试渲染故障复查

启航先检查 WebGL 能否提交画面。测试帧成功时即可进入海试，帧耗时不参与启航判定。启用 WebGPU 时，WebGL 继续显示画面，直到 WebGPU 提交有效的首帧。浏览器仅提供 WebGPU 核心模式时也可使用时域渲染。WebGPU 初始化或出帧失败时保留 WebGL 画面，并在设置中显示当前状态。

可在仓库根目录用 Chromium 和 SwiftShader 复跑以下回归。四个用例分别覆盖低帧率 WebGL、WebGPU 核心模式、WebGPU 设备初始化失败，以及 WebGL 绘制失败后的 WebGPU 启航。

```sh
HAISI_QA_SOFTWARE=1 HAISI_QA_WEBGL=1 HAISI_QA_RENDERER_RECOVERY=slow-webgl node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_RENDERER_RECOVERY=gpu-core node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_RENDERER_RECOVERY=gpu-failure node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_RENDERER_RECOVERY=gpu-emergency node output/qa-temporal-r77.mjs
```
