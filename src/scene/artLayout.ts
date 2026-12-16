import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { useMemo } from 'react'
import { SHELF_ART, shelfArtFit } from '../content/art-assets'
import { CATEGORY_POSE } from '../flow/config'
import type { CameraPose } from '../engine/library/data/library-layout'

/**
 * 01-shelf 底图 ↔ 3D 绘本的对齐求解。
 *
 * 底图是 DOM 层（object-fit: cover，分辨率原生、不经过 WebGL 重采样），
 * 3D 书本在世界坐标里。两者能对齐的前提是：
 *   1. 用与 CSS 完全相同的 cover 适配把「壁龛像素矩形」换算成屏幕像素；
 *   2. 用分类机位（CATEGORY_POSE）把这些屏幕像素反投影到书所在的那个 z 平面。
 * 因为 z = 常数的平面投影是仿射的，反投影得到的 x/y 与屏幕像素严格线性，
 * 所以任意视口宽高比下，书都恰好站在图片的层板线上、落在壁龛内。
 *
 * 说明：求解使用「稳定后的机位」，不跟随转场中的相机，
 * 这样机位推进时书本不会跟着漂移；转场结束即精确对齐。
 */

export const SHELF_BOOK_W = 1.15
export const SHELF_BOOK_H = 0.86
export const SHELF_BOOK_GAP = 1.24
/** 合拢书从书脊向 +x 展开：世界坐标里书心相对书脊的偏移（= PAGE_W / 2）。 */
export const SHELF_SPINE_TO_CENTER = 0.64

/** 书本前表面所在的 z（书架层板前沿稍前一点，保证书在底图之前）。 */
export const SHELF_BOOK_Z = -6.88

export function shelfBookSpan(count: number) {
  const n = Math.max(1, count)
  return (n - 1) * SHELF_BOOK_GAP + SHELF_BOOK_W
}

export interface ShelfArtLayout {
  /** 层板上表面（世界 y）：书底与接触阴影都贴在这条线上 */
  boardY: number
  /** 壁龛水平中心（世界 x） */
  centerX: number
  /** 3D 书本/铭牌统一缩放（壁龛放不下时才缩小，最多 1） */
  scale: number
  bookZ: number
  /** 壁龛在世界坐标里的宽高（调试与文档用） */
  nicheWidth: number
  nicheHeight: number
  /** 底图在屏幕上的适配结果（与 CSS object-fit: cover 一致） */
  fit: { scale: number; drawW: number; drawH: number; offsetX: number; offsetY: number }
}

function makeCamera(pose: CameraPose, aspect: number) {
  const camera = new THREE.PerspectiveCamera(pose.fov, aspect, 0.08, 120)
  camera.position.set(pose.position[0], pose.position[1], pose.position[2])
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return camera
}

/** 屏幕像素 (CSS px) → z = planeZ 平面上的世界点。 */
function screenToWorld(
  sx: number,
  sy: number,
  viewportW: number,
  viewportH: number,
  camera: THREE.PerspectiveCamera,
  planeZ: number,
) {
  const ndc = new THREE.Vector2((sx / viewportW) * 2 - 1, 1 - (sy / viewportH) * 2)
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(ndc, camera)
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ)
  const hit = new THREE.Vector3()
  if (!raycaster.ray.intersectPlane(plane, hit)) return null
  return hit
}

export function solveShelfArtLayout({
  viewportW,
  viewportH,
  pose = CATEGORY_POSE,
  bookCount,
  bookZ = SHELF_BOOK_Z,
}: {
  viewportW: number
  viewportH: number
  pose?: CameraPose
  bookCount: number
  bookZ?: number
}): ShelfArtLayout {
  const safeW = Math.max(1, viewportW)
  const safeH = Math.max(1, viewportH)
  const aspect = safeW / safeH
  const camera = makeCamera(pose, aspect)
  const fit = shelfArtFit(safeW, safeH)

  const px = (imageX: number) => fit.offsetX + imageX * fit.scale
  const py = (imageY: number) => fit.offsetY + imageY * fit.scale

  const { niche } = SHELF_ART
  const left = screenToWorld(px(niche.left), py(niche.boardY), safeW, safeH, camera, bookZ)
  const right = screenToWorld(px(niche.right), py(niche.boardY), safeW, safeH, camera, bookZ)
  const top = screenToWorld(px(niche.left), py(niche.top), safeW, safeH, camera, bookZ)
  const board = screenToWorld(px(niche.left), py(niche.boardY), safeW, safeH, camera, bookZ)
  const screenLeft = screenToWorld(0, py(niche.boardY), safeW, safeH, camera, bookZ)
  const screenRight = screenToWorld(safeW, py(niche.boardY), safeW, safeH, camera, bookZ)

  // 极端机位（例如竖屏被裁到只剩中间）时反投影可能失败，回落到固定的合理值。
  if (!left || !right || !top || !board || !screenLeft || !screenRight) {
    return {
      boardY: 1.56,
      centerX: 0,
      scale: 0.8,
      bookZ,
      nicheWidth: 4.4,
      nicheHeight: 1.3,
      fit,
    }
  }

  const nicheWidth = Math.abs(right.x - left.x)
  const nicheHeight = Math.abs(top.y - board.y)
  const visibleWidth = Math.abs(screenRight.x - screenLeft.x)
  const span = shelfBookSpan(bookCount)

  // 三重约束：不进两侧木柱、不超过壁龛高度 62%、不超出视口 92%
  const scale = Math.min(
    1,
    (nicheWidth * 0.86) / span,
    (nicheHeight * 0.62) / SHELF_BOOK_H,
    (visibleWidth * 0.92) / span,
  )

  // 竖屏裁切后壁龛中心可能偏出屏幕：把整排书夹回可视范围内，避免左右被切断
  const desiredCenter = (left.x + right.x) / 2
  const spanWorld = span * scale
  const visLeft = Math.min(screenLeft.x, screenRight.x) + 0.03
  const visRight = Math.max(screenLeft.x, screenRight.x) - 0.03
  const centerX =
    visRight - visLeft > spanWorld
      ? Math.min(Math.max(desiredCenter, visLeft + spanWorld / 2), visRight - spanWorld / 2)
      : (visLeft + visRight) / 2

  return {
    boardY: board.y,
    centerX,
    scale,
    bookZ,
    nicheWidth,
    nicheHeight,
    fit,
  }
}

/** 分类机位下，壁龛内某本书的槽位（书脊在原点，向 +x 展开）。 */
export function shelfSlotFor(layout: ShelfArtLayout, index: number, count: number): [number, number, number] {
  const n = Math.max(1, count)
  const x = layout.centerX + (index - (n - 1) / 2) * SHELF_BOOK_GAP * layout.scale
  return [
    x - SHELF_SPINE_TO_CENTER * layout.scale,
    layout.boardY + 0.004,
    layout.bookZ + 0.035,
  ]
}

/** R3F 内的便捷 hook：视口变化或书目数量变化时重算一次。 */
export function useShelfArtLayout(bookCount: number) {
  const size = useThree((state) => state.size)
  return useMemo(
    () =>
      solveShelfArtLayout({
        viewportW: size.width,
        viewportH: size.height,
        bookCount,
      }),
    [size.width, size.height, bookCount],
  )
}
