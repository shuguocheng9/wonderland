# Wonderland V7 · 3D 立体绘本返工交付说明

交付日期：2026-12-16
工作副本：`/workspace/wonderland/v7-reader`
改动前快照：`/workspace/wonderland/rollback-v6-reader`（整份 v6-reader，可整目录回退）
源码交付：`handoff/v7/`（不含 node_modules / dist / 验收截图大文件）

---

## 1. 运行与预览

```bash
cd wonderland/v7-reader
npm ci
npm run build
npm run preview -- --port 4173 --host 127.0.0.1
```

预览地址（本机实测 HTTP 200）：`http://127.0.0.1:4173/`
可选画质参数：`?quality=low|medium|high`。
验收辅助参数（不影响正常界面）：`?freezeBook=1.5` 把选书转场定格在第 1.5 秒，便于截取封面近景。

---

## 2. 本次返工范围（已实现）

### P0 分类书架：单一分类真相
- `src/content/catalog.ts` 重建为 **12 本书目**，`categoryId` 是唯一来源；书架展示、可点书目、封面、正文、相机落点全部从同一份数据读取。
- `src/flow/bookData.ts` 按 `bookId` 动态生成 3D 书本数据，不再永远打开《静夜思》。
- 新增 `src/scene/CategoryShelf.tsx`：任意时刻只渲染当前分类的 **单座居中木书架**，中央壁龛摆 2–4 本真实 3D 书（厚度 0.13、圆书脊、硬封面、奶油纸口、接触阴影、悬停前移 + 金色反光），两侧藏书只做装饰、无热区。旧的彩色方块装饰书柜在分类视图不再出现。
- 分类映射经浏览器实测：古诗 4 本 / 数学 3 本 / 语言 3 本 / 安全 2 本，互不串书。

### P0 选书 → 阅读转场（2.5s，同一本书）
`src/scene/BookRig.tsx` 五段时间轴：
- 0–0.5s 从架上抽出（起点就是书架上的确切槽位 `getShelfSlot`，无瞬移）
- 0.5–1.2s 封面转向镜头并推近
- 1.2–1.8s 封面近景 **真实 3D 遮挡**画面，同一时刻切换阅读桌环境（不是 DOM 遮罩/叠化）
- 1.8–2.5s 平放桌面，落桌轻微回弹
- 旧版绿色悬浮托板及其可见模型已移除

### P1 阅读态
- 阅读时隐藏 `LibraryRoom` 与分类书架，改为程序化阅读桌 + 墨绿书房背景（`src/scene/ReadingRoom.tsx`）+ `ReadingDesk` 接触阴影；光位为左上冷月光、右侧暖灯，与桌面阴影同向。
- 阅读机位由 `flow/framing.ts` 反解：桌面端书本占宽 **87%**（80%–88% 区间），俯视 45°；竖屏 58°、98% 宽。
- 书本：墨绿皮革 + 金框 + CanvasTexture 动态书名（随语言切换）、厚纸多层切边、书签；打开后是 `BookGutter` 内凹装订沟，未恢复绿色圆柱书脊。

### P1 翻页与穿模：统一状态机
`src/flow/flow-store.ts`：`READING → POPUP_FOLDING → PAGE_TURNING → PAGE_SETTLING → POPUP_UNFOLDING → INTERACTIVE`。
- **先收后翻**：`POPUP_FOLDING` 由纸艺真实折回时长（`getPopupFoldMs`）驱动，完成回调后才进入 `PAGE_TURNING`；翻纸 900ms 由真实动画完成回调推进；`PAGE_SETTLING` 后才提交 `committedPage`（页码 / 诗句 / 知识卡 / 目录全部用它）。
- 翻页中重复触发会被拒绝，支持反向、边界保护；合书先合封面再沿同一路径回原分类书架。
- 浏览器实测连续 11 次正反翻页全部成功（`evidence-v7/run7`，状态日志完整）。

### P1 阅读 UI
- 移除大面积黑色控制面板、`p01` 编号、开发提示与调试文字。
- 左右书页边角翻页热区；返回 / 语言 / 朗读 / 合书为墨绿 + 黄铜玻璃小图标，桌面默认隐藏、悬停显现，触屏常显。
- 目录页为真实章节列表，可点击跳转（`getTocEntries` + `jumpToPage`）。
- 诗句排在内页：中文 44px（纹理尺度）、拼音/译文/解释独立字号；手机竖屏额外提供大字阅读条（DOM 补充，不替代内页文字）。

### P2 立体场景与交互
- p01 `scene3d` 重新排布：左页卧室（木窗/竹帘挂轴/床榻/桌案/诗人/灯笼）、右页高月（环形山 + 柔光晕）/三层远山/松树/亭台/栏杆/云雾，纸艺高度系数 0.55，前中远景分层。
- 3D 直接点选已实测：月亮、诗人、木窗、灯笼、松树分别弹知识卡，点人物不会误翻页（`evidence-v7/final`、`evidence-v7/hotspots`）。
- 窗口点击可见窗扇真实打开（`evidence-v7/final/34-window-open.png`）。

### P3 七语与语音
- 七语：`zh-CN / en-US / ja-JP / ko-KR / it-IT / ru-RU / es-ES`，覆盖首页入口、分类名、书架、封面、目录、正文、知识讲解、互动提示、朗读文案。
- 切换语言保留书籍、页码、镜头与互动状态；古诗原文始终中文，只切换译文/注释。
- `speech.ts` 改为真实检测 `speechSynthesis.getVoices()` 中是否有对应语言音色；没有就明确显示“本机没有该语言的音色”，不再拿默认音色硬读。本机实测中文音色：Google 普通话（中国大陆）。

### P0 场景衔接与响应式
- 手机竖屏：16:9 场景不再留下纯黑上下边，改用同图柔焦铺满；底部新增四分区入口坞，建筑入口与四分区都保留。
- 平板横屏：柔焦补边 + 完整四分区招牌。
- 进馆 3s 转场沿用沿小径推进 + 拱门遮挡，无黑屏/白屏硬切；四分区悬停光收敛为招牌边缘提亮与少量光尘（沿用 v6 实现）。

---

## 3. 资产下载与核验（如实记录）

`public/assets/wonderland/ASSET-STATUS.json`：

| 文件 | HTTP | Content-Type | 字节 | PNG 魔数 | 结论 |
| --- | --- | --- | --- | --- | --- |
| 01-shelf.png | 403 | text/html | 4547 | 否 | Cloudflare 拦截页 |
| 02-desk.png | 403 | text/html | 4547 | 否 | Cloudflare 拦截页 |
| 03-cover.png | 403 | text/html | 4547 | 否 | Cloudflare 拦截页 |
| 04-poetry-reference.png | 403 | text/html | 4547 | 否 | Cloudflare 拦截页 |
| assets.json | 403 | text/html | 5662 | 否 | Cloudflare 拦截页 |

- 已记录 SHA-256、cf-ray、日期（见 JSON）。
- **没有**把拦截页当图片、没有伪造资源；`public/assets/wonderland/` 只放核验报告。
- 替代实现：程序化木书架 / 阅读桌 / 皮革烫金封面 / 纸艺分景。四张图如果后续恢复可下载，替换对应槽位即可。

## 4. 音频审计

`public/assets/wonderland/AUDIO-STATUS.json`：
- 253 处引用、**114 条唯一路径**、磁盘存在 0 条。
- 全部回退到 SpeechSynthesis；真实检测音色，无音色明确提示不可用；不伪造声音。

---

## 5. 浏览器验收证据（本机 Chromium + CDP，`?quality=low`）

- `evidence-v7/run1/03-language-shelf.png`：语言区书架只有 3 本语言书
- `evidence-v7/tablet/t2-interior.png` / `t3-shelf-math.png`：室内四分区 + 数学书架 3 本
- `evidence-v7/run4/17-closeup-frozen.png`：封面近景真实遮满画面
- `evidence-v7/run7`：11 次正反翻页、英/俄切换、合书回古诗书架
- `evidence-v7/proofs/29-flip-mid.png`：纸张真实弯曲中段
- `evidence-v7/final/33-p01-final.png`、`34-window-open.png`、`35-poet-look.png`、`36-moon.png`：点窗/诗人/月亮
- `evidence-v7/mobile2/m6-reading-p01.png`：手机竖屏阅读 + 大字阅读条
- 控制台：0 error；本页本地资源 16 个，0 个 404（`plan-hotspots` 的资源审计结果）

> 帧率：本机为 SwiftShader 软件渲染，实测约 1.8–4 fps，**不代表真机 GPU**，因此不宣称 60fps；真机帧率需在目标设备复测。

---

## 6. 仍缺资产与未完成项（不掩饰）

1. **四张官方美术图全部 403**，因此书架/桌面/封面/参考图均为程序化替代，质感与 04 参考图仍有差距。
2. **p01 纸艺模型细节有限**：诗人是分层纸板剪影（有五官/宽袖/发髻，但不是雕刻级模型）；屋檐、瓦片、窗棂、床榻、桌案是几何纸艺，缺少 Blender 级模型与透明分层贴图。需要美术提供：人物分件模型/贴图、屋顶瓦片法线、竹帘透明贴图、云雾分层 PNG。
3. 月亮与右侧页文字在个别机位仍有轻微重叠；诗人站位已后移，但尚未做到 100% 不压文字。
4. 只有《静夜思》有 3D 纸艺场景；《水果王国》《动物朋友》《我的身体我做主》可打开阅读（文字页），但无纸艺机关；其余 8 本为占位书目，明确标注“内容制作中”。安全类两本保持人工审核锁。
5. 七语音色依赖设备：本机仅实测中文音色；ja/ko/it/ru/es 需在装有对应系统音色的设备上复测，否则界面会明确显示不可用。
6. 手机竖屏跨页阅读物理尺寸有限，额外提供大字阅读条；若要求“单页放大阅读模式”，需产品确认后另做（会改变跨页交互）。
7. 性能只在软件渲染环境测量；`drawcall / 三角形` 可在 `window.__wonderlandDebug.perf` 读取，但未在真实 GPU 上验收。
