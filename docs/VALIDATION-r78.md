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
