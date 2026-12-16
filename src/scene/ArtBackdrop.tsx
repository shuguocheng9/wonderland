import { DESK_ART, SHELF_ART } from '../content/art-assets'
import type { Phase } from '../flow/flow-store'

/**
 * 官方美术底图层（DOM，位于 WebGL 画布之下）。
 *
 *  - 分类页：01-shelf 作为高清环境底图，替换原来的程序化书架墙面；
 *    中央壁龛是空的，3D 绘本由 CategoryShelf 按同一套屏幕坐标叠在里面。
 *  - 阅读页：02-desk 作为环境底图，WebGL 画布保持透明（alpha: true）叠在其上，
 *    书本、阴影、纸艺都在图片之上，肉眼看不到矩形贴片的边。
 *
 * 两张图常驻挂载（仅切换 opacity），这样在进分类页之前就已经下载完成，
 * 不会出现“底图晚到、书架突然换脸”的跳变。
 */
export function ArtBackdrop({ phase, readingEnv }: { phase: Phase; readingEnv: boolean }) {
  const shelfOn =
    !readingEnv && (phase === 'CATEGORY' || phase === 'BOOK_SELECTED')

  return (
    <div className="art-backdrop" aria-hidden="true">
      <div className={`art-layer art-layer--shelf${shelfOn ? ' is-on' : ''}`}>
        <img className="art-img art-img--cover" src={SHELF_ART.src} alt="" decoding="async" />
      </div>

      <div className={`art-layer art-layer--desk${readingEnv ? ' is-on' : ''}`}>
        {/* 铺满用的柔焦同图：保证非 16:9 视口两侧不是死黑，同时不裁切主图 */}
        <img className="art-img art-img--desk-fill" src={DESK_ART.src} alt="" decoding="async" />
        {/* 主图：contain，桌面、台灯、背景建筑全部完整可见（不裁切） */}
        <img className="art-img art-img--desk-main" src={DESK_ART.src} alt="" decoding="async" />
      </div>
    </div>
  )
}
