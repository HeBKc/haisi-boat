# r78 画面验证

自由海试的 WebGPU 路径沿用仓库内置的 `@pmndrs/upscaler` 与 Three.js r186。启用「时域超分（WebGPU 试航）」并选择超分档位即可使用。手机浏览器需要支持 WebGPU 和安全上下文。手机视口的时域输出预算为 100 万像素，实际输入分辨率再按所选档位缩小。设备未通过初始化或首帧校验、切到剖面、退出试航或进入教学对照时，使用 WebGL 链路。

体素裁切和积水图集来自同一套数据。原先着色器生成的世界坐标首次赋值出现在浮箱循环内，没有浮箱时木作船壳会用错误的坐标查询图集。现在裁切前就确定世界坐标，并采用显式插值顺序。舱内水面取模拟积水的液位和坡度。海面运动使用上一帧高度。远处根据网格间距衰减 FFT 波段，并限制反光亮度，减少稀疏网格上的横纹。飞沫复用粒子位置并向时域重建提供响应遮罩。

WebGL 的「屏幕空间漫反射间接光」默认关闭。它通过 GLSL 估算附近可见表面的一次有色漫反射。SSAO 与漫反射间接光共享低分辨率滤波，并可分别启用。

## 复跑

```sh
npm test
HAISI_QA_SOFTWARE=1 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_WEBGL=1 node output/qa-temporal-r77.mjs
```

软件模式可设置 `CHROME_PATH` 指定 Chromium，并将时域结果写入离屏目标。软件模式的桌面和 430 × 740 手机视口覆盖了 FFT 试航、超分切档、剖面回退和回港。读取 GPU 像素验证了干舱裁切、木壳水线、浪峰越过保护层、解析船壳以及飞沫遮罩。WebGL 测试验证了 FSR 1 四档、HDR 天空、体积云雾、光束、三级 Bloom、港口倒影和移动航海。另模拟 WebGPU 找不到适配器，确认继续使用 FSR 1。读取 GLSL 漫反射目标验证了有色贡献。`HAISI_QA_OUTPUT` 可指定输出目录。

手机真机的帧时间、温度和功耗未测。当前浏览器时域路径使用 pmndrs 的 WebGPU 实现。AMD SDK 的独立 FSR 2 与 FSR 3 集成仍待完成。Android Vulkan 开源移植依赖本机渲染接口，适用于后续原生方案。 [pmndrs 的 FSR 3.1.5 对照](https://github.com/pmndrs/upscaler/blob/v0.6.0/docs/research/PARITY.md) · [Android Vulkan 移植](https://github.com/Snowapril/fsr3-android)

## 移动端性能对照

基准脚本为同一个 FFT 自由海试分别运行原始分辨率、FSR 1 平衡档和 WebGPU 时域平衡档。每组预热 3 秒并采样 10 秒，记录实际后端、分辨率、浏览器动画帧间隔的中位数与 P95，以及 WebGL 提交或 WebGPU 完成的帧数。帧数来自两条链路各自的可观察事件，记录反映整条渲染链路的运行情况。软件模拟的结果只用于核对采样和回退。

```sh
HAISI_QA_SOFTWARE=1 HAISI_QA_BENCHMARK=1 node output/qa-temporal-r77.mjs
```

Android Chrome 可通过 USB 调试运行同一测试。先打开手机上的 Chrome，保持屏幕前台与方向固定。脚本通过指定的本机端口启动独立的测试站点，在手机上打开专用标签页。测试结束时关闭它。需要 Node.js 22 或更新版本运行验证脚本。

```sh
adb forward tcp:9222 localabstract:chrome_devtools_remote
adb reverse tcp:4179 tcp:4179
HAISI_QA_BENCHMARK=1 HAISI_QA_CDP_PORT=9222 HAISI_QA_HTTP_PORT=4179 node output/qa-temporal-r77.mjs
```

结果写到 `output/r78/trial-benchmark.json`，也可用 `HAISI_QA_OUTPUT` 指定目录。查看 `requested` 与 `active` 区分指定档位和实际启用的后端。真机记录需同时注明机型、系统版本和测试时的温控条件。这一脚本采集帧间隔和渲染帧数，功耗和温度需由设备侧工具记录。

AMD FSR 2 官方 CMake 提供 DX12 与 Vulkan 后端。所查的 FSR 3.1 Android 移植使用 NDK 和原生 Vulkan。浏览器播放页的 WebGPU 接口接受 WGSL 着色器，运行官方版本需要原生渲染器或将对应版本的着色器和调度流程移植到 WebGPU。 [AMD FSR 2 构建入口](https://github.com/GPUOpen-Effects/FidelityFX-FSR2/blob/master/CMakeLists.txt) · [FSR 3.1 Android 移植说明](https://github.com/Snowapril/fsr3-android/blob/3a369b3d2d3734de0f6e7aa84084879fe7f70535/IMPLEMENTATION.md)
