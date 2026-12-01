# r81 画质、折射与夜航

「菜单 → 设置」的画质预设适用于桌面和手机。选择新预设或点击「重新应用所选预设」，会用预设重新计算分辨率、阴影、材质、后期和水面档位，并重置手动超分和光照设置。昼夜、船灯和模拟设置独立保存。时域算法在浏览器适配器检测完成后显示。FSR 2 需要 `float32-filterable` 和至少 5 个每阶段存储纹理绑定，FSR 3.1.4 需要相同功能和至少 6 个绑定。

水下折射可单独启用。WebGL 与 WebGPU 根据水面法线折转视线，从场景颜色和深度获取可见的水下表面，随透射距离提高吸收。画面边缘逐渐回到水色。极致画质提高两条路径的水面采样和捕获分辨率，并在 WebGPU 海试中启用细分海面及直射光阴影。

WebGL 的全局光照提供标准、精细和极致，采样数分别为 12、28 和 64，强度可选 50%、100%、150%、200%。它从可见表面估算一次有色漫反射，依据距离、朝向和深度分离阻断无效采样。极致增加采样距离和缓冲分辨率，设备支持时使用半精度浮点缓冲。同一画面中的全局光照、SSAO 和船灯可独立配置。

白天、夜间行船与全场景夜景可通过设置切换。夜间行船只在自由海试中启用夜景。「看图寻港」也有独立的夜航按钮。夜空由本地程序绘制，包含星点、月相和由月向驱动的海面高光。自由船坞可从「设备」放置船灯，部件参数给出单灯开关。设置和海试按钮可集中关闭船灯。最多六盏开启的船灯参与附近材质的点光照明，海面取第一盏有效灯生成近处暖色高光。

## 复跑

```sh
npm test
HAISI_QA_SOFTWARE=1 HAISI_QA_R81=1 HAISI_QA_WEBGL=1 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_R81=1 HAISI_QA_ULTRA=1 HAISI_QA_TEMPORAL_HIGH=1 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_HIGH=1 HAISI_QA_TEMPORAL_ENGINE=fsr3 node output/qa-temporal-r77.mjs
```

145 项自动测试通过。Chromium 软件图形覆盖无 WebGPU 的 WebGL 设置页、FSR 3.1.4、手机模拟视口、夜航切换及船灯开关。半精度极致全局光照缓冲读到了彩色间接光，WebGPU 水下测试物体在透射缓冲中留下了有效像素。极致 WebGPU 海试单独验证了 48 步水面追踪、152 段海面网格和直射光阴影。手机真机画质和帧率须以对应 GPU、驱动和浏览器版本为准。部署步骤见 [Cloudflare Pages 部署](DEPLOY-PAGES.md)。
