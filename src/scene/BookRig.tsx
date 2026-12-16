import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Book } from '../book3d/scene/Book'
import type { Scene3DHotspot } from '../book3d/types'
import { getFallbackShelfSlot } from './CategoryShelf'
import { shelfSlotFor, useShelfArtLayout } from './artLayout'
import { useAssetTexture } from '../book3d/asset-slots'
import { getBooksByCategory } from '../content/catalog'
import {
  BOOK_CLOSEUP_POSITION,
  BOOK_SLOT_ROTATION,
  PORTRAIT_BOOK_SCALE,
} from '../flow/config'
import { getBook3DData, getHotspotChips, getObjectLabel } from '../flow/bookData'
import { useFlowStore, type Phase } from '../flow/flow-store'
import { debugState } from '../flow/debug'
import type { QualityTier } from '../engine/contracts'

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/* ------------------------- 2.5s 选书转场时间轴 ------------------------- */
/** 0–0.5 从架上抽出；0.5–1.2 封面转向镜头并推近；1.2–1.8 封面近景遮挡换环境；1.8–2.5 平放桌面。 */
const T_PULL = 0.5
const T_FACE = 1.2
const T_SWAP = 1.5
const T_PLACE = 2.5
/** 验收用：?freezeBook=1.3 把选书转场定格在指定秒数（不改变任何可见 UI）。 */
function readFreezeBook(): number | null {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('freezeBook')
  if (raw === null) return null
  const value = Number(raw)
  if (!Number.isFinite(value)) return null
  return Math.max(0, Math.min(T_PLACE, value))
}

const CLOSEUP_SCALE = 2.8
/** 相机在分类机位时几乎平视，封面要立起来（约 77°）才能正对镜头。 */
const CLOSEUP_TILT = 1.35

const READ_PHASES: Phase[] = [  'BOOK_READY',
  'BOOK_OPENING',
  'READING',
  'POPUP_FOLDING',
  'PAGE_TURNING',
  'PAGE_SETTLING',
  'POPUP_UNFOLDING',
  'INTERACTIVE',
  'BOOK_CLOSING',
]

/**
 * 书本从书架槽位到阅读桌的完整运动。
 *
 * 全程只有同一个 <Book> 实例，纹理/比例/书名从选书那一刻起保持不变；
 * 1.2–1.8s 的“封面近景”是真实的 3D 相机遮挡（书本放大到挡满画面），
 * 背景环境在同一时刻切换，所以看不到硬切、叠化或白屏。
 */
export function BookRig({
  phase,
  bookPage,
  coverOpen,
  closingSettled,
  pulse,
  stageScale = PORTRAIT_BOOK_SCALE,
  qualityTier = 'medium',
}: {
  phase: Phase
  bookPage: number
  coverOpen: boolean
  closingSettled: boolean
  pulse: { objectId: string; nonce: number } | null
  stageScale?: number
  qualityTier?: QualityTier
}) {
  const groupRef = useRef<THREE.Group>(null)
  const bookId = useFlowStore((state) => state.bookId)
  const categoryId = useFlowStore((state) => state.categoryId)
  const setReadingEnv = useFlowStore((state) => state.setReadingEnv)
  const bookData = getBook3DData(bookId)

  // 与 CategoryShelf 完全同源的书架槽位：01-shelf 底图壁龛 + 视口反解。
  const shelfArt = useAssetTexture('bookshelf')
  const categoryBooks = useMemo(() => getBooksByCategory(categoryId), [categoryId])
  const shelfLayout = useShelfArtLayout(categoryBooks.length)
  const shelfSlot = (id: string | null): [number, number, number] => {
    if (!shelfArt) return getFallbackShelfSlot(categoryId, id)
    const index = Math.max(0, categoryBooks.findIndex((book) => book.bookId === id))
    return shelfSlotFor(shelfLayout, index, categoryBooks.length)
  }
  const slotScale = shelfArt ? shelfLayout.scale : 1

  const startedAt = useRef<number | null>(null)
  const swapped = useRef(false)
  const placeSettled = useRef(false)
  const returnStart = useRef<number | null>(null)
  const returned = useRef(false)
  const fromPose = useRef({ position: new THREE.Vector3(), rotation: new THREE.Euler(), scale: 1 })

  // 选书：从书架上的确切槽位开始，避免第一帧瞬移
  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    if (phase !== 'BOOK_SELECTED') return
    const slot = shelfSlot(bookId)
    group.position.set(...slot)
    group.rotation.set(...BOOK_SLOT_ROTATION)
    group.scale.setScalar(slotScale)
    startedAt.current = performance.now()
    swapped.current = false
    placeSettled.current = false
    returned.current = false
    returnStart.current = null
    fromPose.current = {
      position: group.position.clone(),
      rotation: group.rotation.clone(),
      scale: 1,
    }
  }, [phase, categoryId, bookId])

  // 合书：封面合拢后，沿同一路径回到“当前分类”的书架槽位
  useLayoutEffect(() => {
    if (phase !== 'BOOK_CLOSING' || !closingSettled || returned.current) return
    const group = groupRef.current
    if (!group) return
    returned.current = true
    fromPose.current = {
      position: group.position.clone(),
      rotation: group.rotation.clone(),
      scale: group.scale.x,
    }
    returnStart.current = performance.now()
  }, [phase, closingSettled])

  useEffect(() => {
    if (READ_PHASES.includes(phase) && phase !== 'BOOK_CLOSING') setReadingEnv(true)
  }, [phase, setReadingEnv])

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const now = performance.now()

    if (phase === 'BOOK_SELECTED' && startedAt.current !== null) {
      const frozen = readFreezeBook()
      const t = frozen ?? (now - startedAt.current) / 1000
      const slot = shelfSlot(bookId)
      const p0 = new THREE.Vector3(...slot)
      const p1 = p0.clone().add(new THREE.Vector3(0, 0.1, 0.72))
      const p2 = new THREE.Vector3(
        BOOK_CLOSEUP_POSITION[0] - 0.64 * CLOSEUP_SCALE,
        BOOK_CLOSEUP_POSITION[1],
        BOOK_CLOSEUP_POSITION[2],
      )
      const p3 = new THREE.Vector3(0, 1.0, -4.5)

      if (t < T_PULL) {
        const k = easeOutCubic(clamp01(t / T_PULL))
        group.position.lerpVectors(p0, p1, k)
        group.rotation.set(lerp(0.015, -0.1, k), lerp(0, -0.22, k), 0)
        // 从与架上实体书等大的缩放开始抽出，避免抽出瞬间跳大
        group.scale.setScalar(lerp(slotScale, 1, k))
      } else if (t < T_FACE) {
        const k = easeInOutCubic(clamp01((t - T_PULL) / (T_FACE - T_PULL)))
        group.position.lerpVectors(p1, p2, k)
        group.rotation.set(lerp(-0.1, CLOSEUP_TILT, k), lerp(-0.22, 0, k), 0)
        group.scale.setScalar(lerp(1, CLOSEUP_SCALE, k))
      } else if (t < T_SWAP + 0.3) {
        // 封面近景：书挡满画面，环境在这个窗口内完成切换
        const k = clamp01((t - T_FACE) / 0.35)
        group.position.copy(p2)
        group.rotation.set(CLOSEUP_TILT, 0, 0)
        group.scale.setScalar(lerp(CLOSEUP_SCALE, CLOSEUP_SCALE * 1.04, easeOutCubic(k)))
        if (!swapped.current && t >= T_SWAP) {
          swapped.current = true
          setReadingEnv(true)
        }
      } else {
        const k = easeInOutCubic(clamp01((t - (T_SWAP + 0.3)) / (T_PLACE - T_SWAP - 0.3)))
        group.position.lerpVectors(p2, p3, k)
        group.rotation.set(lerp(CLOSEUP_TILT, 0, k), 0, lerp(0, 0, k))
        group.scale.setScalar(lerp(CLOSEUP_SCALE * 1.04, stageScale, k))
        // 落桌惯性：最后 12% 轻微回弹
        if (t > T_PLACE - 0.14) {
          const settle = Math.sin(clamp01((t - (T_PLACE - 0.14)) / 0.14) * Math.PI)
          group.position.y += settle * 0.012
          group.rotation.z = settle * 0.006
        }
        if (t >= T_PLACE && !placeSettled.current) {
          placeSettled.current = true
          group.position.copy(p3)
          group.rotation.set(0, 0, 0)
          group.scale.setScalar(stageScale)
          useFlowStore.getState().transitionSettled()
        }
      }
    } else if (phase === 'BOOK_CLOSING' && returnStart.current !== null) {
      const k = easeInOutCubic(clamp01((now - returnStart.current) / 1100))
      const slot = shelfSlot(bookId)
      const target = new THREE.Vector3(...slot)
      group.position.lerpVectors(fromPose.current.position, target, k)
      group.rotation.set(
        lerp(fromPose.current.rotation.x, BOOK_SLOT_ROTATION[0], k),
        lerp(fromPose.current.rotation.y, BOOK_SLOT_ROTATION[1], k),
        lerp(fromPose.current.rotation.z, BOOK_SLOT_ROTATION[2], k),
      )
      group.scale.setScalar(lerp(fromPose.current.scale, slotScale, k))
      if (k >= 1) {
        returnStart.current = null
        useFlowStore.getState().finishClose()
      }
    } else if (READ_PHASES.includes(phase) && phase !== 'BOOK_CLOSING') {
      // 阅读期间只做极轻的呼吸感，不改变落桌位姿
      group.position.set(0, 1.0, -4.5)
      group.rotation.set(0, 0, 0)
      group.scale.setScalar(stageScale)
    }

    debugState.book = {
      position: [
        Math.round(group.position.x * 1000) / 1000,
        Math.round(group.position.y * 1000) / 1000,
        Math.round(group.position.z * 1000) / 1000,
      ],
      rotation: [
        Math.round(group.rotation.x * 1000) / 1000,
        Math.round(group.rotation.y * 1000) / 1000,
        Math.round(group.rotation.z * 1000) / 1000,
      ],
      scale: Math.round(group.scale.x * 1000) / 1000,
    }
  })

  const handleHotspot = (hotspot: Scene3DHotspot, pageIndex: number) => {
    const chip = getHotspotChips(bookId, pageIndex).find(
      (item) => item.objectId === hotspot.objectId,
    )
    useFlowStore
      .getState()
      .activateHotspot(hotspot.objectId, chip?.label ?? getObjectLabel(hotspot.objectId))
  }

  if (!bookData) return null

  return (
    <group ref={groupRef} name="book-rig">
      <Book
        key={bookId ?? 'none'}
        bookData={bookData}
        phase={phase}
        currentPage={bookPage}
        coverOpen={coverOpen}
        showDesk={false}
        qualityTier={qualityTier}
        allowInteraction={phase === 'INTERACTIVE'}
        hidePopUp={false}
        pulse={pulse}
        onCoverSettled={(open) => useFlowStore.getState().coverSettled(open)}
        onOpenRequest={() => useFlowStore.getState().requestOpenCover()}
        onCloseRequest={() => useFlowStore.getState().closeBook()}
        onDragStart={() => {}}
        onPopupFolded={() => useFlowStore.getState().popupFolded()}
        onPageTurned={() => useFlowStore.getState().turnSettled()}
        onPageSettled={() => useFlowStore.getState().pageSettled()}
        onPopupUnfolded={() => useFlowStore.getState().popupUnfolded()}
        onHotspotActivate={(hotspot, pageIndex) => handleHotspot(hotspot, pageIndex)}
      />
    </group>
  )
}
