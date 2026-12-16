# Wonderland v6 · 阅读构图 / 跨页纸艺 / 点选朗读 交付说明

基底：`handoff/v5-book/`（森林魔法学院 + 2.5D 图书馆 + 进门转场 + 四大分区 + 七语 + 书脊与纸张几何 + 绘本数据绑定）。
本轮**不依赖任何美术参考图**（参考图仍缺席），只做四件：阅读构图校准、p03–p08 跨页纸艺重排、点选与朗读联动、构建与离线交付。

- 预览服务：`http://127.0.0.1:4173/`（Vite preview，`0.0.0.0:4173`，本轮实测可用）
- 生产构建：`dist/`；离线单文件：`/workspace/deliverables/wonderland-v6-offline.html`
- 工作副本：`/workspace/wonderland/v6-reader`
- 回退快照：`/workspace/wonderland/rollback-v5-book/`（v5 整份复制，41 MB，含 v5 证据）；
  handoff 内另附 `rollback-v5-book/`（v5 源码 + 配置 + public，不含证据，用于快速回退）
- 证据目录：`evidence-v6/`（全部为实际运行截图 / 运行时取数 JSON，没有效果图）

---

## 1. 阅读构图校准（不换背景图）

### 1.1 做法：从"写死机位"改成"按视口反解"

v5 的阅读机位是四个写死的坐标（`open / pageTurning / panorama / interactive`），
1440×900 下书本只占画面 ~55%，而且不同视口比例下占宽会漂。

v6 新增 `src/flow/framing.ts` 的 `solveReadingFraming(aspect, spec)`：

1. **固定姿态**：机位在书脊正前方（相机 x = 书脊 x），俯视角固定 **45°**（要求 40–50°）；
2. **内容盒**：`x = ±PAGE_W`、`y = 0 … 0.52`（含立起的纸艺最高点）、`z = ±PAGE_H/2`，共 8 个角点；
3. **求距离**：先按目标占宽比用水平视场估算 `d`，再把 8 个角点投到相机空间；
   任一角点越出安全框（`|NDC| > 0.94`）就按超出比例后撤，最多迭代 8 次；
4. **取景平移**：沿相机上轴平移取景，让包围盒中心落在屏幕高度 **47%**（略高于中线，避开底部 HUD），
   平移不改变俯视角，因此中线始终稳定、不出现"抬头/低头"式抖动。

参数（`src/flow/config.ts`）：

| 参数 | 值 | 说明 |
| --- | --- | --- |
| `elevationDeg` | 45 | 视线与桌面夹角 |
| `fov` | 42 | 阅读四态统一 |
| `widthRatio` | 0.84（横屏）/ 0.80（竖屏） | 求解目标；实测包围盒落在 80%–88% |
| `contentTop` | 0.52 | 立体纸艺立起后的内容盒上界 |
| `safeNdc` | 0.94 | 安全框，留 6% 边距防裁切 |
| `centerY` | 0.47 | 包围盒中心在屏幕高度的比例 |

1440×900 解出的机位：`position [-5.55, 5.224, -2.26] → target [-5.55, 3.082, -4.402]`，
水平/垂直位移相等，即精确 45°；书脊投影在画面正中（x = 720px）。

### 1.2 实测（本机 Linux 容器 + headless Chrome + SwiftShader 软件光栅，dpr 1）

"占宽"= `__wonderlandDebug.bookScreen` 里**可见网格**世界包围盒的 8 个角点投影后的像素宽度 ÷ 视口宽度（不是目测、不是设计图）。

| 视口 | 状态 | 占宽 | 完整入画 | 实测 fps | draw calls |
| --- | --- | --- | --- | --- | --- |
| 1440×900 | 跨页 p01 | **86.2%** | 是 | 1.1 | 236 |
| 1440×900 | 跨页 p03 | **85.3%** | 是 | 1.2 | 193 |
| 1440×900 | 跨页 p05 | **85.3%** | 是 | 1.1 | 182 |
| 1440×900 | 跨页 p07 | **85.6%** | 是 | 1.2 | 197 |
| 1440×900 | 跨页 p08（末跨页） | **85.8%** | 是 | 1.2 | 142 |
| 1280×720 | 跨页 p01 | **84.1%** | 是 | 1.6 | 237 |
| 390×844（竖屏） | 跨页 p01 | **84.9%** | 是 | 5.6 | 232 |
| 1440×900 | 仅翻开封面（未翻页） | 79.2% | 是 | 1.4 | 54 |
| 1280×720 | 仅翻开封面（未翻页） | 76.7% | 是 | — | — |

说明：翻开封面但还没翻页时，画面上只有"封底 + 右页"，纸艺尚未立起，包围盒天然比跨页窄；
按要求校准的是**打开书本后的跨页**，五个跨页全部落在 80%–88%，且 `inside = true`（无任何角点越界）。

截图（同机位、实际运行）：
`evidence-v6/05-spread-p01-1440x900.png`、`08-spread-p03-1440x900.png`、`09-spread-p05-1440x900.png`、
`10-spread-p07-1440x900.png`、`11-spread-p08-1440x900.png`、`14-spread-p01-1280x720.png`、`34-spread-p01-390x844.png`。
桌面接触阴影仍是软阴影贴图（`createContactShadowTexture`），光源方向沿用场景原有方向光 + 暖点光（`UnifiedScene` 里未改）。

---

## 2. 跨页纸艺重排（p03–p08）

### 2.1 统一规则（与 p01 一致）

`src/content/books/poetry/jingyesi.json` 中 p03 / p05 / p07 / p08 的 `scene3d` 已重排：

- **坐标**：跨页归一化，`x=0..1`（0.5 = 书脊），`y=0..1`（1 = 靠读者一侧），`z=0..1` 离页高度；
- **后 2/3 纸艺**：所有物件 `y ≤ 0.57`；
- **前 1/3 文字带**：`y ≥ 0.64` 只有页面印刷的诗句 / 拼音 / 英译 / 解释，不摆任何立体件；
- **书脊两侧各占一半**：每个跨页左页 5 件、右页 8 件（p08 是末跨页，右页为封底，8 件全在左页），
  没有把物件堆在书脊中线；
- **书口夹紧**：`PopUpScene.objectWorldPosition` 按"所属页面"把物件横向夹紧在半页内，
  物件比半页宽时居中于该半页，纸艺不会越过书口。

### 2.2 纸艺仍然是"真机关"，不是图

| 机制 | 实现 |
| --- | --- |
| 折叠轴 | 每件 `fold.pivot = (0.5, 1)`（底边中点），`closedAngle 0 → openAngle 90°`，绕页面横向铰链立起 |
| 底部连接 | `PaperObject` 在折轴处生成两片**底座折片**（纸带，贴页面），人物另有独立底座折片 |
| 分层时序 | 按 `position.z` 排序生成 `delayMs = 120 + i·95`，越靠后的纸先立、越靠前的纸后立 |
| 反序收回 | `retractLayer()` 按 `z` 分 4 层，收回延迟 0/220/480/760ms，正好是展开顺序的逆序 |
| 背板 | 撕边卡纸底板 + 横梁/立柱/踢脚（室内）或双层纸山脊 + 独立纸星（夜空），**全部是带厚度的几何**；v5 的整幅 Canvas 绘制贴图已删除 |
| 人物 | 仍是分层纸板剪影（两层袍身、宽袖、纸板脸、幞头、眉眼）；p08 新增 `HugFigure`（两片纸板相拥、纸圆片头、纸条手臂） |
| 月亮 | 有厚度的纸圆盘 + 纸环晕，不是球体 |
| 屋檐 | 新增 `RoofFigure`：单片翘檐卡纸 + 瓦垄纸条 + 正脊，不再复用整座亭台 |

**禁止项自查**：没有球体/圆柱/方块充当人物（人物是 Extrude 轮廓 + 纸片），
没有整图贴片（背板、山、云、霜、地面全部是几何；页面贴图只用于纸张本身的印刷文字）。

每个跨页的物件（`p03` 13 件 / `p05` 13 件 / `p07` 13 件 / `p08` 8 件）：
左页室内（夯土墙、木窗、床榻、灯笼、挂轴、霜地）+ 右页室外（夜空、纸月、远山、松树、亭台/屋檐、栏杆、诗人），
热点 6–7 个/跨页，均可在 3D 里直接点。

证据：`evidence-v6/05、08、09、10、11` + `51-spread-p08-final-1440x900.png`。

### 2.3 数据与绑定未动

只替换 `scene3d.objects / scene3d.hotspots / coordinateSpace / version`；
页面 `text / elements / audio / poemExcerpt / pageNumber`、阅读进度、书架逻辑、安全审核数据全部保持 v5 原样。

---

## 3. 点选与朗读联动

### 3.1 行为

| 点击 | 3D 反应 | 卡片 | 语音 |
| --- | --- | --- | --- |
| 月亮 | 自发光强度 0.62 → 1.9、纸环晕透明度提升，约 1.2s 回落 | 打开 | 当前跨页诗句 |
| 诗人 | 颈部折轴抬头（`head.rotation.x` 向负方向 0.5rad），1.2s 回正 | 打开 | 当前跨页诗句 |
| 木窗 | 两扇窗扇绕左右立梃向外打开 ~110°（再点一次关闭） | 打开 | 当前跨页诗句 |
| 其他纸艺 | 对应脉冲（灯笼/松树等） | 打开 | 当前跨页诗句 |

- 卡片可点右上角 `×` 关闭；**再次点击同一物件也会收起**（`lastInteraction.objectId` 相同即切换）；
- 翻页、合书、`Esc` 都会关卡片并停止朗读；
- 卡片内容跟随七语实时切换（标题 / 诗句 / 说明 / 物件名全部本地化），阅读中也能通过底部语言下拉切换；
- 朗读走浏览器 `speechSynthesis`，**没有音频文件**；卡片底部如实显示：
  - `浏览器 TTS · 中文（无音频文件）`
  - `没有日语音色，使用浏览器默认音色（无音频文件）`
  - `当前浏览器不支持语音合成（无音频文件）`

### 3.2 实测

- 3D 直接点月亮 → 卡片 `data-object=obj-poetry-p01-moon`，TTS 文案 `浏览器 TTS · 中文（无音频文件）`（`20-flow-1280x720.json`）；
- 再点同一月亮 → 卡片消失（`moon-card-toggle-off.cardStillOpen = false`）；
- 点木窗 → 卡片标题"木窗"，窗扇打开（`16-window-open-bed-1280x720.png`）；
- 点诗人 → 卡片标题"诗人"，抬头（`17-poet-lookup-1280x720.png`）；
- 七语逐条切换（`70-locales.json`）：中/EN/日/한/FR/ES/DE 的标题与诗句全部随之变化；
- 翻页后卡片自动关闭（`card-closed-on-turn = true`）。

---

## 4. 构建、预览与离线单文件

### 4.1 命令

```bash
cd /workspace/wonderland/v6-reader
npm install
npm run build                 # 生产构建 → dist/
npx vite preview --host 0.0.0.0 --port 4173   # 预览（本轮实测地址）
npx vite build --config vite.config.offline.ts  # 离线构建 → dist-offline/
node tools/inline-html.mjs # 合并成单文件 → /workspace/deliverables/wonderland-v6-offline.html
```

- 预览地址：`http://127.0.0.1:4173/`（端口 4173，strictPort）
- 包体：`index` JS 1,642.20 kB（gzip 442.68 kB）、CSS 47.04 kB（gzip 10.79 kB）、GLTFLoader 46.95 kB（gzip 13.97 kB）
- 离线单文件：**3.60 MB（3,769,918 bytes）**，15 处 `data:image/webp;base64` 内联，0 处外部 `assets/` 引用

### 4.2 file:// 实测（headless Chrome + SwiftShader，1440×900，medium）

`evidence-v6/40-offline-file.json`：

| 检查 | 结果 |
| --- | --- |
| 打开 `file:///workspace/deliverables/wonderland-v6-offline.html` | 标题 `Wonderland · 森林魔法学院`，canvas 存在，`imgLoaded = true` |
| 进入首页并点亮森林 | `enter-library` 可点（`elapsed 16ms`） |
| 进门转场 → 室内图书馆 | `data-mode=interior`、`data-entering=false` |
| 选书 → 打开封面 → 翻第一页 | `phase: INTERACTIVE`，`bookPage: 1` |
| 跨页占宽 | 86.2%，`inside = true` |
| 点月亮 | 卡片打开，TTS 提示正常 |
| 控制台 | 0 条 error / warning |

截图：`41-offline-home-1440x900.png`、`42-offline-interior-1440x900.png`、`43-offline-spread-p01-1440x900.png`、`44-offline-card-1440x900.png`。

---

## 5. 性能实测（只代表本机环境）

环境：Linux CI 容器，headless Chrome `--use-angle=swiftshader`，**无 GPU**，dpr 1。
下列数字是软件光栅的实测值，**不代表真机 / 独显 / 移动端**，也不宣称 60fps。

| 画质 | 视口 | 状态 | fps | draw calls | triangles |
| --- | --- | --- | --- | --- | --- |
| low | 1440×900 | p01 跨页 | 1.1 | 236 | 40,960 |
| low | 1440×900 | p03 / p05 / p07 / p08 | 1.1–1.2 | 193 / 182 / 197 / 142 | 44,306 / 41,726 / 40,030 / 34,030 |
| low | 1280×720 | p01 跨页 | 1.6 | 237 | — |
| low | 390×844 | p01 跨页 | 5.6 | 232 | — |
| medium | 1440×900 | p01 跨页 | 0.4 | 431 | 75,246（纹理 32 / 几何 336，阴影开） |

- 相比 v5（low p01 170 calls），本轮因"纸背板几何化 + 底座折片 + 窗扇"升到 236；
  medium 从 307 升到 431。仍然只有每侧 2 张真实纸网格 + 飞行纸，其余用纸堆盒。
- 降级策略沿用 `?quality=low|medium|high`：low 关阴影、dpr 0.6、裁掉云/星/挂轴等装饰；
  medium 开阴影、保留全部纸艺。

---

## 6. 保留项（未改动，已抽查）

- 室外森林魔法学院（底图 + 分层剪影 + 灯串 + 火苗 + 雾）：`01-home-1440x900.png`；
- 室内 2.5D 图书馆与四块分区招牌：`02-interior-1440x900.png`；
- 进门转场：`enter-library` → `data-entering` → `data-mode=interior`（状态实测通过）；
- 四大分区热区 `zone-poetry / zone-math / zone-language / zone-safety` 仍在；
- 七语切换（招牌 + 本轮新增的阅读中语言下拉）；
- 书脊壳 / 装订沟 / 纸堆厚度 / 纸张弯曲网格（`pageGeometry.ts`、`BookShell.tsx` 未改）；
- 绘本内容与数据绑定、学习互动 elements、阅读进度 `跨页 n/6`、安全教育审核数据（未触碰）；
- 控制台 0 error / warning（所有实测运行 `logs: []`）。

---

## 7. 未完成 / 降级项（如实列出）

1. **封面 3:4 插画仍为空**：没有美术参考图，`coverArt` 槽位继续用程序化月夜占位图；替换方式见 v5 文档（`asset-slots.ts`）。
2. **p02 / p04 / p06 的 scene3d 数据未被渲染**：它们位于纸张背面，跨页纸艺只取右页（p03/p05/p07）或末跨页左页（p08）；
   这些数据原样保留，但当前不会出现在画面上。若后续要"左右页各自独立机关"，需要改成双场景合成（不是本轮范围）。
3. **纸艺是结构占位，不是最终美术**：人物五官、衣纹、瓦垄、霜纹都是几何近似；没有美术参考图，无法对齐造型与配色。
4. **纸张仍是运动学弯曲**：没有质量-弹簧/碰撞求解；同一时刻只有一张纸在飞，靠高度约束避免穿插。
5. **窗扇打开会略微伸出书口**：窗扇绕立梃外摆，未做与书口/其他纸艺的碰撞，属于视觉可接受范围。
6. **朗读依赖浏览器音色**：容器里能找到中文音色（实测 `浏览器 TTS`），但无音频文件；无音色/无 speechSynthesis 时卡片会如实提示，不会静默。
7. **移动端无真机**：390×844 为 Chromium 设备模拟（dpr 1、SwiftShader），不能作为真机性能结论；低画质降级路径已实现但需目标机型复测。
8. **draw call 回升**：纸背板几何化 + 折片 + 窗扇让 low p01 从 170 升到 236；尚未做实例化/合并/图集。
9. **翻页中间帧未抓**：本机 1 fps，实时飞行中无法稳定抓中间帧；本轮未重新做姿态探针定格截图，翻页形变沿用 v5 已验证的几何。
10. **接触阴影是烘焙贴图**：桌面接触阴影仍为预生成纹理平面；medium 另有实时阴影，low 关闭。
11. **封面/书脊烫金没有法线浮雕**，书脊衬布、翻页声仍是 v5 方案。

---

## 8. 改动清单（便于回退 / 前端接入）

新增：
- `src/flow/framing.ts`（按视口反解的阅读构图求解器）
- `src/scene-stage/locale-store.ts`（七语提升为全局 store，供招牌与卡片共用）
- `src/scene-stage/knowledge.ts`（知识卡片七语文案 + 物件名 + 诗句行映射）
- `src/scene-stage/speech.ts`（浏览器 TTS 封装与状态回报）
- `src/assets/scene/*.webp`（原 `public/assets/scene` 的同一批图，改由 Vite 打包以便离线内联）
- `vite.config.offline.ts`、`tools/inline-html.mjs`（离线单文件构建）

修改：
- `src/flow/config.ts`（阅读机位改为 `getReadingPose` 反解；竖屏不再手写后撤）
- `src/scene/CameraRig.tsx`（按纵横比计算阅读四态机位）
- `src/book3d/scene/PopUpScene.tsx`（纸背板、书口夹紧、底座折片、按 z 分层收回、窗扇开合、诗人抬头、`HugFigure` / `RoofFigure`）
- `src/book3d/scene/Book.tsx`（末跨页改用左页背面的纸艺场景）
- `src/flow/bookData.ts`（`getSheetPopupScene` 支持末跨页回退；热点标签按所属页面取）
- `src/App.tsx` + `src/styles/global.css`（知识卡片、阅读中语言下拉、Esc 先关卡片）
- `src/scene-stage/SceneStage.tsx`（语言改用全局 store；场景图改为 import）
- `src/content/books/poetry/jingyesi.json`（p03/p05/p07/p08 的 scene3d 重排；p01 两块背板尺寸）
- `package.json`（未加依赖；离线构建走独立 config）

未改：`pageGeometry.ts`、`Sheet.tsx`、`BookShell.tsx`、`dimensions.ts`、书架/图书馆/转场/分区/进度/安全审核。

回退：把 `rollback-v5-book/` 里的 `src/ public/ index.html package.json tsconfig*.json vite.config.ts`
覆盖回项目根，重新 `npm run build` 即可回到 v5。

---

## 9. QA 探针（正常界面不可见）

```js
window.__wonderlandDebug.bookScreen   // 可见网格包围盒的屏幕像素框 + viewport + inside
window.__wonderlandDebug.camera       // 当前相机位姿（求解结果）
window.__wonderlandDebug.perf         // fps / drawCalls / triangles / textures / geometries / shadows
window.__wonderlandDebug.hotspots     // 每个热点的屏幕投影中心（自动化点测用）
window.__wonderlandStore              // phase / bookPage / locale 相关状态
```
