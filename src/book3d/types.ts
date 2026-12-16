/**
 * Book3D 公共接口。
 *
 * 这个文件是接入方唯一需要关心的数据契约：书的内容、可按压的文字/图形元素、
 * 以及 Book3D 组件 props。所有内容都由 bookData 驱动，组件内部不写死故事。
 */

import type { CSSProperties } from 'react'

export type PageSide = 'left' | 'right'

/** 书页上可点击的热点元素（坐标为 0..1，相对于当前展示面的左上角）。 */
export interface Book3DElement {
  id: string
  label: string
  /** 0 = 展示面左边，1 = 右边 */
  x: number
  /** 0 = 展示面顶部，1 = 底部 */
  y: number
  /** 宽高同样按页面尺寸归一化，默认 0.26 / 0.13 */
  w?: number
  h?: number
  color?: string
}

export interface Scene3DVec3 {
  x: number
  y: number
  z: number
}

export type Scene3DObjectKind = 'paper-card' | 'character' | 'prop' | 'plant' | 'building'

export interface Scene3DFold {
  hingeAxis: 'x' | 'y' | 'diagonal'
  /** 对象局部坐标里的铰链点（0..1） */
  pivot: { x: number; y: number }
  closedAngle: number
  openAngle: number
  initialState: 'flat' | 'open'
  delayMs: number
  durationMs: number
}

export interface Scene3DObject {
  objectId: string
  kind: Scene3DObjectKind
  /** 归一化页面坐标，原点左上，y 向下，z 向纸面外凸起 */
  position: Scene3DVec3
  rotation: Scene3DVec3
  scale: Scene3DVec3
  size: { w: number; h: number }
  fold: Scene3DFold
  visual: { fill: string; edge: string; opacity: number }
  hitArea: { shape: 'circle'; radius: number } | { shape: 'rect'; w: number; h: number }
  hitPriority: number
  elementId?: string
  interactionId?: string
  animationKey?: string
  audioKey?: string
  castShadow?: boolean
}

export interface Scene3DHotspot {
  hotspotId: string
  objectId: string
  kind: 'element' | 'ambient'
  elementId?: string
  interactionId?: string
  knowledgePointId?: string
  behaviorRef?: string
  animationKey?: string
  audioKey?: string
  hitPriority: number
  enabled: boolean
  cooldownMs: number
}

/** content-v2 中 page.scene3d 的只读运行时结构（标准契约，不为单本书写死）。 */
export interface PageScene3D {
  version: string
  status: 'ready' | 'placeholder'
  locked: boolean
  coordinateSpace?: {
    unit?: string
    origin?: string
    pageAspect?: string
    safeArea?: { x: number; y: number; w: number; h: number }
    zRange?: { min: number; max: number }
  }
  stage: {
    pageSize: { w: number; h: number }
    budget?: { maxVisibleObjects?: number; maxHotspots?: number; maxShadowCasters?: number }
  }
  objects: Scene3DObject[]
  hotspots: Scene3DHotspot[]
}

/** 一页的完整内容。front 是纸的正面，back 是纸的背面。 */
export interface Book3DPageSide {
  title?: string
  subtitle?: string
  body?: string
  /** 诗句拼音（用于跨页前部文字带） */
  pinyin?: string
  /** 英文意译（用于跨页前部文字带） */
  translation?: string
  /** 中文解释（用于跨页前部文字带） */
  explanation?: string
  /** 页脚页码文本，例如 "12" */
  pageNumber?: string | number
  /** 强调色，默认取 bookData.accentColor */
  accent?: string
  elements?: Book3DElement[]
  /** 可选 3D 纸艺场景；引擎只按标准结构渲染，缺失时自动跳过 */
  scene3d?: PageScene3D
  /** 可选页面插画贴图（资产槽位）；缺失时走程序化纸张 */
  artSrc?: string
  pageId?: string
}

/** 一张纸（leaf）：正面 + 背面。书页数量 = sheets.length。 */
export interface Book3DSheet {
  id: string
  front: Book3DPageSide
  back: Book3DPageSide
}

export interface Book3DData {
  title: string
  subtitle?: string
  author?: string
  /** 封面硬壳主色 */
  coverColor?: string
  /** 烫金/装饰强调色 */
  accentColor?: string
  /** 环衬：封面内侧 */
  insideFrontCover?: Book3DPageSide
  /** 环衬：封底内侧 */
  insideBackCover?: Book3DPageSide
  sheets: Book3DSheet[]
}

export interface Book3DProps {
  bookData: Book3DData
  /**
   * 已翻到左侧的纸张数量，范围 0..sheets.length。
   * 0 表示所有纸都在右侧（显示 sheets[0].front）；sheets.length 表示全部翻完。
   */
  currentPage: number
  onPageChange?: (page: number, direction: 'next' | 'prev') => void
  onElementClick?: (elementId: string, pageIndex: number, side: PageSide) => void
  onHotspotActivate?: (hotspot: Scene3DHotspot, pageIndex: number, side: PageSide) => void
  onBookOpen?: () => void
  onBookClose?: () => void
  className?: string
  style?: CSSProperties
  /** 可选：强制 2D 降级（用于无 WebGL 环境或自动化验证） */
  force2D?: boolean
  /** 宿主可选的相机预设；引擎不绑定具体书目 */
  cameraPreset?: 'default' | 'low' | 'wide'
}
