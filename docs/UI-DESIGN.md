# 海丝造船坊界面设计

## 设计计划

1. 用风格效果图确定船体主视区、工具层级和色彩。以墨青作面板底色、暖纸色作正文、铜金色标记主操作。
2. 先重做菜单入口与蓝图库，再整理船坞、海试和设置。桌面把视角与建造工具分开，手机保留抽屉与触屏入口。
3. 用桌面、竖屏和横屏验证流程，同时检查离线包的样式和图像资源。

[整体风格效果图](shipyard-style-concept.png)

## 图像提示词

使用内置 ImageGen 生成。港景和课程插画是氛围示意。考古船型的实际尺寸和构造出处见蓝图库。

**整体风格效果图**

> Use case: ui-mockup. Design a high fidelity widescreen desktop game interface mock-up for 海丝造船坊, original Chinese Maritime Silk Road historical wooden ship building simulator. One full application screenshot, editorial museum exhibition meets polished premium shipyard sim, restrained and highly usable. Full viewport hero: cinematic Song-era coastal wooden ship in drydock at amber dawn, miniature workers far away for scale, moody teal water and warm copper timber, camera 3/4 from above. Dark ink teal navy panels and warm cream CJK typography with copper accents. Top bar compact small title 海丝造船坊 and clear tabs 船坞 / 试航 with utilities on far right. Central ship canvas visibly dominant, compact collapsible left palette and right inspector with only a few controls, and small bottom centered editing toolbar. Design intentional hierarchy, elegant generous spacing, square-ish subtly rounded shapes, fine brass keylines, no gratuitous ornament, no redundant text, readable Chinese, exceptionally refined product design. Landscape 16:9 or wider.

**主菜单港景**

> Use case: historical-scene. Production background key art for a Chinese Maritime Silk Road shipbuilding simulator main menu, no interface or text. Widescreen landscape cinematic painting with realistic textures, evocative Song-era Quanzhou coastal shipyard at dawn. Right center: beautiful large wooden Chinese merchant hull on a timber slipway largely under construction, detailed ribs and amber wood, small distant laborers, small masts and mist behind. Leftmost 45 percent dark deep teal shaded dock and misty water, soft detail with clean negative space for cream interface text. Muted teal, charcoal, amber sunrise, parchment haze, sculptural wood, carefully art-directed composition. Fine texture with subtle grain, no modern objects, no watermark, no letters, original museum game artwork.

**课程入口插画合图**

> Use case: historical-scene. Single production sprite atlas to be cut into four equal rectangular illustrations at the exact midpoint both axes. A clean 2x2 grid with sharp divisions exactly at 50% width and height, narrow or no gutters, no margins, no borders, no text, no UI. Each quadrant separate full-bleed illustration in the same cinematic realistic painted Song-era Chinese maritime shipyard style, deep teal shadows and amber wood with parchment warm light. Top left: interior broad wooden merchant hull with transverse bulkheads being fitted along ribs. Top right: closeup of a shipwright's hands with tamping tool caulking a narrow seam between warm wooden planks. Bottom left: empty timber hold with a clear flooded compartment and dry adjacent compartment, viewed obliquely with warm light. Bottom right: closeup of carefully carved wooden rectangular mortise and tenon joint on a shipyard bench. Central subject of each quadrant comfortably within own quadrant, landscape 3:2 atlas, no watermarks or lettering.

合图按四象限切分后压缩为 WebP。主菜单港景与四张课程卡片的素材位于 `game/art/`。
