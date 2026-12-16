import * as THREE from 'three'
import type { Book3DData, Book3DPageSide } from '../types'

/** 书页/封面纹理全部用 Canvas 程序化生成，不依赖任何外部图片或 CDN。 */

export { PAGE_W, PAGE_H, SHEET_W, SHEET_H } from './dimensions'
import { PAGE_H, PAGE_W, SHEET_H, SHEET_W } from './dimensions'

const CJK = '"Noto Serif CJK SC", "Songti SC", "STSong", "SimSun", serif'
const LATIN = '"Iowan Old Style", "Palatino Linotype", "URW Palladio L", Georgia, serif'

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas context unavailable')
  return { canvas, ctx }
}

function toTexture(canvas: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line)
      line = ''
      continue
    }
    const next = line + ch
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = ch
      if (lines.length >= maxLines) break
    } else {
      line = next
    }
  }
  if (lines.length < maxLines && line) lines.push(line)
  return lines
}

function paperBase(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#fcf6e9')
  g.addColorStop(0.55, '#f7efdf')
  g.addColorStop(1, '#f1e6d0')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  const rand = mulberry32(seed)
  for (let i = 0; i < 1500; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const alpha = 0.01 + rand() * 0.035
    ctx.fillStyle = rand() > 0.5 ? `rgba(112,84,46,${alpha})` : `rgba(255,255,255,${alpha})`
    ctx.fillRect(x, y, 0.8 + rand() * 1.8, 0.8 + rand() * 1.6)
  }

  // 纸面靠近书脊的一侧略微压暗，模拟装订阴影
  const edge = ctx.createLinearGradient(0, 0, 90, 0)
  edge.addColorStop(0, 'rgba(93,68,38,0.20)')
  edge.addColorStop(1, 'rgba(93,68,38,0)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, 90, h)
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.34, Math.sin(a + Math.PI / 4) * r * 0.34)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/**
 * 绘页插画区：分层水彩式构图（夜空 / 建筑 / 人物 / 月光 / 前景），
 * 让插画区与文字区形成明确分层，而不是“标题 + 图标”。
 */
/** 竖排文字：逐字落笔，模拟古籍雕版的行气。 */
function drawVerticalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  size: number,
  gap: number,
  color: string,
  weight = 600,
  family: string = CJK,
) {
  ctx.fillStyle = color
  ctx.font = `${weight} ${size}px ${family}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let cursor = startY
  for (const ch of text) {
    if (ch.trim()) ctx.fillText(ch, x, cursor)
    cursor += gap
  }
  return cursor
}

function drawStageWash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
) {
  const wash = ctx.createLinearGradient(x, y, x, y + h)
  wash.addColorStop(0, 'rgba(96,104,96,0.1)')
  wash.addColorStop(0.55, 'rgba(168,152,124,0.06)')
  wash.addColorStop(1, 'rgba(255,249,236,0)')
  ctx.fillStyle = wash
  ctx.fillRect(x, y, w, h)

  // 淡月与地平线：只在纸面上留一点远意，不抢立体层
  ctx.fillStyle = 'rgba(226,205,166,0.26)'
  ctx.beginPath()
  ctx.arc(x + w * 0.72, y + h * 0.3, Math.min(w, h) * 0.13, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(122,96,58,0.22)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x, y + h * 0.72)
  ctx.bezierCurveTo(
    x + w * 0.28,
    y + h * 0.6,
    x + w * 0.62,
    y + h * 0.8,
    x + w,
    y + h * 0.68,
  )
  ctx.stroke()

  // 不画矩形边框：避免在纸面上出现“贴了一张卡片”的观感
}

function drawCornerOrnament(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  color: string,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(sx, sy)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(0, 34)
  ctx.bezierCurveTo(0, 12, 12, 0, 34, 0)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(10, 40)
  ctx.bezierCurveTo(12, 22, 22, 12, 40, 10)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(15, 15, 3.2, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

export function createPageTexture(
  side: Book3DPageSide,
  opts: {
    accent: string
    seed: number
    pageNumber?: number | string
    variant?: number
    mirrored?: boolean
  },
) {
  const W = 640
  const H = 460
  const { canvas, ctx } = makeCanvas(W, H)
  const accent = side.accent ?? opts.accent

  paperBase(ctx, W, H, opts.seed)

  // 装饰边框：双层压线 + 四角卷草
  ctx.strokeStyle = 'rgba(118,92,54,0.42)'
  ctx.lineWidth = 1.6
  ctx.strokeRect(20.5, 20.5, W - 41, H - 41)
  ctx.strokeStyle = 'rgba(118,92,54,0.22)'
  ctx.lineWidth = 0.9
  ctx.strokeRect(27.5, 27.5, W - 55, H - 55)
  drawCornerOrnament(ctx, 34, 34, 1, 1, 'rgba(140,110,64,0.55)')
  drawCornerOrnament(ctx, W - 34, 34, -1, 1, 'rgba(140,110,64,0.55)')
  drawCornerOrnament(ctx, 34, H - 34, 1, -1, 'rgba(140,110,64,0.55)')
  drawCornerOrnament(ctx, W - 34, H - 34, -1, -1, 'rgba(140,110,64,0.55)')

  const margin = 48
  const contentW = W - margin * 2

  // 页眉
  ctx.fillStyle = 'rgba(92,74,48,0.66)'
  ctx.font = `600 11.5px ${LATIN}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('W O N D E R L A N D', margin, 54)
  ctx.textAlign = 'right'
  ctx.font = `600 11.5px ${LATIN}`
  ctx.fillText('P O P - U P   E D I T I O N', W - margin, 54)
  ctx.strokeStyle = 'rgba(140,110,64,0.35)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(margin, 64)
  ctx.lineTo(W - margin, 64)
  ctx.stroke()

  // 印刷层只留淡彩舞台底纹：插画由立体纸艺承担，纸面保持干净
  drawStageWash(ctx, margin, 78, contentW, 196, accent)

  if (side.scene3d) {
    // ── 立体跨页：后 2/3 交给纸艺，前 1/3 固定为「诗句 / 拼音 / 意译 / 解释」文字带 ──
    const bandTop = 266
    ctx.fillStyle = 'rgba(255,251,240,0.72)'
    ctx.fillRect(margin, bandTop, contentW, H - bandTop - 30)
    ctx.strokeStyle = 'rgba(140,110,64,0.32)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(margin, bandTop + 0.5)
    ctx.lineTo(W - margin, bandTop + 0.5)
    ctx.stroke()

    if (side.title) {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#241a12'
      ctx.font = `600 44px ${CJK}`
      ctx.fillText(side.title, margin + 8, bandTop + 46)
    }
    if (side.pinyin) {
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(122,94,56,0.9)'
      ctx.font = `italic 400 17px ${LATIN}`
      ctx.fillText(side.pinyin, margin + 8, bandTop + 70)
    }
    ctx.strokeStyle = 'rgba(140,110,64,0.28)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(margin + 8, bandTop + 80)
    ctx.lineTo(W - margin - 8, bandTop + 70)
    ctx.stroke()

    if (side.body) {
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(48,38,26,0.94)'
      ctx.font = `400 20px ${CJK}`
      const bodyLines = wrapText(ctx, side.body, contentW - 24, 2)
      bodyLines.forEach((line, i) => ctx.fillText(line, margin + 8, bandTop + 110 + i * 26))
    }
    if (side.explanation) {
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(96,74,46,0.82)'
      ctx.font = `400 14.5px ${CJK}`
      const lines = wrapText(ctx, side.explanation, contentW - 24, 1)
      if (lines[0]) ctx.fillText(lines[0], margin + 8, bandTop + 166)
    }
    if (side.translation) {
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(112,88,54,0.72)'
      ctx.font = `italic 400 13px ${LATIN}`
      const lines = wrapText(ctx, side.translation, contentW - 24, 1)
      if (lines[0]) ctx.fillText(lines[0], margin + 8, bandTop + 188)
    }
  } else {
    // 非立体页沿用原有版式
    let cursorY = 314
    if (side.title) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#241a12'
      ctx.font = `600 33px ${CJK}`
      ctx.fillText(side.title, W / 2, cursorY)
      cursorY += 30
    }

    if (side.subtitle) {
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(112,88,54,0.82)'
      ctx.font = `italic 400 14px ${LATIN}`
      ctx.fillText(side.subtitle, W / 2, cursorY)
      cursorY += 22
    }

    // 分隔花饰
    ctx.strokeStyle = accent
    ctx.globalAlpha = 0.7
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(W / 2 - 74, cursorY - 6)
    ctx.lineTo(W / 2 - 14, cursorY - 6)
    ctx.moveTo(W / 2 + 14, cursorY - 6)
    ctx.lineTo(W / 2 + 74, cursorY - 6)
    ctx.stroke()
    ctx.globalAlpha = 1
    drawSparkle(ctx, W / 2, cursorY - 6, 4.2, accent)

    if (side.body) {
      ctx.fillStyle = 'rgba(48,38,26,0.92)'
      ctx.font = `400 15px ${CJK}`
      const bodyLines = wrapText(ctx, side.body, contentW * 0.86, 2)
      bodyLines.forEach((line, i) => {
        ctx.textAlign = 'center'
        ctx.fillText(line, W / 2, cursorY + 22 + i * 25)
      })
    }
  }

  // 页码：装饰性小菱形托底
  const pageNo = side.pageNumber ?? opts.pageNumber
  if (pageNo !== undefined) {
    const py = H - 36
    ctx.fillStyle = 'rgba(255,252,244,0.9)'
    ctx.beginPath()
    ctx.moveTo(W / 2, py - 13)
    ctx.lineTo(W / 2 + 20, py)
    ctx.lineTo(W / 2, py + 13)
    ctx.lineTo(W / 2 - 20, py)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(140,110,64,0.45)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = 'rgba(88,68,42,0.75)'
    ctx.font = `600 12px ${CJK}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(pageNo), W / 2, py + 1)
  }

  // 有 3D 纸艺场景时，不再绘制 2D 元素贴片，避免遮挡立体物件
  const elements = side.scene3d ? [] : side.elements ?? []
  for (const el of elements) {
    const ew = (el.w ?? 0.26) * W
    const eh = (el.h ?? 0.13) * H
    const cx = el.x * W
    const cy = el.y * H
    ctx.save()
    ctx.shadowColor = 'rgba(70,45,20,0.18)'
    ctx.shadowBlur = 8
    ctx.shadowOffsetY = 3
    roundRect(ctx, cx - ew / 2, cy - eh / 2, ew, eh, Math.min(14, eh / 2))
    ctx.fillStyle = 'rgba(255,252,244,0.94)'
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = el.color ?? accent
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(cx - ew / 2 + 20, cy, 5, 0, Math.PI * 2)
    ctx.fillStyle = el.color ?? accent
    ctx.fill()

    ctx.fillStyle = '#3c3328'
    ctx.font = `600 15px ${CJK}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let label = el.label
    while (ctx.measureText(label).width > ew - 46 && label.length > 2) {
      label = label.slice(0, -1)
    }
    ctx.fillText(label, cx + 8, cy + 1)
    ctx.restore()
  }

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  return toTexture(canvas)
}

const leftPageTextureCache = new Map<string, THREE.CanvasTexture>()

/**
 * 左侧摊开页的文字层（v5）：纸艺占后 2/3，文字固定在页面靠读者一侧的前 1/3。
 * 透明画布只画内容层，叠在纸张几何之上；页码由纸背纹理负责，这里不再重复。
 * 按 pageId 缓存：连续翻页来回时复用同一张纹理。
 */
export function createLeftPageTexture(side: Book3DPageSide) {
  const cacheKey = `${side.pageId ?? 'untitled'}|${side.title ?? ''}|${side.pinyin ?? ''}|${side.body ?? ''}|${side.explanation ?? ''}|${side.translation ?? ''}`
  const cached = leftPageTextureCache.get(cacheKey)
  if (cached) return cached

  const W = 760
  const H = 560
  const { canvas, ctx } = makeCanvas(W, H)
  const accent = side.accent ?? '#b9913f'
  const bandTop = 368
  const left = 46

  // 前部文字带：淡奶油色纸台 + 细压线，和立体场景明确分层
  const wash = ctx.createLinearGradient(0, bandTop, 0, H)
  wash.addColorStop(0, 'rgba(255,251,241,0.9)')
  wash.addColorStop(0.55, 'rgba(252,245,229,0.82)')
  wash.addColorStop(1, 'rgba(246,235,214,0.9)')
  ctx.fillStyle = wash
  ctx.fillRect(left - 10, bandTop, W - (left - 10) * 2, H - bandTop - 18)
  ctx.strokeStyle = 'rgba(140,110,64,0.34)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(left - 10, bandTop + 0.5)
  ctx.lineTo(W - left + 10, bandTop + 0.5)
  ctx.stroke()

  // 页眉：只在文字带上方留一行极淡的书名，避免压到纸艺
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(120,94,56,0.5)'
  ctx.font = `600 12px ${CJK}`
  ctx.fillText('静 夜 思 · 五 言 绝 句', W - left, bandTop - 14)

  // 标题
  if (side.title) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#241b12'
    ctx.font = `600 25px ${CJK}`
    ctx.fillText(side.title, left, bandTop + 34)
  }

  // 拼音
  const pinyin = side.pinyin ?? side.subtitle
  if (pinyin) {
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(118,90,52,0.92)'
    ctx.font = `italic 400 13.5px ${LATIN}`
    ctx.fillText(pinyin, left, bandTop + 56)
  }

  ctx.strokeStyle = accent
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(left, bandTop + 66)
  ctx.lineTo(left + 132, bandTop + 66)
  ctx.stroke()
  ctx.globalAlpha = 1

  // 正文 / 解释 / 英译
  let y = bandTop + 92
  if (side.body) {
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(46,36,24,0.95)'
    ctx.font = `400 17px ${CJK}`
    const lines = wrapText(ctx, side.body, W - left * 2 - 20, 2)
    lines.forEach((line, i) => ctx.fillText(line, left, y + i * 24))
    y += lines.length * 24
  }
  if (side.explanation) {
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(92,72,44,0.86)'
    ctx.font = `400 12.5px ${CJK}`
    const lines = wrapText(ctx, side.explanation, W - left * 2 - 20, 1)
    if (lines[0]) ctx.fillText(lines[0], left, y + 14)
    y += 22
  }
  if (side.translation) {
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(110,86,52,0.72)'
    ctx.font = `italic 400 13px ${LATIN}`
    const lines = wrapText(ctx, side.translation, W - left * 2 - 20, 1)
    if (lines[0]) ctx.fillText(lines[0], left, y + 14)
  }

  // 朱红印章
  ctx.save()
  ctx.translate(W - 62, bandTop + 46)
  ctx.rotate(-0.04)
  roundRect(ctx, -18, -18, 36, 36, 4)
  ctx.fillStyle = 'rgba(150,58,44,0.88)'
  ctx.fill()
  ctx.fillStyle = 'rgba(255,246,232,0.92)'
  ctx.font = `600 20px ${CJK}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('诗', 0, 1)
  ctx.restore()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.needsUpdate = true
  leftPageTextureCache.set(cacheKey, tex)
  return tex
}

export function createCoverTexture(data: Book3DData) {
  const W = 900
  const H = 648
  const { canvas, ctx } = makeCanvas(W, H)
  const accent = data.accentColor ?? '#c9a34c'
  const base = data.coverColor ?? '#0f3b3a'

  const grad = ctx.createLinearGradient(0, 0, W, H)
  grad.addColorStop(0, base)
  grad.addColorStop(0.45, '#0a2f2e')
  grad.addColorStop(1, '#061f1f')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // 皮革纹理
  const rand = mulberry32(9182)
  for (let i = 0; i < 2600; i += 1) {
    const x = rand() * W
    const y = rand() * H
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${0.008 + rand() * 0.02})` : `rgba(0,0,0,${0.02 + rand() * 0.04})`
    ctx.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2)
  }

  // 烫金双线框
  ctx.strokeStyle = accent
  ctx.lineWidth = 2.2
  ctx.strokeRect(38.5, 38.5, W - 77, H - 77)
  ctx.lineWidth = 0.9
  ctx.globalAlpha = 0.6
  ctx.strokeRect(50.5, 50.5, W - 101, H - 101)
  ctx.globalAlpha = 1

  // 四角装饰
  const corners: Array<[number, number, number, number]> = [
    [38, 38, 1, 1],
    [W - 38, 38, -1, 1],
    [38, H - 38, 1, -1],
    [W - 38, H - 38, -1, -1],
  ]
  for (const [x, y, sx, sy] of corners) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(sx, sy)
    ctx.strokeStyle = accent
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(4, 54)
    ctx.lineTo(4, 18)
    ctx.quadraticCurveTo(4, 4, 18, 4)
    ctx.lineTo(54, 4)
    ctx.stroke()
    drawSparkle(ctx, 22, 22, 7, accent)
    ctx.restore()
  }

  // 中央插画：拱窗、月亮、星星
  const cx = W / 2
  ctx.save()
  ctx.translate(cx, 300)
  ctx.strokeStyle = accent
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(0, 0, 152, Math.PI, 0)
  ctx.moveTo(152, 0)
  ctx.lineTo(152, 118)
  ctx.moveTo(-152, 0)
  ctx.lineTo(-152, 118)
  ctx.stroke()
  ctx.globalAlpha = 0.18
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(0, 0, 152, Math.PI, 0)
  ctx.lineTo(152, 118)
  ctx.lineTo(-152, 118)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 0.9
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(-26, -34, 52, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(-4, -50, 48, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
  drawSparkle(ctx, 72, -64, 13, accent)
  drawSparkle(ctx, 100, -16, 7, accent)
  drawSparkle(ctx, -92, -4, 8, accent)
  ctx.restore()

  // 标题
  ctx.textAlign = 'center'
  ctx.fillStyle = accent
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 3
  ctx.font = `600 88px ${LATIN}`
  ctx.fillText('Wonderland', cx, 128)
  ctx.shadowColor = 'transparent'

  ctx.fillStyle = 'rgba(244,231,196,0.9)'
  ctx.font = `500 25px ${CJK}`
  ctx.fillText(data.subtitle ?? '爱丽丝梦游仙境 · 立体绘本', cx, 176)

  ctx.strokeStyle = 'rgba(201,163,76,0.6)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cx - 110, 202)
  ctx.lineTo(cx + 110, 202)
  ctx.stroke()

  // 底部作者
  ctx.fillStyle = 'rgba(230,213,170,0.78)'
  ctx.font = `500 17px ${CJK}`
  ctx.fillText(data.author ?? 'LEWIS CARROLL · 立体书引擎 Demo', cx, H - 72)

  // 暗角
  const vignette = ctx.createRadialGradient(cx, H / 2, W * 0.25, cx, H / 2, W * 0.72)
  vignette.addColorStop(0, 'rgba(0,0,0,0)')
  vignette.addColorStop(1, 'rgba(0,0,0,0.36)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, W, H)

  ctx.textAlign = 'left'
  return toTexture(canvas)
}

export function createInsideCoverTexture(data: Book3DData, which: 'front' | 'back') {
  const W = 900
  const H = 648
  const { canvas, ctx } = makeCanvas(W, H)
  const accent = data.accentColor ?? '#c9a34c'
  paperBase(ctx, W, H, which === 'front' ? 771 : 772)

  ctx.strokeStyle = 'rgba(120,92,52,0.4)'
  ctx.lineWidth = 1.2
  ctx.strokeRect(64.5, 64.5, W - 129, H - 129)
  ctx.strokeStyle = 'rgba(120,92,52,0.22)'
  ctx.lineWidth = 0.8
  ctx.strokeRect(74.5, 74.5, W - 149, H - 149)

  ctx.textAlign = 'center'
  if (which === 'front') {
    ctx.fillStyle = 'rgba(96,74,44,0.62)'
    ctx.font = `600 18px ${LATIN}`
    ctx.fillText('E X   L I B R I S', W / 2, 250)

    ctx.fillStyle = '#3b3124'
    ctx.font = `600 36px ${CJK}`
    ctx.fillText('这本书属于', W / 2, 330)

    ctx.fillStyle = 'rgba(70,56,38,0.55)'
    ctx.font = `400 22px ${CJK}`
    ctx.fillText(data.insideFrontCover?.body ?? '每一个还愿意做梦的人', W / 2, 378)

    drawSparkle(ctx, W / 2, 440, 14, accent)
  } else {
    ctx.fillStyle = 'rgba(96,74,44,0.62)'
    ctx.font = `600 18px ${LATIN}`
    ctx.fillText('T H E   E N D', W / 2, 240)

    ctx.fillStyle = '#3b3124'
    ctx.font = `600 44px ${CJK}`
    ctx.fillText(data.insideBackCover?.title ?? '故事还在继续', W / 2, 310)

    ctx.fillStyle = 'rgba(70,56,38,0.55)'
    ctx.font = `400 20px ${CJK}`
    const lines = (data.insideBackCover?.body ?? '合上书，梦里见。').split('\n')
    lines.forEach((line, i) => ctx.fillText(line, W / 2, 352 + i * 32))

    drawSparkle(ctx, W / 2, 470, 12, accent)
  }

  ctx.textAlign = 'left'
  return toTexture(canvas)
}

/** 桌面上的柔和接触阴影（径向渐变），比实时阴影便宜且稳定。 */
export function createContactShadowTexture() {
  const size = 256
  const { canvas, ctx } = makeCanvas(size, size)
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5)
  g.addColorStop(0, 'rgba(40,28,14,0.26)')
  g.addColorStop(0.42, 'rgba(40,28,14,0.12)')
  g.addColorStop(1, 'rgba(40,28,14,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 桌面亚麻纹理，给书一个可读的落点，避免纯色背景显得像虚空。 */
export function createTableTexture() {
  const size = 512
  const { canvas, ctx } = makeCanvas(size, size)
  ctx.fillStyle = '#efe4d1'
  ctx.fillRect(0, 0, size, size)

  const rand = mulberry32(4242)
  ctx.fillStyle = 'rgba(120,96,58,0.045)'
  for (let y = 0; y < size; y += 3) ctx.fillRect(0, y, size, 1)
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let x = 0; x < size; x += 3) ctx.fillRect(x, 0, 1, size)

  for (let i = 0; i < 1800; i += 1) {
    const alpha = 0.01 + rand() * 0.03
    ctx.fillStyle = rand() > 0.5 ? `rgba(110,86,50,${alpha})` : `rgba(255,255,255,${alpha})`
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 1.6, 0.6 + rand() * 1.2)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(7, 7)
  tex.anisotropy = 4
  return tex
}

/**
 * 纸堆切边纹理：横向细线代表一层层纸页，纵向轻微的明暗让纸堆有体积。
 * Book 会按纸堆厚度实时调整 repeat.y，让层线密度基本恒定（约 2mm 一层）。
 */
export function createPaperStackTexture() {
  const W = 64
  const H = 256
  const { canvas, ctx } = makeCanvas(W, H)
  ctx.fillStyle = '#efe2c8'
  ctx.fillRect(0, 0, W, H)

  const rand = mulberry32(5150)
  for (let y = 0; y < H; y += 9) {
    const tone = 0.72 + rand() * 0.26
    ctx.fillStyle = `rgba(120,94,54,${0.1 + rand() * 0.13})`
    ctx.fillRect(0, y, W, 1.4)
    ctx.fillStyle = `rgba(255,252,244,${tone * 0.22})`
    ctx.fillRect(0, y + 2, W, 2.2)
  }
  // 极细的纵向纤维
  for (let i = 0; i < 90; i += 1) {
    ctx.fillStyle = `rgba(120,94,54,${0.02 + rand() * 0.05})`
    ctx.fillRect(rand() * W, 0, 0.8, H)
  }
  // 上下压暗，模拟纸堆与封面/纸面的接触阴影
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, 'rgba(60,44,26,0.18)')
  g.addColorStop(0.12, 'rgba(60,44,26,0)')
  g.addColorStop(0.86, 'rgba(60,44,26,0)')
  g.addColorStop(1, 'rgba(60,44,26,0.24)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

/**
 * 封面 3:4 插画槽的占位画面（无外部图片时使用）。
 * 只画纸质底与月下山形，不写任何书名/文字——书名始终由动态 Canvas 文字层绘制。
 */
export function createCoverArtPlaceholder() {
  const W = 480
  const H = 640
  const { canvas, ctx } = makeCanvas(W, H)

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0e2433')
  bg.addColorStop(0.55, '#1c3b46')
  bg.addColorStop(1, '#2f4a4a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 月
  const moonGrad = ctx.createRadialGradient(330, 160, 10, 330, 160, 120)
  moonGrad.addColorStop(0, 'rgba(255,246,214,0.98)')
  moonGrad.addColorStop(0.35, 'rgba(246,226,178,0.9)')
  moonGrad.addColorStop(1, 'rgba(246,226,178,0)')
  ctx.fillStyle = moonGrad
  ctx.beginPath()
  ctx.arc(330, 160, 120, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f7efd6'
  ctx.beginPath()
  ctx.arc(330, 160, 62, 0, Math.PI * 2)
  ctx.fill()

  // 远近两层山
  const mountains: Array<[string, number, number[]]> = [
    [
      '#274a4b',
      0.62,
      [0, 0.0, 0.14, -0.26, 0.3, -0.1, 0.46, -0.34, 0.62, -0.12, 0.78, -0.3, 1, -0.04],
    ],
    [
      '#173436',
      0.8,
      [0, 0.0, 0.18, -0.16, 0.36, -0.04, 0.52, -0.2, 0.7, -0.06, 0.86, -0.18, 1, 0.0],
    ],
  ]
  for (const [color, base, points] of mountains) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, H)
    for (let i = 0; i < points.length; i += 2) {
      ctx.lineTo(points[i] * W, base * H + points[i + 1] * H)
    }
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
  }

  // 前景松枝剪影
  ctx.strokeStyle = 'rgba(10,30,28,0.85)'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(70, H)
  ctx.quadraticCurveTo(96, H * 0.72, 70, H * 0.5)
  ctx.stroke()
  for (let i = 0; i < 5; i += 1) {
    const y = H * 0.52 + i * 36
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(72, y)
    ctx.lineTo(22 + i * 5, y - 18)
    ctx.moveTo(72, y)
    ctx.lineTo(122 - i * 5, y - 18)
    ctx.stroke()
  }

  // 纸纹与暗角
  const rand = mulberry32(3301)
  for (let i = 0; i < 1600; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,232,0.03)' : 'rgba(0,0,0,0.04)'
    ctx.fillRect(rand() * W, rand() * H, 1.2, 1.2)
  }
  const vignette = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.78)
  vignette.addColorStop(0, 'rgba(0,0,0,0)')
  vignette.addColorStop(1, 'rgba(0,0,0,0.34)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, W, H)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
