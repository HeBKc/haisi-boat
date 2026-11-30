# r79 渲染验证

自由海试可在时域设置中独立选择 FSR 2、FSR 3.1.4 和 pmndrs 兼容路径。两套 FidelityFX 算法使用 `sp-fidelity` 的 Rust/WGSL 实现，与 Three.js 共用一个浏览器 WebGPU 设备。三维渲染产生颜色、深度与运动矢量。飞沫响应遮罩随场景输入提交。两项移植均提供超分，未开启插帧。 [sp-fidelity](https://github.com/stevepryde/sp-fidelity/tree/a75c7d1c052fa957d1b4155fbb0507364c72f337)

移植路径需要 `float32-filterable`。FSR 2 需要每阶段 5 个存储纹理绑定，FSR 3.1.4 需要 6 个。启动失败会尝试 pmndrs，兼容算法也无法启动时使用 WebGL，设备支持时可使用 FSR 1。剖面和教学对照沿用 WebGL。

## 验证结果和复跑

离屏浏览器已验证两套算法的桌面和 430 × 740 模拟手机视口。两套算法都通过 FFT 试航、超分档位切换、舱内裁切、积水、飞沫和剖面回退及回港。软件适配器通过测试开关报告扩展资源上限，日常游戏无需设置浏览器标志。

```sh
npm test
HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_ENGINE=fsr2 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_ENGINE=fsr3 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_TEMPORAL_ENGINE=fsr2 HAISI_QA_EXPECT_TEMPORAL_ENGINE=pmndrs node output/qa-temporal-r77.mjs
```

真机的帧率、功耗和温度尚未测量。USB 调试和性能对照步骤见 [r78 验证](VALIDATION-r78.md#移动端性能对照)。可用 `HAISI_QA_TEMPORAL_ENGINE=fsr2` 或 `fsr3` 指定对照中的时域算法。构建移植模块见 [WebAssembly 桥接层](../tools/fidelity-bridge/README.md)。

Cloudflare Pages 静态输出已在 Wrangler 4.169.1 本地预览通过页面、资源和 404 检查。浏览器验证了旧查询入口和 FSR 3.1.4 试航，WebAssembly 响应为 `application/wasm`。部署步骤见 [拖拽部署说明](DEPLOY-PAGES.md)。
