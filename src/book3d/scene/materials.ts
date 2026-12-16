import { useEffect, useState } from 'react'
import * as THREE from 'three'
import type { Book3DData } from '../types'

/**
 * 书本视觉的唯一配置入口。
 *
 * 后续要换成真实贴图时，只需把 `slots` 里的路径填上：
 *   - coverColor / coverNormal / coverBump / coverRoughness：封面皮革
 *   - pageColor / pageNormal：内页纸张
 *   - paperColor：书口/纸叠
 *   - coverModel：可选 GLB 封面摆件
 * 任何槽位为空或加载失败都会自动回落到程序化材质，不会抛错。
 */
export interface BookTextureSlots {
  coverColor?: string
  coverNormal?: string
  coverBump?: string
  coverRoughness?: string
  /** 封面正面 3:4 插画（书名不写进图里，由动态文字层叠加） */
  coverArt?: string
  pageColor?: string
  pageNormal?: string
  paperColor?: string
  coverModel?: string
}

export interface BookVisualSettings {
  leather: {
    color: string
    roughness: number
    metalness: number
    clearcoat: number
    clearcoatRoughness: number
    normalScale: number
    bumpScale: number
    envMapIntensity: number
    /** 皮革颗粒频率与孔洞密度（程序化） */
    grainScale: number
    poreDensity: number
  }
  gold: {
    color: string
    metalness: number
    roughness: number
    anisotropy: number
    anisotropyRotation: number
    clearcoat: number
    clearcoatRoughness: number
    bumpScale: number
    envMapIntensity: number
  }
  paper: {
    color: string
    edgeColors: string[]
    roughness: number
    sheen: number
    sheenColor: string
  }
  slots: BookTextureSlots
}

export const BOOK_VISUAL: BookVisualSettings = {
  leather: {
    // 深墨绿复古皮革：比原来的青绿更沉，接近老图书馆的摩洛哥皮装
    color: '#23503c',
    roughness: 0.68,
    metalness: 0,
    clearcoat: 0.22,
    clearcoatRoughness: 0.58,
    normalScale: 0.75,
    bumpScale: 0.055,
    envMapIntensity: 0.72,
    grainScale: 1.15,
    poreDensity: 1.25,
  },
  gold: {
    color: '#d9b36b',
    metalness: 1,
    roughness: 0.24,
    anisotropy: 0.78,
    anisotropyRotation: 0.35,
    clearcoat: 0.34,
    clearcoatRoughness: 0.32,
    bumpScale: 0.007,
    envMapIntensity: 1.2,
  },
  paper: {
    color: '#f7efdf',
    edgeColors: ['#f2e6cf', '#efe0c6', '#f6ecd9', '#ead9ba', '#f4e8d2'],
    roughness: 0.86,
    sheen: 0.35,
    sheenColor: '#fff6e2',
  },
  slots: {},
}

/* ------------------------------------------------------------------ */
/* 程序化皮革：颜色 / 法线 / 凹凸 / 粗糙度                              */
/* ------------------------------------------------------------------ */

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

function makeValueNoise(seed: number) {
  const rand = mulberry32(seed)
  const size = 64
  const grid = new Float32Array(size * size)
  for (let i = 0; i < grid.length; i += 1) grid[i] = rand()
  const at = (x: number, y: number) =>
    grid[((y & (size - 1)) * size) + (x & (size - 1))]
  const smooth = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const v00 = at(xi, yi)
    const v10 = at(xi + 1, yi)
    const v01 = at(xi, yi + 1)
    const v11 = at(xi + 1, yi + 1)
    const u = smooth(xf)
    const v = smooth(yf)
    return (v00 * (1 - u) + v10 * u) * (1 - v) + (v01 * (1 - u) + v11 * u) * v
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

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : value
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ]
}

export interface LeatherMaps {
  colorMap: THREE.CanvasTexture
  normalMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
}

let leatherCache: LeatherMaps | null = null

export function createLeatherMaps(settings: BookVisualSettings): LeatherMaps {
  if (leatherCache) return leatherCache

  const SIZE = 512
  const fbm = makeValueNoise(20261210)
  const rand = mulberry32(441)
  const heights = new Float32Array(SIZE * SIZE)
  const gs = settings.leather.grainScale

  // 1) 高度场：三层噪声 + 随机孔洞
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const nx = x / SIZE
      const ny = y / SIZE
      let h =
        fbm(nx * 22 * gs, ny * 22 * gs) * 0.5 +
        fbm(nx * 74 * gs + 13, ny * 74 * gs + 7) * 0.3 +
        fbm(nx * 190 * gs + 41, ny * 190 * gs + 29) * 0.2
      heights[y * SIZE + x] = h
    }
  }

  // 皮革孔洞
  const pores = Math.round(900 * settings.leather.poreDensity)
  for (let i = 0; i < pores; i += 1) {
    const cx = rand() * SIZE
    const cy = rand() * SIZE
    const rx = 0.6 + rand() * 2.4
    const ry = 0.6 + rand() * 2.4
    const depth = 0.22 + rand() * 0.35
    const x0 = Math.max(0, Math.floor(cx - rx))
    const x1 = Math.min(SIZE - 1, Math.ceil(cx + rx))
    const y0 = Math.max(0, Math.floor(cy - ry))
    const y1 = Math.min(SIZE - 1, Math.ceil(cy + ry))
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dx = (x - cx) / rx
        const dy = (y - cy) / ry
        const d = dx * dx + dy * dy
        if (d < 1) heights[y * SIZE + x] -= depth * (1 - d)
      }
    }
  }

  // 2) 颜色贴图
  const color = makeCanvas(SIZE, SIZE)
  const colorImg = color.ctx.createImageData(SIZE, SIZE)
  const [br, bg, bb] = hexToRgb(settings.leather.color)
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const idx = y * SIZE + x
      const h = heights[idx]
      const p = idx * 4
      // 低频色差 + 高频颗粒 + 孔洞压暗
      const tint = 0.78 + h * 0.5
      const warm = (fbm(x / SIZE * 9 + 4, y / SIZE * 9 + 4) - 0.5) * 14
      colorImg.data[p] = Math.max(0, Math.min(255, br * tint + warm))
      colorImg.data[p + 1] = Math.max(0, Math.min(255, bg * tint + warm * 0.6))
      colorImg.data[p + 2] = Math.max(0, Math.min(255, bb * tint + warm * 0.3))
      colorImg.data[p + 3] = 255
    }
  }
  color.ctx.putImageData(colorImg, 0, 0)

  // 3) 法线贴图（Sobel）
  const normal = makeCanvas(SIZE, SIZE)
  const normalImg = normal.ctx.createImageData(SIZE, SIZE)
  const strength = 2.4
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const xl = heights[y * SIZE + ((x - 1 + SIZE) % SIZE)]
      const xr = heights[y * SIZE + ((x + 1) % SIZE)]
      const yt = heights[((y - 1 + SIZE) % SIZE) * SIZE + x]
      const yb = heights[((y + 1) % SIZE) * SIZE + x]
      let nx = (xl - xr) * strength
      let ny = (yt - yb) * strength
      let nz = 1
      const len = Math.hypot(nx, ny, nz) || 1
      nx /= len
      ny /= len
      nz /= len
      const p = (y * SIZE + x) * 4
      normalImg.data[p] = (nx * 0.5 + 0.5) * 255
      normalImg.data[p + 1] = (ny * 0.5 + 0.5) * 255
      normalImg.data[p + 2] = (nz * 0.5 + 0.5) * 255
      normalImg.data[p + 3] = 255
    }
  }
  normal.ctx.putImageData(normalImg, 0, 0)

  // 4) 凹凸与粗糙度
  const bump = makeCanvas(SIZE, SIZE)
  const bumpImg = bump.ctx.createImageData(SIZE, SIZE)
  const rough = makeCanvas(SIZE, SIZE)
  const roughImg = rough.ctx.createImageData(SIZE, SIZE)
  for (let i = 0; i < heights.length; i += 1) {
    const h = heights[i]
    const v = Math.max(0, Math.min(255, h * 255))
    const p = i * 4
    bumpImg.data[p] = v
    bumpImg.data[p + 1] = v
    bumpImg.data[p + 2] = v
    bumpImg.data[p + 3] = 255
    const r = Math.max(0, Math.min(255, (0.58 + (1 - h) * 0.34) * 255))
    roughImg.data[p] = r
    roughImg.data[p + 1] = r
    roughImg.data[p + 2] = r
    roughImg.data[p + 3] = 255
  }
  bump.ctx.putImageData(bumpImg, 0, 0)
  rough.ctx.putImageData(roughImg, 0, 0)

  const colorMap = new THREE.CanvasTexture(color.canvas)
  colorMap.colorSpace = THREE.SRGBColorSpace
  colorMap.wrapS = THREE.RepeatWrapping
  colorMap.wrapT = THREE.RepeatWrapping
  colorMap.anisotropy = 8

  const normalMap = new THREE.CanvasTexture(normal.canvas)
  normalMap.wrapS = THREE.RepeatWrapping
  normalMap.wrapT = THREE.RepeatWrapping
  normalMap.anisotropy = 8

  const bumpMap = new THREE.CanvasTexture(bump.canvas)
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping

  const roughnessMap = new THREE.CanvasTexture(rough.canvas)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.RepeatWrapping

  leatherCache = { colorMap, normalMap, bumpMap, roughnessMap }
  return leatherCache
}

/* ------------------------------------------------------------------ */
/* 金色烫印：alpha 贴图（边框 + 标题 + 装饰）                            */
/* ------------------------------------------------------------------ */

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

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.translate(x, y)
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

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(length * 0.45, -length * 0.36, length, 0)
  ctx.quadraticCurveTo(length * 0.45, length * 0.36, 0, 0)
  ctx.fill()
  ctx.restore()
}

function drawCornerFlourish(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(sx, sy)
  ctx.lineWidth = 2.2
  // 双弧卷草
  ctx.beginPath()
  ctx.moveTo(8, 96)
  ctx.bezierCurveTo(10, 44, 34, 16, 96, 8)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(24, 112)
  ctx.bezierCurveTo(28, 58, 58, 28, 112, 24)
  ctx.stroke()
  // 内侧小卷
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(38, 40)
  ctx.bezierCurveTo(46, 26, 60, 30, 58, 44)
  ctx.bezierCurveTo(56, 56, 42, 54, 44, 42)
  ctx.stroke()
  drawSparkle(ctx, 30, 30, 8)
  drawLeaf(ctx, 54, 54, 26, Math.PI * 0.25)
  drawLeaf(ctx, 96, 24, 18, Math.PI * 0.1)
  drawLeaf(ctx, 24, 96, 18, Math.PI * 0.5)
  ctx.restore()
}

export interface GoldFoilTextures {
  alpha: THREE.CanvasTexture
}

const goldCache = new Map<string, GoldFoilTextures>()

export function createGoldFoilTextures(
  data: Book3DData,
  { withArtFrame = true }: { withArtFrame?: boolean } = {},
): GoldFoilTextures {
  const key = `${data.title}|${data.subtitle ?? ''}|${data.author ?? ''}|${withArtFrame ? 'frame' : 'plain'}`
  const cached = goldCache.get(key)
  if (cached) return cached
  const W = 1024
  const H = 768
  const { canvas, ctx } = makeCanvas(W, H)
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#ffffff'

  // 三道式复古边框：粗线 + 细线 + 点线
  ctx.lineWidth = 3.2
  roundRect(ctx, 38, 38, W - 76, H - 76, 10)
  ctx.stroke()
  ctx.lineWidth = 1.1
  roundRect(ctx, 58, 58, W - 116, H - 116, 6)
  ctx.stroke()
  ctx.setLineDash([2, 9])
  ctx.lineWidth = 2.2
  roundRect(ctx, 76, 76, W - 152, H - 152, 4)
  ctx.stroke()
  ctx.setLineDash([])

  // 四角对称卷草纹
  drawCornerFlourish(ctx, 52, 52, 1, 1)
  drawCornerFlourish(ctx, W - 52, 52, -1, 1)
  drawCornerFlourish(ctx, 52, H - 52, 1, -1)
  drawCornerFlourish(ctx, W - 52, H - 52, -1, -1)

  // 顶部书系名与分隔花饰
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = '600 21px "Iowan Old Style", Georgia, serif'
  ctx.fillText('W O N D E R L A N D', W / 2, 94)
  ctx.lineWidth = 1.6
  for (const dir of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(W / 2 + dir * 132, 88)
    ctx.lineTo(W / 2 + dir * 44, 88)
    ctx.stroke()
    drawSparkle(ctx, W / 2 + dir * 146, 88, 6)
  }

  // 3:4 封面插画槽的烫金画框：仅在「没有官方封面底图」时绘制。
  // 官方 03-cover 自带金框与纹样，再叠一层会变成双框，故由调用方关闭。
  if (withArtFrame) {
    ctx.lineWidth = 2.4
    roundRect(ctx, 368, 108, 288, 400, 6)
    ctx.stroke()
    ctx.lineWidth = 1
    roundRect(ctx, 376, 116, 272, 384, 4)
    ctx.stroke()
    // 四角小装饰
    for (const [x, y, sx, sy] of [
      [376, 116, 1, 1],
      [648, 116, -1, 1],
      [376, 508, 1, -1],
      [648, 508, -1, -1],
    ] as const) {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(sx, sy)
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(0, 26)
      ctx.lineTo(0, 0)
      ctx.lineTo(26, 0)
      ctx.stroke()
      drawSparkle(ctx, 12, 12, 4)
      ctx.restore()
    }
  }

  // 主标题（书名永远动态绘制，不写死在插画贴图里）
  const title = data.title || 'Wonderland'
  ctx.font = `600 ${title.length > 4 ? 76 : 86}px "Noto Serif CJK SC", "Songti SC", serif`
  ctx.fillText(title, W / 2, 610)

  // 英文副标题
  if (data.subtitle) {
    ctx.font = '500 24px "Iowan Old Style", Georgia, serif'
    ctx.fillText(data.subtitle.toUpperCase(), W / 2, 650)
  }

  // 底部分隔线与落款
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(W / 2 - 128, 672)
  ctx.lineTo(W / 2 + 128, 672)
  ctx.stroke()
  drawSparkle(ctx, W / 2 - 146, 672, 5)
  drawSparkle(ctx, W / 2 + 146, 672, 5)
  ctx.font = '500 18px "Noto Serif CJK SC", serif'
  ctx.fillText(data.author || '立体绘本 · POP-UP EDITION', W / 2, 706)

  const alpha = new THREE.CanvasTexture(canvas)
  alpha.wrapS = THREE.ClampToEdgeWrapping
  alpha.wrapT = THREE.ClampToEdgeWrapping
  alpha.anisotropy = 8
  alpha.needsUpdate = true

  const result = { alpha }
  goldCache.set(key, result)
  return result
}

/* ------------------------------------------------------------------ */
/* 可选贴图槽位：缺资产 / 加载失败时返回 null，调用方回落到程序化材质      */
/* ------------------------------------------------------------------ */

export function useOptionalTexture(
  src: string | undefined,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null)

  useEffect(() => {
    if (!src) {
      setTexture(null)
      return
    }
    let disposed = false
    const loader = new THREE.TextureLoader()
    loader.load(
      src,
      (tex) => {
        if (disposed) {
          tex.dispose()
          return
        }
        tex.colorSpace = colorSpace
        tex.wrapS = THREE.RepeatWrapping
        tex.wrapT = THREE.RepeatWrapping
        tex.anisotropy = 8
        setTexture(tex)
      },
      undefined,
      () => {
        // 缺资产不报错：静默回落到程序化材质
        if (!disposed) setTexture(null)
      },
    )
    return () => {
      disposed = true
    }
  }, [src, colorSpace])

  return texture
}
