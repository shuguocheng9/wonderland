import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { COVER_ART, DESK_ART, SHELF_ART } from '../content/art-assets'

/**
 * 美术资产槽位（v8：四张官方图已真实到位）。
 *
 *   - coverArt    03-cover.png 3:4 墨绿皮革烫金封面 → 封面基础颜色贴图；
 *                 书名/作者仍由 CanvasTexture 动态绘制，禁止写进图里。
 *   - readingDesk 02-desk.png 阅读桌环境底图 → 阅读态 DOM 底图 + 3D 阴影接收平面；
 *   - bookshelf   01-shelf.png 分类书架高清背景 → 分类页 DOM 底图 + 壁龛像素对齐。
 *
 * 路径统一走 `import.meta.env.BASE_URL`（GitHub Pages 的 `/wonderland/` 前缀），
 * 任何槽位缺图 / 404 / 解码失败都会自动回落到程序化材质，不抛错。
 * 运行时仍可覆盖（验收用）：window.__wonderlandAssetSlots = { coverArt: '...' }
 */
export type AssetSlotKey = 'coverArt' | 'readingDesk' | 'bookshelf'

export const BOOK_ASSET_SLOTS: Record<AssetSlotKey, string> = {
  coverArt: COVER_ART.src,
  readingDesk: DESK_ART.src,
  bookshelf: SHELF_ART.src,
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
