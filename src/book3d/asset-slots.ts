import { useEffect, useState } from 'react'
import * as THREE from 'three'

/**
 * v5 预留资产槽位（本轮无美术参考图，全部留空 → 程序化占位）。
 *
 * 替换方式（不改组件、不硬编码路径）：
 *   1) 把图片放进 `public/assets/v5/…`；
 *   2) 只改本文件的 URL 常量；
 *   3) 缺图 / 404 / 解码失败时自动回落到占位渲染，不抛错。
 *
 * 也可以在运行时（验收/预览）注入：
 *   window.__wonderlandAssetSlots = { coverArt: '/assets/v5/cover.png' }
 *
 * 槽位约定：
 *   - coverArt   3:4 竖版封面插画；书名/作者由 CanvasTexture 动态绘制，禁止写进图里。
 *   - readingDesk 阅读桌环境底图（桌面材质）；缺图时用程序化木纹/亚麻桌面。
 *   - bookshelf  书架环境底图（分类书架背景）；缺图时沿用既有 3D 图书馆。
 */
export type AssetSlotKey = 'coverArt' | 'readingDesk' | 'bookshelf'

export const BOOK_ASSET_SLOTS: Record<AssetSlotKey, string> = {
  coverArt: '',
  readingDesk: '',
  bookshelf: '',
}

export function getAssetSlotUrl(key: AssetSlotKey): string {
  if (typeof window !== 'undefined') {
    const override = (
      window as unknown as { __wonderlandAssetSlots?: Partial<Record<AssetSlotKey, string>> }
    ).__wonderlandAssetSlots?.[key]
    if (typeof override === 'string') return override
  }
  return BOOK_ASSET_SLOTS[key]
}

interface SlotTextureOptions {
  colorSpace?: THREE.ColorSpace
  wrap?: THREE.Wrapping
  anisotropy?: number
}

/** 读取槽位贴图；槽位为空或加载失败时返回 null（调用方回落占位渲染）。 */
export function useAssetTexture(
  key: AssetSlotKey,
  { colorSpace = THREE.SRGBColorSpace, wrap = THREE.ClampToEdgeWrapping, anisotropy = 8 }: SlotTextureOptions = {},
) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null)
  const url = getAssetSlotUrl(key)

  useEffect(() => {
    if (!url) {
      setTexture(null)
      return
    }
    let disposed = false
    const loader = new THREE.TextureLoader()
    loader.load(
      url,
      (tex) => {
        if (disposed) {
          tex.dispose()
          return
        }
        tex.colorSpace = colorSpace
        tex.wrapS = wrap
        tex.wrapT = wrap
        tex.anisotropy = anisotropy
        setTexture(tex)
      },
      undefined,
      () => {
        // 缺图不报错：静默回落
        if (!disposed) setTexture(null)
      },
    )
    return () => {
      disposed = true
    }
  }, [url, colorSpace, wrap, anisotropy])

  return texture
}
