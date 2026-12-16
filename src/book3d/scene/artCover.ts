import * as THREE from 'three'
import { COVER_ART } from '../../content/art-assets'

/**
 * 03-cover.png → 3D 书封面的「基础颜色贴图」。
 *
 * 贴图本身是严格 3:4（1086×1448），而这本书的硬封面是 1.28×0.92（≈1.39:1）的横开本。
 * 直接把 3:4 拉伸到 1.39:1 会把烫金星纹压成椭圆，属于“失真贴图”，所以这里做的是
 * **保比例的材质重组**，而不是拉伸：
 *   1. 从原图取一块纯净的墨绿皮革（避开金框/角花），镜像平铺成 1.39:1 的封面底色
 *      —— 皮革的色相、颗粒、金粉全部来自原图，没有被重绘或调色过度；
 *   2. 原图中央的「金月 + 铃兰」烫金纹样按原始比例裁出，用径向羽化叠回封面中部；
 *   3. 加一层极轻的暖色聚光与暗角，让平面封面在 3D 里有受光体积。
 * 书名/作者不在贴图里：仍由 createGoldFoilTextures 的 CanvasTexture 动态绘制，
 * 皮革法线/粗糙/凹凸与金属烫金材质也保持原实现。
 */

const COVER_ASPECT = 1.28 / 0.92
const TEX_W = 1280
const TEX_H = Math.round(TEX_W / COVER_ASPECT)

/** 原图里的纯净皮革取样框（不含金框、角花与中央纹样）。 */
const LEATHER_SRC = { x: 150, y: 120, w: 640, h: 460 }
/** 原图里的中央烫金纹样（金月 + 铃兰），按 3:4 原比例保留。 */
const MOTIF_SRC = { x: 330, y: 690, w: 420, h: 440 }

let cached: THREE.CanvasTexture | null = null
let cachedSource: CanvasImageSource | null = null

export function createArtCoverTexture(image: CanvasImageSource): THREE.CanvasTexture | null {
  if (cached && cachedSource === image) return cached
  const canvas = document.createElement('canvas')
  canvas.width = TEX_W
  canvas.height = TEX_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // 1) 镜像平铺皮革：边缘互为镜像，看不出接缝
  const tileW = 640
  const tileH = 460
  const cols = Math.ceil(TEX_W / tileW)
  const rows = Math.ceil(TEX_H / tileH)
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      ctx.save()
      ctx.translate(col * tileW + (col % 2 ? tileW : 0), row * tileH + (row % 2 ? tileH : 0))
      ctx.scale(col % 2 ? -1 : 1, row % 2 ? -1 : 1)
      ctx.drawImage(
        image,
        LEATHER_SRC.x,
        LEATHER_SRC.y,
        LEATHER_SRC.w,
        LEATHER_SRC.h,
        0,
        0,
        tileW,
        tileH,
      )
      ctx.restore()
    }
  }

  // 2) 受光：右上暖、左下压暗，和阅读态的主光方向一致
  const key = ctx.createRadialGradient(
    TEX_W * 0.66,
    TEX_H * 0.18,
    TEX_W * 0.04,
    TEX_W * 0.5,
    TEX_H * 0.5,
    TEX_W * 0.78,
  )
  key.addColorStop(0, 'rgba(255,214,150,0.16)')
  key.addColorStop(0.45, 'rgba(255,198,128,0.05)')
  key.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = key
  ctx.fillRect(0, 0, TEX_W, TEX_H)

  const vignette = ctx.createRadialGradient(
    TEX_W / 2,
    TEX_H / 2,
    TEX_W * 0.22,
    TEX_W / 2,
    TEX_H / 2,
    TEX_W * 0.72,
  )
  vignette.addColorStop(0, 'rgba(0,0,0,0)')
  vignette.addColorStop(1, 'rgba(0,0,0,0.34)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, TEX_W, TEX_H)

  // 3) 中央烫金纹样：原比例裁切 + 径向羽化，边缘融进同一块皮革
  const motif = document.createElement('canvas')
  motif.width = MOTIF_SRC.w
  motif.height = MOTIF_SRC.h
  const mctx = motif.getContext('2d')
  if (mctx) {
    mctx.drawImage(
      image,
      MOTIF_SRC.x,
      MOTIF_SRC.y,
      MOTIF_SRC.w,
      MOTIF_SRC.h,
      0,
      0,
      MOTIF_SRC.w,
      MOTIF_SRC.h,
    )
    const feather = mctx.createRadialGradient(
      MOTIF_SRC.w / 2,
      MOTIF_SRC.h / 2,
      MOTIF_SRC.w * 0.14,
      MOTIF_SRC.w / 2,
      MOTIF_SRC.h / 2,
      MOTIF_SRC.w * 0.56,
    )
    feather.addColorStop(0, 'rgba(0,0,0,1)')
    feather.addColorStop(0.66, 'rgba(0,0,0,1)')
    feather.addColorStop(1, 'rgba(0,0,0,0)')
    mctx.globalCompositeOperation = 'destination-in'
    mctx.fillStyle = feather
    mctx.fillRect(0, 0, MOTIF_SRC.w, MOTIF_SRC.h)

    const motifH = TEX_H * 0.47
    const motifW = (motifH * MOTIF_SRC.w) / MOTIF_SRC.h
    ctx.drawImage(
      motif,
      (TEX_W - motifW) / 2,
      TEX_H * 0.46 - motifH / 2,
      motifW,
      motifH,
    )
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.needsUpdate = true
  cached = texture
  cachedSource = image
  return texture
}

export const COVER_ART_SOURCE = COVER_ART
