/**
 * 四张官方美术资产的单一来源（public/assets/wonderland/，原文可下载，
 * 已在 ASSET-STATUS.json 记录 SHA-256 与尺寸）。
 *
 * 只描述“图在哪、多大、壁龛在哪”，不包含任何渲染实现，
 * DOM 底图（ArtBackdrop）与 WebGL（CategoryShelf / Book / ReadingRoom）共用同一份数据，
 * 保证 2D 底图与 3D 物件在同一套屏幕坐标里对齐。
 */

/** Vite base 已固定为 `/wonderland/`，public 资源必须带上同一前缀才能在 Pages 正确命中。 */
const ART_DIR = `${import.meta.env.BASE_URL}assets/wonderland/`

export interface ArtImage {
  /** 可直接用于 <img src> 与 TextureLoader 的运行期 URL */
  src: string
  width: number
  height: number
  sha256: string
}

/** 01-shelf：分类书架高清背景。壁龛像素坐标由逐像素扫描得到（见 DELIVERY-V8.md）。 */
export const SHELF_ART = {
  src: `${ART_DIR}01-shelf.png`,
  width: 1672,
  height: 941,
  sha256: 'c3deba9704f5a8addf9b764b2bae2dcdccf4454936ea2c554254c975d4e936ab',
  /** 中央空壁龛的内沿与层板上沿（单位：图片像素，左上为原点） */
  niche: {
    left: 170,
    right: 1398,
    top: 352,
    /** 书应该站立的层板上表面线：图片里那条高亮木板的顶边 */
    boardY: 612,
  },
} satisfies ArtImage & { niche: { left: number; right: number; top: number; boardY: number } }

/** 02-desk：阅读桌环境。桌面消失点在画面中偏左上方，主光来自右上黄铜灯。 */
export const DESK_ART: ArtImage = {
  src: `${ART_DIR}02-desk.png`,
  width: 1672,
  height: 941,
  sha256: 'ad7be565bf345aadd5c6e6a3291f9725e962a15bb7d9d013aac85f8b418690d6',
}

/** 03-cover：墨绿皮革烫金封面，严格 3:4，图中没有任何文字。 */
export const COVER_ART: ArtImage = {
  src: `${ART_DIR}03-cover.png`,
  width: 1086,
  height: 1448,
  sha256: '405e60d46bdfe645cad9a8183a58b8050f0d4328cb35a3104981b1f32cf291fc',
}

/**
 * 04-poetry-reference：仅作构图/光影参照，**不进入任何纹理槽位**。
 * 保留常量只为文档与校验脚本能核对尺寸与哈希，代码里不允许 load 它。
 */
export const POETRY_REFERENCE_ART: ArtImage = {
  src: `${ART_DIR}04-poetry-reference.png`,
  width: 1672,
  height: 941,
  sha256: '894c348f7159b5a505a44150d4db55a390b3ff863ced17f0f832c7498cefcc07',
}

/** 与 CSS object-fit: cover 完全一致的适配计算（用于把图片像素映射到屏幕）。 */
export function coverFit(
  viewportW: number,
  viewportH: number,
  imageW: number,
  imageH: number,
) {
  const scale = Math.max(viewportW / imageW, viewportH / imageH)
  const drawW = imageW * scale
  const drawH = imageH * scale
  return {
    scale,
    drawW,
    drawH,
    offsetX: (viewportW - drawW) / 2,
    offsetY: (viewportH - drawH) / 2,
  }
}

/** 与 CSS object-fit: contain 一致的适配计算。 */
export function containFit(
  viewportW: number,
  viewportH: number,
  imageW: number,
  imageH: number,
) {
  const scale = Math.min(viewportW / imageW, viewportH / imageH)
  const drawW = imageW * scale
  const drawH = imageH * scale
  return {
    scale,
    drawW,
    drawH,
    offsetX: (viewportW - drawW) / 2,
    offsetY: (viewportH - drawH) / 2,
  }
}

/**
 * 竖屏（宽高比 < 0.85）时把书架底图整体上移，让壁龛避开底部抽屉面板。
 * DOM 里对应 `@media (max-aspect-ratio: 85/100) { transform: translateY(-17%) }`，
 * 两边必须用同一个数值，否则 3D 书会和底图壁龛错位。
 */
export const PORTRAIT_SHELF_LIFT = -0.17

export function isPortraitViewport(viewportW: number, viewportH: number) {
  return viewportW / Math.max(1, viewportH) < 0.85
}

/** 书架底图的最终屏幕映射（cover + 竖屏上移），DOM 与 WebGL 共用。 */
export function shelfArtFit(viewportW: number, viewportH: number) {
  const fit = coverFit(viewportW, viewportH, SHELF_ART.width, SHELF_ART.height)
  if (!isPortraitViewport(viewportW, viewportH)) return fit
  return { ...fit, offsetY: fit.offsetY + PORTRAIT_SHELF_LIFT * viewportH }
}
