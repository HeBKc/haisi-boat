# r80 海试画质验证

自由海试的 WebGL 与 WebGPU 共用海天调色、曝光和补光。正午使用 68° 太阳高度，金光使用 11°。低角度日照压低水面直射高光，并加强船板和帆的阴影补光。设为金光后切换到「日照」视角可查看逆光效果。

「菜单 → 设置」中，先选择超分档位并开启「时域超分（WebGPU 试航）」，再启用「WebGPU 高画质海试」。开关默认关闭。屏幕空间倒影由低分辨率颜色、深度和水面波形计算，反射目标单边约为主渲染输入的一半，桌面上限为 480 × 300，手机为 320 × 240。射线未命中或接近画面边缘时，倒影淡回天空。海雾根据观察距离和海拔计算。剖面、教学对照和不支持 WebGPU 的设备沿用 WebGL。

## 复跑

以下脚本输出正午、金光与逆光截图，检查 WebGL 和 WebGPU 的曝光及补光。高画质测试会回读船体倒影和空场景反射缓冲，切换高画质与超分档位，并检查舱内裁切、积水、飞沫、剖面回退和回港。脚本覆盖桌面及 430 × 740 模拟手机视口。

```sh
npm test
HAISI_QA_SOFTWARE=1 HAISI_QA_WEBGL=1 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_HIGH=1 HAISI_QA_TEMPORAL_ENGINE=fsr2 node output/qa-temporal-r77.mjs
HAISI_QA_SOFTWARE=1 HAISI_QA_EXTENDED_LIMITS=1 HAISI_QA_TEMPORAL_HIGH=1 HAISI_QA_TEMPORAL_ENGINE=fsr3 node output/qa-temporal-r77.mjs
```

本地 Wrangler 预览已验证学习中心、自由船坞入口、研究页、渲染脚本、WebAssembly MIME 类型及 404。生成和上传步骤见 [Cloudflare Pages 部署](DEPLOY-PAGES.md)。手机真机帧率、功耗和温度尚未测量。
