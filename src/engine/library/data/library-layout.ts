import type { CategoryId, Vec3, WorldTransform } from '../../contracts'

/** 图书馆固定尺度（米）。 */
export const ROOM = {
  width: 17,
  depth: 19,
  height: 8.6,
  backZ: -8.2,
  sideX: 8.5,
  floorY: 0,
} as const

export interface CameraPose {
  position: Vec3
  target: Vec3
  fov: number
}

export interface ShelfLayout {
  categoryId: CategoryId
  order: number
  /** 书架中心点。 */
  position: Vec3
  width: number
  height: number
  depth: number
  yaw: number
  accent: string
  glow: string
  /** 精装绘本在书架上的局部槽位。 */
  slotLocalPosition: Vec3
  slotLocalRotation: Vec3
  /** 浮起后停在镜头前的世界位姿。 */
  stagePosition: Vec3
  stageRotation: Vec3
  stageScale: number
  /** 分类机位 & 绘本机位。 */
  categoryPose: CameraPose
  bookPose: CameraPose
}

export const SHELF_WIDTH = 3.3
export const SHELF_HEIGHT = 5.0
export const SHELF_DEPTH = 0.78
export const SHELF_Z = -7.35

const SHELF_X = [-5.55, -1.85, 1.85, 5.55] as const

export const SHELF_LAYOUTS: ShelfLayout[] = [
  { categoryId: 'poetry', order: 1, x: SHELF_X[0], accent: '#a8c4d4', glow: '#e8e0c8' },
  { categoryId: 'math', order: 2, x: SHELF_X[1], accent: '#e2b471', glow: '#ffe3b4' },
  { categoryId: 'language', order: 3, x: SHELF_X[2], accent: '#cf9a82', glow: '#f3d6bf' },
  { categoryId: 'safety', order: 4, x: SHELF_X[3], accent: '#93bfa4', glow: '#d9f0dd' },
].map((item) => {
  const slotLocalPosition: Vec3 = [0, 2.55, 0.5]
  const stagePosition: Vec3 = [item.x, 3.0, -4.35]
  return {
    categoryId: item.categoryId,
    order: item.order,
    position: [item.x, 0, SHELF_Z],
    width: SHELF_WIDTH,
    height: SHELF_HEIGHT,
    depth: SHELF_DEPTH,
    yaw: 0,
    accent: item.accent,
    glow: item.glow,
    slotLocalPosition,
    slotLocalRotation: [0.015, 0.02, 0.025],
    stagePosition,
    stageRotation: [0.02, 0.16, -0.012],
    stageScale: 1.6,
    categoryPose: {
      // 后退并抬高：书架、分区铭牌与上方徽记同时入画
      position: [item.x, 3.95, 1.85],
      target: [item.x, 3.8, SHELF_Z],
      fov: 54,
    },
    bookPose: {
      position: [item.x, 3.18, -0.92],
      target: [stagePosition[0], stagePosition[1], stagePosition[2]],
      fov: 40,
    },
  }
})

export const OVERVIEW_POSE: CameraPose = {
  // 抬高后撤：把穹顶、高侧拱窗、四座书架与旋转楼梯一起收进画面
  position: [0, 4.9, 10.8],
  target: [0, 3.9, -6.4],
  fov: 56,
}

/** 进入时的远景机位，缓慢推进到 OVERVIEW_POSE。 */
export const INTRO_POSE: CameraPose = {
  position: [0, 5.9, 19.5],
  target: [0, 2.55, -6.4],
  fov: 48,
}

export const INTRO_DURATION_MS = 2600
export const CATEGORY_MOVE_MS = 1000
export const BOOK_MOVE_MS = 1200
/** 书本浮起完成到挂载 BookEngine 占位的统一定时；与 HeroBook 的插值时长一致。 */
export const BOOK_PRESENTATION_MS = BOOK_MOVE_MS

export function getShelf(categoryId: CategoryId | null | undefined): ShelfLayout | undefined {
  if (!categoryId) return undefined
  return SHELF_LAYOUTS.find((shelf) => shelf.categoryId === categoryId)
}

export function getShelfPose(categoryId: CategoryId | null | undefined): CameraPose {
  const shelf = getShelf(categoryId)
  return shelf ? shelf.categoryPose : OVERVIEW_POSE
}

export function getBookPose(categoryId: CategoryId | null | undefined): CameraPose {
  const shelf = getShelf(categoryId)
  return shelf ? shelf.bookPose : OVERVIEW_POSE
}

/** 书架槽位在世界坐标中的位姿（BookEngine 的 introFrom 来源）。 */
export function getBookSlotTransform(shelf: ShelfLayout): WorldTransform {
  return {
    position: [
      shelf.position[0] + shelf.slotLocalPosition[0],
      shelf.slotLocalPosition[1],
      shelf.position[2] + shelf.slotLocalPosition[2],
    ],
    rotation: shelf.slotLocalRotation,
    scale: [1, 1, 1],
  }
}

/** 已浮起、位于画面中央时的世界位姿。 */
export function getBookStageTransform(shelf: ShelfLayout): WorldTransform {
  return {
    position: shelf.stagePosition,
    rotation: shelf.stageRotation,
    scale: [shelf.stageScale, shelf.stageScale, shelf.stageScale],
  }
}

export interface FloatingBookSpec {
  position: Vec3
  rotation: Vec3
  scale: number
  color: string
  speed: number
  phase: number
}

const FLOATING_COLORS = [
  '#8a6a3f',
  '#3f5a46',
  '#7d3f34',
  '#c9a468',
]

/**
 * 只保留 4 本“刚被归架”的书悬在穹顶下方的暖光里，作为空间点缀；
 * 主角交还给书架、拱窗与阅读区。
 */
export const FLOATING_BOOKS: FloatingBookSpec[] = Array.from({ length: 4 }, (_, index) => {
  const angle = (index / 4) * Math.PI * 2 + 0.5
  const radius = 2.5 + (index % 2) * 0.5
  return {
    position: [
      Math.cos(angle) * radius,
      5.5 + (index % 2) * 0.35,
      -3.4 + Math.sin(angle) * radius * 0.5,
    ],
    rotation: [0.14 + (index % 3) * 0.08, angle + Math.PI / 2, 0.08 + (index % 4) * 0.04],
    scale: 0.42 + (index % 3) * 0.05,
    color: FLOATING_COLORS[index % FLOATING_COLORS.length],
    speed: 0.24 + (index % 3) * 0.05,
    phase: index * 1.37,
  }
})

export interface StarSpec {
  position: Vec3
  scale: number
  color: string
  phase: number
}

export const STARS: StarSpec[] = Array.from({ length: 8 }, (_, index) => {
  const angle = (index / 8) * Math.PI * 2 + 0.4
  const radius = 3.2 + ((index * 13) % 36) / 10
  return {
    position: [
      Math.cos(angle) * radius,
      6.4 + ((index * 29) % 16) / 10,
      -7.8 + Math.sin(angle) * radius * 0.4,
    ],
    scale: 0.06 + ((index * 7) % 6) / 100,
    color: index % 2 === 0 ? '#ffe7b8' : '#f0dcc0',
    phase: index * 0.9,
  }
})

export interface WoodPartSpec {
  position: Vec3
  size: Vec3
  color: string
  rotation?: Vec3
}

/** 复古图书馆木作：暖胡桃木框 + 墨绿背板 + 香槟金压条。 */
export const WOOD_COLORS = {
  frame: '#6a4a30',
  frameDark: '#4a3121',
  shelf: '#7a5537',
  panel: '#2c4236',
  trim: '#cbaa72',
} as const

const wood: WoodPartSpec[] = []

for (const shelf of SHELF_LAYOUTS) {
  const [sx, , sz] = shelf.position
  const w = shelf.width
  const h = shelf.height
  const d = shelf.depth
  const frontZ = sz + d / 2

  // 背板与两侧立柱
  wood.push({ position: [sx, h / 2 + 0.15, sz - d / 2 + 0.04], size: [w - 0.12, h, 0.08], color: WOOD_COLORS.panel })
  wood.push({ position: [sx - w / 2 + 0.06, h / 2 + 0.15, sz], size: [0.12, h + 0.1, d], color: WOOD_COLORS.frame })
  wood.push({ position: [sx + w / 2 - 0.06, h / 2 + 0.15, sz], size: [0.12, h + 0.1, d], color: WOOD_COLORS.frame })
  wood.push({ position: [sx, h + 0.2, sz], size: [w + 0.2, 0.14, d + 0.06], color: WOOD_COLORS.frameDark })
  // 四层隔板
  for (const y of [0.35, 1.8, 3.3, 4.8]) {
    wood.push({ position: [sx, y, sz + 0.02], size: [w, 0.1, d], color: WOOD_COLORS.shelf })
  }
  // 金色装饰条
  wood.push({ position: [sx, 0.16, frontZ], size: [w + 0.16, 0.07, 0.06], color: WOOD_COLORS.trim })
  wood.push({ position: [sx, 4.96, frontZ], size: [w + 0.16, 0.05, 0.05], color: WOOD_COLORS.trim })
  // 拱形壁龛的侧柱
  wood.push({ position: [sx - 1.78, 6.0, sz - 0.15], size: [0.1, 2.4, 0.12], color: WOOD_COLORS.frameDark })
  wood.push({ position: [sx + 1.78, 6.0, sz - 0.15], size: [0.1, 2.4, 0.12], color: WOOD_COLORS.frameDark })
}

// 侧墙三类装饰书架（只有剪影与层板，提供纵深）
for (const side of [-1, 1] as const) {
  for (const z of [-4.6, 0.2, 4.2]) {
    const x = side * (ROOM.sideX - 0.48)
    wood.push({ position: [x, 2.5, z], size: [0.1, 4.6, 2.5], color: WOOD_COLORS.panel })
    for (const y of [0.5, 1.6, 2.7, 3.8, 4.75]) {
      wood.push({ position: [x - side * 0.22, y, z], size: [0.52, 0.08, 2.36], color: WOOD_COLORS.shelf })
    }
    wood.push({ position: [x - side * 0.48, 2.5, z - 1.28], size: [0.08, 4.8, 0.08], color: WOOD_COLORS.frameDark })
    wood.push({ position: [x - side * 0.48, 2.5, z + 1.28], size: [0.08, 4.8, 0.08], color: WOOD_COLORS.frameDark })
  }
}

export const WOOD_PARTS: WoodPartSpec[] = wood

export interface DecorBookSpec {
  position: Vec3
  rotation: Vec3
  size: Vec3
  color: string
}

/** 装饰书只用复古印刷色：墨绿、酒红、芥末、牛皮、藏青、橄榄。 */
const DECOR_COLORS = [
  '#3c5a48',
  '#7d3f34',
  '#b08a45',
  '#c2a276',
  '#2f4256',
  '#6b6a3a',
  '#8a5a3a',
  '#40543f',
  '#9c4b3b',
  '#bda37a',
  '#334b42',
  '#8f7a45',
]

function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

const decor: DecorBookSpec[] = []

for (const shelf of SHELF_LAYOUTS) {
  const [sx, , sz] = shelf.position
  const frontZ = sz + 0.3
  let seed = shelf.order * 41
  // 三个正常隔间；中间隔间中央给 hero 书留出空位
  for (const [rowIndex, y] of [0.49, 1.94, 3.44].entries()) {
    let cursor = sx - shelf.width / 2 + 0.2
    const rightLimit = sx + shelf.width / 2 - 0.2
    while (cursor < rightLimit - 0.1) {
      const bookWidth = 0.1 + seeded(seed++) * 0.085
      const gap = 0.012 + seeded(seed++) * 0.02
      if (rowIndex === 1 && cursor > sx - 0.52 && cursor < sx + 0.52) {
        cursor = sx + 0.52
        continue
      }
      const bookHeight = 0.52 + seeded(seed++) * 0.52
      const bookDepth = 0.26 + seeded(seed++) * 0.08
      decor.push({
        position: [cursor + bookWidth / 2, y + bookHeight / 2, frontZ],
        rotation: [0, 0, (seeded(seed++) - 0.5) * 0.03],
        size: [bookWidth, bookHeight, bookDepth],
        color: DECOR_COLORS[Math.floor(seeded(seed++) * DECOR_COLORS.length) % DECOR_COLORS.length],
      })
      cursor += bookWidth + gap
    }
  }
}

// 侧墙书架里的书
for (const side of [-1, 1] as const) {
  for (const z of [-4.6, 0.2, 4.2]) {
    let seed = side * 13 + z * 7 + 100
    const x = side * (ROOM.sideX - 0.78)
    for (const y of [0.58, 1.68, 2.78, 3.88]) {
      let cursor = z - 1.1
      while (cursor < z + 1.05) {
        const bookWidth = 0.1 + seeded(seed++) * 0.08
        const gap = 0.012 + seeded(seed++) * 0.016
        const bookHeight = 0.62 + seeded(seed++) * 0.44
        const bookDepth = 0.24 + seeded(seed++) * 0.08
        decor.push({
          position: [x, y + bookHeight / 2, cursor + bookWidth / 2],
          rotation: [0, -side * Math.PI / 2, (seeded(seed++) - 0.5) * 0.03],
          size: [bookDepth, bookHeight, bookWidth],
          color: DECOR_COLORS[Math.floor(seeded(seed++) * DECOR_COLORS.length) % DECOR_COLORS.length],
        })
        cursor += bookWidth + gap
      }
    }
  }
}

export const DECOR_BOOKS: DecorBookSpec[] = decor
