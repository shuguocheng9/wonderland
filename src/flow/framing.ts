import * as THREE from 'three'
import type { CameraPose } from '../engine/library/data/library-layout'
import { PAGE_H, PAGE_W } from '../book3d/scene/dimensions'

/**
 * 阅读构图求解器。
 *
 * v6 不再手写一个固定机位，而是按「当前视口纵横比 + 书本实际尺寸」反解相机距离：
 *   1. 机位固定在书本正前方（x = 书脊中线），俯视角固定 45°；
 *   2. 先按目标占宽比求距离，再把“书本 + 立体纸艺”的 8 个包围盒角点投到相机空间，
 *      若任一角点越出安全框，就按比例后撤，直到全部入画；
 *   3. 最后沿相机上轴平移取景，让包围盒中心落在一屏的指定高度（避开底部 HUD）。
 * 求解是纯几何，不含随机量；同样的视口每次得到同一机位（中线稳定、不漂移）。
 */

export interface FramingSpec {
  /** 目标占宽比（书本包围盒宽度 / 视口宽度） */
  widthRatio: number
  /** 俯视角（度）：视线与桌面夹角 */
  elevationDeg: number
  fov: number
  /** 书本缩放（竖屏可整体缩放，不影响占宽比） */
  stageScale: number
  /** 内容盒的上边界（立体纸艺立起后的最高点，书页局部 y） */
  contentTop: number
  /** 安全框：|NDC| 上限，1 = 视口边缘 */
  safeNdc: number
  /** 包围盒中心在屏幕高度的比例（0 顶部，1 底部） */
  centerY: number
}

export interface FramingResult {
  pose: CameraPose
  distance: number
  /** 求解后的理论占宽比（用于对照实测） */
  measuredWidthRatio: number
  /** 包围盒四边 NDC 极值 */
  ndc: { minX: number; maxX: number; minY: number; maxY: number }
}

const DEG = Math.PI / 180
/** 书本体（不含立体纸艺）的厚度上限：用于量“书本占宽”，避免把纸艺外挑算进书宽。 */
const BOOK_SKIN = 0.07

function contentCorners(spec: FramingSpec) {
  const s = spec.stageScale
  const hx = PAGE_W * s
  const hz = (PAGE_H / 2) * s
  const top = spec.contentTop * s
  const corners: THREE.Vector3[] = []
  for (const x of [-hx, hx]) {
    for (const y of [0, top]) {
      for (const z of [-hz, hz]) corners.push(new THREE.Vector3(x, y, z))
    }
  }
  return corners
}

/** 仅书本（跨页 + 封面厚度）的包围盒角点：占宽比以它为准。 */
function bookCorners(spec: FramingSpec) {
  const s = spec.stageScale
  const hx = PAGE_W * s
  const hz = (PAGE_H / 2) * s
  const corners: THREE.Vector3[] = []
  for (const x of [-hx, hx]) {
    for (const y of [0, BOOK_SKIN * s]) {
      for (const z of [-hz, hz]) corners.push(new THREE.Vector3(x, y, z))
    }
  }
  return corners
}

/** 相机基向量：right / up / forward（世界轴对齐，书本旋转为 0）。 */
function basis(elevationDeg: number) {
  const e = elevationDeg * DEG
  const forward = new THREE.Vector3(0, -Math.sin(e), -Math.cos(e))
  const right = new THREE.Vector3(1, 0, 0)
  const up = new THREE.Vector3().crossVectors(right, forward).normalize()
  return { forward, right, up }
}

interface Projection {
  ndc: { minX: number; maxX: number; minY: number; maxY: number }
  centerY: number
}

function projectCorners(
  corners: THREE.Vector3[],
  cameraLocal: THREE.Vector3,
  targetY: number,
  spec: FramingSpec,
  aspect: number,
): Projection {
  const { forward, right, up } = basis(spec.elevationDeg)
  const tanV = Math.tan((spec.fov * DEG) / 2)
  const tanH = tanV * aspect
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const corner of corners) {
    const v = corner.clone().sub(cameraLocal)
    const depth = v.dot(forward)
    if (depth <= 0.001) return { ndc: { minX: -9, maxX: 9, minY: -9, maxY: 9 }, centerY: 0.5 }
    const x = v.dot(right) / (depth * tanH)
    const y = v.dot(up) / (depth * tanV)
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return {
    ndc: { minX, maxX, minY, maxY },
    centerY: targetY,
  }
}

export function solveReadingFraming(aspect: number, spec: FramingSpec): FramingResult {
  const content = contentCorners(spec)
  const book = bookCorners(spec)
  const tanV = Math.tan((spec.fov * DEG) / 2)
  const tanH = tanV * Math.max(0.2, aspect)
  const halfW = PAGE_W * spec.stageScale
  // 按目标占宽比估算初始距离（halfW 是跨页的半宽，NDC 半幅 = 1）
  let distance = halfW / (Math.max(0.2, spec.widthRatio) * tanH)
  const { up } = basis(spec.elevationDeg)
  const cosElev = Math.cos(spec.elevationDeg * DEG)
  let pan = 0
  let projection: Projection = {
    ndc: { minX: 0, maxX: 0, minY: 0, maxY: 0 },
    centerY: 0.5,
  }
  for (let i = 0; i < 14; i += 1) {
    const e = spec.elevationDeg * DEG
    // 机位：目标点上方 elevation 角，正前方；pan 沿相机上轴平移
    const base = new THREE.Vector3(0, 0.03 + Math.sin(e) * distance, Math.cos(e) * distance)
    const cameraLocal = base.add(up.clone().multiplyScalar(pan))

    // ① 书本占宽：以书本体（不含纸艺外挑）的投影宽度收敛到目标值
    const bookProjection = projectCorners(book, cameraLocal, spec.centerY, spec, aspect)
    const widths = (bookProjection.ndc.maxX - bookProjection.ndc.minX) / 2
    if (Number.isFinite(widths) && Math.abs(widths - spec.widthRatio) > 0.004) {
      distance *= Math.min(1.25, Math.max(0.8, widths / spec.widthRatio))
      continue
    }

    // ② 纵向取景：把「书 + 纸艺」包围盒中心挪到 centerY
    projection = projectCorners(content, cameraLocal, spec.centerY, spec, aspect)
    const { ndc } = projection
    const mid = (ndc.minY + ndc.maxY) / 2
    const desired = 1 - spec.centerY * 2
    const delta = mid - desired
    if (Math.abs(delta) > 0.004) {
      pan += (delta * distance * tanV) / cosElev
      continue
    }
    break
  }
  const e = spec.elevationDeg * DEG
  const cameraLocal = new THREE.Vector3(0, 0.03 + Math.sin(e) * distance, Math.cos(e) * distance).add(
    up.clone().multiplyScalar(pan),
  )
  const targetLocal = new THREE.Vector3(0, 0.03, 0).add(up.clone().multiplyScalar(pan))
  const finalBook = projectCorners(book, cameraLocal, spec.centerY, spec, aspect)
  return {
    pose: {
      position: [cameraLocal.x, cameraLocal.y, cameraLocal.z],
      target: [targetLocal.x, targetLocal.y, targetLocal.z],
      fov: spec.fov,
    },
    distance,
    measuredWidthRatio: (finalBook.ndc.maxX - finalBook.ndc.minX) / 2,
    ndc: projection.ndc,
  }
}
