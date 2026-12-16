import type { Vec3 } from '../engine/contracts'
import type { CameraPose } from '../engine/library/data/library-layout'
import { INTRO_POSE, OVERVIEW_POSE } from '../engine/library/data/library-layout'
import { solveReadingFraming } from './framing'

/**
 * v7 空间定稿。
 *
 * 分类书架不再沿用 v6 的四座并排书架（x=-5.55…5.55），
 * 改为“单座居中书架 + 中央空白区 + 独立 3D 绘本”：
 *   书架中心   [0, 0, -7.2]，宽 4.6m；
 *   书本槽位   [0, 2.62, -6.78]（书架中央空区，书脊朝外）；
 *   阅读舞台   [0, 1.0, -4.5]（桌面位置，所有阅读机位以此为原点）。
 */
export const SHELF_CENTER: Vec3 = [0, 0, -7.2]

/** 书本在书架中央空区的世界位姿（抽书起点，书脊对齐槽位）。 */
export const BOOK_SLOT_POSITION: Vec3 = [-0.64, 1.58, -6.89]
export const BOOK_SLOT_ROTATION: Vec3 = [0.015, 0, 0]
/** 书本仍在书架槽位时的缩放（与书架上的实体书等大，避免抽出瞬间放大）。 */
export const BOOK_SLOT_SCALE = 1

/** 书本贴到桌面后的阅读舞台（世界坐标，旋转保持单位阵）。 */
export const BOOK_STAGE_POSITION: Vec3 = [0, 1.0, -4.5]
export const BOOK_STAGE_ROTATION: Vec3 = [0, 0, 0]
export const BOOK_STAGE_SCALE = 1
/** 竖屏（手机）阅读时保持 1:1 物理尺度，由构图求解器后撤相机。 */
export const PORTRAIT_BOOK_SCALE = 1

/** 分类书架机位：正对单座书架，书与书名同时入画。 */
export const CATEGORY_POSE: CameraPose = {
  position: [0, 3.35, -1.25],
  target: [0, 2.45, -6.95],
  fov: 42,
}

/** 选书转场中段的封面近景位置（书挡满画面，用于遮挡环境切换）。 */
export const BOOK_CLOSEUP_POSITION: Vec3 = [0, 2.6, -3.6]

export { INTRO_POSE, OVERVIEW_POSE }

export interface LocalCameraPose {
  position: Vec3
  target: Vec3
  fov: number
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** 书本局部坐标（书脊在 x=0，书底在 y=0）→ 世界坐标。 */
export function localPoseToWorld(pose: LocalCameraPose): CameraPose {
  return {
    position: add(BOOK_STAGE_POSITION, pose.position),
    target: add(BOOK_STAGE_POSITION, pose.target),
    fov: pose.fov,
  }
}

/** 相机全程位姿表：所有阅读状态都由同一本地的位姿插值得到。 */
export const READING_POSES = {
  /** 书本贴桌后，从 3/4 俯视看封面：封面、书脊、书口厚度同时可见。 */
  selected: localPoseToWorld({
    position: [-0.9, 1.85, 2.35],
    target: [0.1, 0.02, 0],
    fov: 40,
  }),
  /** 封面开启中：略压低机位，从侧前方看纸张厚度。 */
  opening: localPoseToWorld({
    position: [0.05, 1.95, 2.5],
    target: [0, 0.03, 0],
    fov: 42,
  }),
  closing: localPoseToWorld({
    position: [0.1, 1.6, 1.2],
    target: [0.4, 0.06, 0],
    fov: 42,
  }),
  category: CATEGORY_POSE,
  library: OVERVIEW_POSE,
} as const

/* ------------------------- v7 阅读机位（按视口反解） ------------------------- */

const READING_FOV = 42
/** 打开后书本占画面宽度：0.87（80%–88% 区间偏上） */
const READING_WIDTH_RATIO = 0.87

const READING_FRAMING: Record<string, { widthRatio: number; contentTop: number; centerY: number }> = {
  open: { widthRatio: READING_WIDTH_RATIO, contentTop: 0.52, centerY: 0.47 },
  pageTurning: { widthRatio: READING_WIDTH_RATIO, contentTop: 0.52, centerY: 0.47 },
  panorama: { widthRatio: 0.82, contentTop: 0.52, centerY: 0.47 },
  interactive: { widthRatio: READING_WIDTH_RATIO, contentTop: 0.52, centerY: 0.47 },
}

export type ReadingPhaseKind = keyof typeof READING_FRAMING

/** 按当前视口纵横比给出阅读机位（世界坐标）。 */
export function getReadingPose(
  kind: ReadingPhaseKind,
  aspect: number,
  stageScale: number,
): CameraPose {
  const framing = READING_FRAMING[kind]
  const portrait = aspect < 1
  const widthRatio = portrait ? 0.98 : framing.widthRatio
  const solved = solveReadingFraming(aspect, {
    widthRatio,
    // 竖屏用更陡的俯视角度，让跨页的进深在屏幕上占更多高度
    elevationDeg: portrait ? 58 : 45,
    fov: READING_FOV,
    stageScale,
    contentTop: framing.contentTop,
    safeNdc: 0.94,
    centerY: framing.centerY,
  })
  return localPoseToWorld(solved.pose)
}

/** 竖屏时书本整体缩放；构图仍由求解器保证 84% 占宽。 */
export const PORTRAIT_STAGE_SCALE = 1
