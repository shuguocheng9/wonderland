import * as THREE from 'three'

interface CoverTextureInput {
  title: string
  category: string
  glyph: string
  base: string
  deep: string
  ink: string
}

const cache = new Map<string, THREE.CanvasTexture>()

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')
  return { canvas, ctx }
}

function fitTitle(ctx: CanvasRenderingContext2D, title: string, maxWidth: number, maxLines: number) {
  const lines: string[] = []
  let current = ''
  for (const char of title) {
    const next = current + char
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current)
      current = char
      if (lines.length >= maxLines - 1) break
    } else {
      current = next
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines
}

export function createCoverTexture(input: CoverTextureInput): THREE.CanvasTexture {
  const key = `cover:${input.title}:${input.base}`
  const cached = cache.get(key)
  if (cached) return cached

  const { canvas, ctx } = createCanvas(512, 720)
  const gradient = ctx.createLinearGradient(0, 0, 280, 720)
  gradient.addColorStop(0, input.base)
  gradient.addColorStop(0.55, input.deep)
  gradient.addColorStop(1, '#080b14')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 512, 720)

  // 星尘
  let seed = 7
  for (let i = 0; i < 90; i += 1) {
    seed = (seed * 9301 + 49297) % 233280
    const x = (seed / 233280) * 512
    seed = (seed * 9301 + 49297) % 233280
    const y = (seed / 233280) * 720
    const r = i % 7 === 0 ? 2.2 : 0.9
    ctx.globalAlpha = 0.25 + (i % 5) * 0.12
    ctx.fillStyle = input.ink
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // 金色双框
  ctx.strokeStyle = '#c9a468'
  ctx.lineWidth = 5
  ctx.strokeRect(26, 26, 460, 668)
  ctx.lineWidth = 1.5
  ctx.globalAlpha = 0.65
  ctx.strokeRect(40, 40, 432, 640)
  ctx.globalAlpha = 1

  // 顶部装饰
  ctx.fillStyle = '#c9a468'
  ctx.beginPath()
  ctx.arc(256, 84, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = '600 22px "Palatino Linotype", "Songti SC", serif'
  ctx.fillStyle = '#e8d3aa'
  ctx.textAlign = 'center'
  ctx.fillText(`· ${input.category} ·`, 256, 126)

  // 大字符水印
  ctx.save()
  ctx.globalAlpha = 0.14
  ctx.fillStyle = input.ink
  ctx.font = '700 330px "Songti SC", "Noto Serif SC", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(input.glyph, 256, 350)
  ctx.restore()

  // 标题
  const titleSize = input.title.length > 10 ? 40 : input.title.length > 7 ? 48 : 58
  ctx.font = `700 ${titleSize}px "Songti SC", "Noto Serif SC", "Microsoft YaHei", serif`
  ctx.fillStyle = input.ink
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lines = fitTitle(ctx, input.title, 360, 2)
  lines.forEach((line, index) => {
    ctx.fillText(line, 256, 498 + index * (titleSize + 12))
  })

  // 底部魔法星
  ctx.fillStyle = '#e8c07c'
  drawStar(ctx, 256, 638, 18, 7)
  ctx.globalAlpha = 0.75
  drawStar(ctx, 196, 638, 9, 4)
  drawStar(ctx, 316, 638, 9, 4)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  cache.set(key, texture)
  return texture
}

export function createPlaqueTexture(input: {
  title: string
  subtitle: string
  accent: string
  glow: string
}): THREE.CanvasTexture {
  const key = `plaque:${input.title}:${input.accent}`
  const cached = cache.get(key)
  if (cached) return cached

  const { canvas, ctx } = createCanvas(640, 208)
  // 墨绿皮革底 + 香槟金压线：与书本封面同一套复古语言
  const gradient = ctx.createLinearGradient(0, 0, 0, 208)
  gradient.addColorStop(0, '#2e4636')
  gradient.addColorStop(0.55, '#243a2c')
  gradient.addColorStop(1, '#1a2c21')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 640, 208)

  // 皮革颗粒
  let grain = 31
  for (let i = 0; i < 900; i += 1) {
    grain = (grain * 1103515245 + 12345) % 2147483648
    const x = (grain / 2147483648) * 640
    grain = (grain * 1103515245 + 12345) % 2147483648
    const y = (grain / 2147483648) * 208
    ctx.fillStyle = i % 2 ? 'rgba(255,244,220,0.03)' : 'rgba(0,0,0,0.045)'
    ctx.fillRect(x, y, 1.4, 1.2)
  }

  ctx.strokeStyle = '#c9a468'
  ctx.lineWidth = 5
  ctx.strokeRect(10, 10, 620, 188)
  ctx.strokeStyle = input.accent
  ctx.globalAlpha = 0.7
  ctx.lineWidth = 1.6
  ctx.strokeRect(22, 22, 596, 164)
  ctx.globalAlpha = 1

  // 左右小菱形铆钉
  for (const x of [40, 600]) {
    ctx.fillStyle = '#d9bd85'
    ctx.beginPath()
    ctx.moveTo(x, 96)
    ctx.lineTo(x + 9, 104)
    ctx.lineTo(x, 112)
    ctx.lineTo(x - 9, 104)
    ctx.closePath()
    ctx.fill()
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 62px "Songti SC", "Noto Serif SC", "Microsoft YaHei", serif'
  ctx.fillStyle = '#f6ecd6'
  ctx.fillText(input.title, 320, 82)

  ctx.font = '600 30px "Palatino Linotype", "Songti SC", serif'
  ctx.fillStyle = '#e3c88f'
  ctx.fillText(input.subtitle.toUpperCase(), 320, 142)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  cache.set(key, texture)
  return texture
}

/** 从拱窗斜射入馆的暖光柱贴图：竖直方向衰减 + 左右柔边。 */
export function createLightShaftTexture(): THREE.CanvasTexture {
  const W = 128
  const H = 512
  const { canvas, ctx } = createCanvas(W, H)

  const vertical = ctx.createLinearGradient(0, 0, 0, H)
  vertical.addColorStop(0, 'rgba(255,255,255,0.95)')
  vertical.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  vertical.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = vertical
  ctx.fillRect(0, 0, W, H)

  // 左右柔边：用 destination-in 再做一层水平遮罩
  const horizontal = ctx.createLinearGradient(0, 0, W, 0)
  horizontal.addColorStop(0, 'rgba(0,0,0,0)')
  horizontal.addColorStop(0.28, 'rgba(0,0,0,1)')
  horizontal.addColorStop(0.72, 'rgba(0,0,0,1)')
  horizontal.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = horizontal
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'source-over'

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number) {
  ctx.beginPath()
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
}
