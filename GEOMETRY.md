# v5 书本几何原理与参数

本文件只讲“怎么算的”，用于实现复核、调参与前端接入。配套交付见 `DELIVERY-V5.md`。

## 0. 尺寸与坐标

`src/book3d/scene/dimensions.ts` 是唯一尺寸来源（单位：场景米）：

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `PAGE_W` | 1.28 | 单页宽（跨页 2.56） |
| `PAGE_H` | 0.92 | 页面深（书脊到书口） |
| `SHEET_W` | 1.25 | 纸张宽（比封面小 3cm 切口） |
| `SHEET_H` | 0.88 | 纸张深 |
| `SHEET_T` | 0.011 | 单张纸厚 |
| `COVER_T` | 0.06 | 硬壳封面厚 |
| `COVER_BEVEL` | 0.009 | 封面圆角 |
| `BLOCK_GAP` | 0.006 | 书芯与封面板分离缝 |
| `PAGE_BASE_Y` | 0.066 | 第一张纸底面高度（= 封底厚 + 缝） |
| `GUTTER_HALF` | 0.055 | 装订沟半宽 |
| `BIND_DIP` | 0.0065 | 书脊处下凹 |
| `BIND_HUMP` | 0.0035 | 距书脊 6% 页宽处的纸肩隆起 |
| `SPINE_DEPTH` | 0.05 | 圆背书脊鼓出深度 |

坐标：书本局部 `x` 沿页宽（0 = 书脊，右页 +x），`z` 沿页深（0 = 页中，±SHEET_H/2 = 天头/地脚），`y` 向上。
翻页铰链在 `x=0`，与纸张网格的 `u=0` 对齐。

## 1. 纸张网格与弯曲

`pageGeometry.ts`：`createSheetGeometries(56, 20)`，宽 56 段、高 20 段，顶点数 57×21。

### 1.1 主曲线（沿页宽积分切线角）

```
θ = t · π                       // t = 翻页进度 0..1
ψ(u) = θ + lag(t) · u^1.55      // 每个 u 处的切线角
x(u) = ∫₀ᵘ cos ψ(s) ds
y(u) = ∫₀ᵘ sin ψ(s) ds
```

`u` 从书脊 0 到自由边 1；`x/y` 是纸张中面的位置。积分用中点法逐段累加（`segX=56`）。

`lag(t)` 表达三段受力：

```
t < 0.28:   lag = +0.42 · sin(πt / 0.28)                        // 纸角先抬，自由边领先
t ≥ 0.28:   u = (t-0.28)/0.72
            lag = -0.62 · sin(πu) · (1 - 0.25u)                  // 自由边滞后，形成 C 形弧
t → 1:      lag → 0                                           // 落平
```

直观效果：`t=0.18` 时自由边先翘起；`t=0.5` 时整页是一条 C 形弧线（不是竖直板）；
`t=0.93` 时接近落平，再由 `Book` 的 `recoil` 做最后一次 0.02rad 回摆。

### 1.2 页高方向鞍形 + 起翻纸角

```
sag(t)  = 0.018 · sin(πt)
peel(t) = 0.012 · max(0, 1 - t/0.32)

y += sag · (|2v-1|² - 1/3) · u^1.5
   + peel · u³ · |2v-1|^1.6
```

`v` 是页深方向 0..1。第一项让页中略垂、两自由角略抬；第二项只在起翻前 32% 把自由边两角
额外掀起，形成“先捏起纸角”的轮廓。

### 1.3 装订剖面

```
bind(u) = -BIND_DIP · exp(-(u/0.022)²) + BIND_HUMP · exp(-((u-0.06)/0.038)²)
```

离书脊 2.2% 页宽内下凹 6.5mm，6% 附近隆起 3.5mm；左右页在装订处因此有纸肩，
与 `BookGutter` 的沟底衔接。静止页（`t=0/1`）也保留这个剖面，所以合拢时书脊处不是硬折线。

### 1.4 正反面与切边

- 正面网格：`u` 正常、绕序 `a,b,c / b,d,c`。
- 背面网格：`u` 镜像（`1-u`）、绕序反转 `a,c,b / b,c,d`，法线朝下；材质独立（`#ecdfc0`），
  两面均 `FrontSide`，不使用 `DoubleSide`。
- 上下长边与书口竖边由 `edge` 几何单独生成，顶点沿弯曲曲线偏移 `±thickness/2`，
  所以弯曲时切边跟着弯，不会露出纸背。
- 顶点色 `shade = (0.72 + 0.28|cosψ|) · spineAO · edgeAO`：
  `spineAO = 0.84 + 0.16·min(1, u/0.32)`（书脊处略暗），`edgeAO = 0.94 + 0.06(1-|2v-1|)`
  （页边略暗），用来在没有贴图时仍能看清弧面转折。

## 2. 封面 / 封底

- 封底：`RoundedBox(PAGE_W, COVER_T, PAGE_H)`，中心 `(PAGE_W/2, COVER_T/2, 0)`。
- 封面：同一个 `RoundedBox`，放在 `coverGroup` 内，`coverGroup.position = (0, closedCoverY, 0)`，
  `closedCoverY = PAGE_BASE_Y + n·SHEET_T + COVER_T/2 + BLOCK_GAP`（n = 纸张数）。
- 开合：`coverGroup.rotation.z = easeInOutCubic(p) · π`，
  `coverGroup.position.y = lerp(closedCoverY, COVER_T/2, ease(p))`；
  即封面绕 `x=0`（书脊）旋转 180°，同时从书芯顶面落到封面高度。
- 封面打开时长 1.15s（`dt` 限幅 0.1，避免掉帧时跳变）。
- 3:4 插画槽：`planeGeometry(0.36, 0.48)`，位于封面外表 `z=-0.091`；
  `0.36/0.48 = 3/4`。槽为空时用 `createCoverArtPlaceholder()`（480×640）。
- 书名/作者/边框：`createGoldFoilTextures(bookData)` 用 Canvas 绘制后作为金色叠加层，
  与插画槽完全分离；替换插画不会改书名，也不会把书名写进图片。

## 3. 书脊壳（SpineShell）

参数化曲面，沿 z 拉伸：

```
s ∈ [0,1]（从封底边到封面边）
y = s · height
x = -SPINE_DEPTH · sin(πs)^0.62 + inset
z ∈ [z0, z1]
```

- `height = closedCoverY + COVER_T/2`（合拢时书芯 + 封面的总高），26 段。
- 主体 `z ∈ [-PAGE_H/2-0.004, PAGE_H/2+0.004]`；3 条烫金带 `z=-0.3/0/0.3`，宽 14mm；
  2 条细金线 `z=±0.435`，宽 5mm；金带相对主体内缩 1.8mm，避免 z-fighting。
- 打开时 `open = clamp(p/0.46)`，`eased = smoothstep(open)`：
  `opacity = 1-eased`，`scale.y = 1-0.72·eased`；
  `opacity < 0.012` 时整组 `visible=false`。所以 `p≥0.46` 后跨页不可能再看到书脊壳。
- 书脊壳**不参与**翻页：没有改 `x=0` 铰链、页码状态机、点击/拖动事件。

## 4. 装订沟（BookGutter）

- 沟面 18 段，宽度 `2·GUTTER_HALF = 0.11`，沿页深 `SHEET_H+0.02`。
- 每帧由左右纸堆顶面 `leftTop/rightTop` 重建：
  ```
  blend = smoothstep(clamp((x+0.012)/0.024))        // 中间 24mm 内过渡
  base = mix(leftTop, rightTop, blend)
  valley = base - BIND_DIP - 0.002 + BIND_DIP·(|x|/GUTTER_HALF)²
  ```
  即中间最低、向两侧抬回纸堆顶面，形成自然下凹。
- 左右纸堆不等高时，中间会出现纸口断面；用一条深绿衬布（`#17382b`）
  按 `min/max(leftTop,rightTop)` 实时缩放盖住。沟底另有一条深绿衬条。
- 沟底材质 `#241a11`、粗糙度 0.96，双面渲染。

## 5. 纸堆厚度

`PageStack` 是一个 `boxGeometry(SHEET_W-0.004, 1, SHEET_H-0.004)`，每帧：

```
thickness = max(0, (count - 1) · SHEET_T)
mesh.scale.y = max(0.0008, thickness)
mesh.position.y = PAGE_BASE_Y + scale.y / 2
tex.repeat.y = max(0.2, thickness / 0.05)      // 约 2mm 一条层线
```

`count` 是“停在这一侧的纸张数”，可为小数。翻页时：

```
正向（右→左）:
  right = n - d - easeOutCubic(clamp(t/0.24))
  left  = d + easeInOutCubic(clamp((t-0.66)/0.34))
反向（左→右）:
  left  = d - easeOutCubic(clamp(t/0.24))
  right = n - d + easeInOutCubic(clamp((t-0.66)/0.34))
```

`d = displayed`，正在飞的那张纸**不计入任一侧**，所以 `left + right + 1(空中) = n`；
视觉上总厚度恒定，右侧先变薄、左侧后变厚。

## 6. 渲染取舍

- `Sheet` 只渲染每侧最上面 2 张真实网格 + 正在翻的 1 张；其余页由纸堆盒模拟。
  内容页（含 `scene3d` 的页）跳过 DOM 热点，由纸艺热点接手。
- 纸堆/书脊壳/沟面都是少量独立 Mesh，不合并；medium 下 p01 跨页 307 draw calls（含阴影），
  low 下 170。后续可用实例化/合并进一步降。
- 阴影：medium 开启实时阴影（纸艺主体 + 封面/纸堆 castShadow），low 关闭；
  桌面接触阴影是预生成贴图平面。

## 7. 已知误差

- 纸张是“运动学弯曲”，没有质量-弹簧/碰撞求解；翻页中不会互相穿插是因为同一时刻只有一张在飞，
  且飞行纸张高度由 `baseY` 插值 + 纸堆顶面约束。
- 书脊壳是外观件，打开时用透明度/缩放让位，不是布料挤压。
- 装订沟与纸肩是解析式几何，不是有限元；视觉目标是“自然下凹 + 轻隆起”，不是物理精确。
