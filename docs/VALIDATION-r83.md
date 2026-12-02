# r83 画面选项与验证

- **色调映射**提供 AgX、PBR Neutral 和 ACES。高清材质使用线性 HDR 海天环境光、粗糙度和法线贴图。木纹视差由 WebGL 提供，WebGPU 保留高清材质和法线贴图。
- **海水透光**提供近海、清澈、深海。开启水下折射可观察浸水部分的色差。光在水中的传播路径越长，红光衰减越明显。掠射时倒影所占比例上升。
- **局部海雾**在两个海区按高度和距离计算。WebGL 的日月光束使用深度遮挡与屏幕空间径向采样，WebGPU 在天空与雾中计算方向性散射。自由海试可在视角工具中选择「日照」观察太阳或月亮。夜间自由海试和澎湖会合区各有三座扫光灯塔，灯塔近处可受聚光灯照亮。
- **FSR 2 / FSR 3.1.4** 通过 WASM 初始化、GPU 验证、原生分辨率计算和像素回读后启用。原生时域抗锯齿提供 100% 采样；其他档位提供约 77%、67%、59%、50% 的单边输入分辨率。FSR 3.1.4 使用超分部分。运行时若原生抗锯齿失败，回退至 WebGL 原生分辨率；其余档位可尝试 pmndrs。
- 画质设置在当前场景更新。更换时域算法或分辨率时继续显示 WebGL，直到 WebGPU 提交有效画面。水深、物理步频、补算上限和默认试航速度在下次启航生效。

命令在项目根目录执行。以下 Chromium 测试使用 SwiftShader 可复跑；设备上的可用性以浏览器出帧检查为准。

```sh
npm test
HAISI_QA_R83=1 HAISI_QA_WEBGL=1 HAISI_QA_SOFTWARE=1 node output/qa-temporal-r77.mjs
HAISI_QA_R83=1 HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_ENGINE=fsr2 node output/qa-temporal-r77.mjs
HAISI_QA_R83=1 HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_ENGINE=fsr3 node output/qa-temporal-r77.mjs
```
