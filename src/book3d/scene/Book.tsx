import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Book3DData, PageSide, Scene3DHotspot } from '../types'
import { Sheet, type SheetHandle } from './Sheet'
import { getPopupFoldMs, getPopupUnfoldMs, PopUpScene } from './PopUpScene'
import type { Phase } from '../../flow/flow-store'
import {
  createContactShadowTexture,
  createInsideCoverTexture,
  createLeftPageTexture,
  createTableTexture,
} from './textures'
import {
  BOOK_VISUAL,
  createGoldFoilTextures,
  createLeatherMaps,
  useOptionalTexture,
} from './materials'
import { useAssetTexture } from '../asset-slots'
import { createArtCoverTexture } from './artCover'
import type { QualityTier } from '../../engine/contracts'
import {
  BlockShadow,
  BookGutter,
  PageStack,
  SpineShell,
  type GutterHandle,
  type PageStackHandle,
  type SpineShellHandle,
} from './BookShell'
import {
  BLOCK_GAP,
  COVER_BEVEL,
  COVER_T,
  PAGE_BASE_Y,
  PAGE_H,
  PAGE_W,
  SHEET_H,
  SHEET_T,
  SHEET_W,
} from './dimensions'

interface BookProps {
  bookData: Book3DData
  /** v7 阅读状态机：翻页时序、纸艺收放都由它驱动。 */
  phase: Phase
  currentPage: number
  coverOpen: boolean
  onCoverSettled: (open: boolean) => void
  onOpenRequest: () => void
  onCloseRequest: () => void
  onDragStart: (clientX: number, clientY: number) => void
  onElementClick?: (elementId: string, pageIndex: number, side: PageSide) => void
  onHotspotActivate?: (hotspot: Scene3DHotspot, pageIndex: number, side: PageSide) => void
  /** 纸艺完全折回（真实动画结束）。 */
  onPopupFolded?: () => void
  /** 纸张落下（真实动画结束）。 */
  onPageTurned?: () => void
  /** 纸张稳定停顿结束。 */
  onPageSettled?: () => void
  /** 新纸艺逐层展开完成（真实动画结束）。 */
  onPopupUnfolded?: () => void
  cameraPreset?: 'default' | 'low' | 'wide'
  /** 合并进图书馆场景时关闭桌面与接触阴影，书本保持悬浮。 */
  showDesk?: boolean
  /** 外层 HUD 触发物件脉冲（与 3D 射线点击共用同一套动画）。 */
  pulse?: { objectId: string; nonce: number } | null
  /** 仅在交互态允许射线点击，转场期间关闭。 */
  allowInteraction?: boolean
  /** 合书时先收起纸艺场景，避免与封面穿插。 */
  hidePopUp?: boolean
  /** 低档时裁掉纸艺装饰件，降低 drawcall。 */
  qualityTier?: QualityTier
}

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function CoverModelSlot({ src }: { src?: string }) {
  const [group, setGroup] = useState<THREE.Group | null>(null)

  useEffect(() => {
    if (!src) {
      setGroup(null)
      return
    }
    let disposed = false
    void import('three/examples/jsm/loaders/GLTFLoader.js')
      .then(({ GLTFLoader }) => {
        const loader = new GLTFLoader()
        loader.load(
          src,
          (gltf) => {
            if (disposed) return
            const box = new THREE.Box3().setFromObject(gltf.scene)
            const size = box.getSize(new THREE.Vector3())
            const scale = size.length() > 0 ? 0.18 / size.length() : 1
            gltf.scene.scale.setScalar(scale)
            const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale)
            gltf.scene.position.set(-center.x, -center.y - COVER_T / 2 + 0.02, -center.z)
            setGroup(gltf.scene)
          },
          undefined,
          () => {
            /* 缺模型不报错 */
          },
        )
      })
      .catch(() => {
        /* 可选槽位失败时静默 */
      })
    return () => {
      disposed = true
    }
  }, [src])

  if (!group) return null
  return <primitive object={group} position={[PAGE_W / 2, 0, 0]} />
}

export function Book({
  bookData,
  phase,
  currentPage,
  coverOpen,
  onCoverSettled,
  onOpenRequest,
  onCloseRequest,
  onDragStart,
  onElementClick,
  onHotspotActivate,
  onPopupFolded,
  onPageTurned,
  onPageSettled,
  onPopupUnfolded,
  showDesk = true,
  pulse = null,
  allowInteraction = true,
  qualityTier = 'medium',
}: BookProps) {
  const sheets = bookData.sheets
  const n = sheets.length
  const visual = BOOK_VISUAL

  const clampPage = (value: number) => Math.max(0, Math.min(n, Math.round(value)))
  const [displayed, setDisplayed] = useState(() => clampPage(currentPage))
  const displayedRef = useRef(displayed)
  const [animating, setAnimating] = useState(false)
  const animatingRef = useRef(false)
  const [coverSettled, setCoverSettled] = useState(false)
  // QA 姿态探针：把某一张纸固定在指定翻页进度，便于同角度截取翻页三阶段。
  // 只影响渲染姿态，不改变 currentPage / 状态机 / 命中规则。
  const [flipPreview, setFlipPreview] = useState<{ index: number; progress: number } | null>(null)
  const flipPreviewRef = useRef<{ index: number; progress: number } | null>(null)
  // QA 姿态探针：把封面固定在指定开合进度（合拢书脊取证 / 开合中段取证）。
  const coverPreviewRef = useRef<number | null>(null)
  useEffect(() => {
    const target = window as unknown as {
      __setFlipPreview?: (value: { index: number; progress: number } | null) => void
      __setCoverPreview?: (value: number | null) => void
    }
    target.__setFlipPreview = (value) => {
      flipPreviewRef.current = value
      setFlipPreview(value)
    }
    target.__setCoverPreview = (value) => {
      coverPreviewRef.current = value
      // 取证用：固定开合进度时同步纸艺的挂载条件，不改变 flow 状态机
      if (value !== null) setCoverSettled(value > 0.99)
      else setCoverSettled(coverState.current.p === 1)
    }
    return () => {
      delete target.__setFlipPreview
      delete target.__setCoverPreview
    }
  }, [])

  const sheetRefs = useRef<(SheetHandle | null)[]>([])
  const flipRef = useRef<{
    index: number
    dir: 1 | -1
    from: number
    to: number
    start: number
    duration: number
    startY: number
    endY: number
  } | null>(null)

  const coverGroupRef = useRef<THREE.Group>(null)
  const spineShellRef = useRef<SpineShellHandle>(null)
  const gutterRef = useRef<GutterHandle>(null)
  const leftStackRef = useRef<PageStackHandle>(null)
  const rightStackRef = useRef<PageStackHandle>(null)
  const coverState = useRef({ p: 0, target: 0, reported: 0, startAt: 0, startP: 0 })

  const gl = useThree((state) => state.gl)
  const [coverEnv, setCoverEnv] = useState<THREE.Texture | null>(null)

  // 硬壳封面的环境反射贴图（纸张不参与 IBL，软件渲染更省）
  useEffect(() => {
    const room = new RoomEnvironment()
    const pmrem = new THREE.PMREMGenerator(gl)
    const target = pmrem.fromScene(room, 0.04)
    setCoverEnv(target.texture)
    return () => {
      setCoverEnv(null)
      target.dispose()
      pmrem.dispose()
      room.dispose()
    }
  }, [gl])

  // 程序化皮革贴图（颜色 / 法线 / 凹凸 / 粗糙度）
  const leatherMaps = useMemo(() => createLeatherMaps(visual), [])

  // 预留资产槽位：为空或加载失败时都回落到程序化贴图
  const slotCoverColor = useOptionalTexture(visual.slots.coverColor)
  const slotCoverNormal = useOptionalTexture(visual.slots.coverNormal, THREE.NoColorSpace)
  const slotCoverBump = useOptionalTexture(visual.slots.coverBump, THREE.NoColorSpace)
  const slotCoverRoughness = useOptionalTexture(
    visual.slots.coverRoughness,
    THREE.NoColorSpace,
  )
  // 封面 3:4 官方美术（03-cover）→ 封面基础颜色贴图：皮革底色 + 烫金纹样，
  // 书名仍由动态烫金文字层叠加（不得写死在贴图里）。
  const slotCoverArt = useAssetTexture('coverArt')
  const artCoverMap = useMemo(
    () => (slotCoverArt?.image ? createArtCoverTexture(slotCoverArt.image as CanvasImageSource) : null),
    [slotCoverArt],
  )

  const closedCoverY = PAGE_BASE_Y + n * SHEET_T + COVER_T / 2 + BLOCK_GAP
  const openCoverY = COVER_T / 2
  const spineHeight = closedCoverY + COVER_T / 2

  const rightBaseBottom = (i: number) => PAGE_BASE_Y + (n - 1 - i) * SHEET_T
  const leftBaseBottom = (i: number) => PAGE_BASE_Y + i * SHEET_T
  const restMid = (i: number, side: PageSide) =>
    (side === 'right' ? rightBaseBottom(i) : leftBaseBottom(i)) + SHEET_T / 2
  const stackTop = (count: number) =>
    count > 0.03 ? PAGE_BASE_Y + count * SHEET_T : PAGE_BASE_Y - BLOCK_GAP * 0.6
  const hotspotY = (i: number, side: PageSide) =>
    (side === 'right' ? rightBaseBottom(i) : leftBaseBottom(i)) + SHEET_T + 0.014

  const coverTextures = useMemo(() => {
    const insideFront = createInsideCoverTexture(bookData, 'front')
    const insideBack = createInsideCoverTexture(bookData, 'back')
    // 封面内侧在翻开后从背面观看，需要水平镜像采样
    insideFront.wrapS = THREE.RepeatWrapping
    insideFront.repeat.x = -1
    insideFront.offset.x = 1
    // 官方封面已自带金框与纹样，此时不再叠 3:4 画框，避免双框
    const gold = createGoldFoilTextures(bookData, { withArtFrame: !artCoverMap })
    return { insideFront, insideBack, gold }
  }, [bookData, artCoverMap])

  useEffect(() => {
    return () => {
      coverTextures.insideFront.dispose()
      coverTextures.insideBack.dispose()
    }
  }, [coverTextures])

  // 左侧摊开页的文字层：叠在纸面之上，避免斜视角下文字被冲淡
  // 取证姿态下也按预览页码取左页，保证“左页正反面/文字”证据与真实跨页一致。
  const previewCount = flipPreview
    ? flipPreview.index + (flipPreview.progress > 0.5 ? 1 : 0)
    : null
  const overlayIndex = previewCount ?? displayed
  const overlaySide = overlayIndex > 0 ? sheets[overlayIndex - 1]?.back : undefined
  // 左页文字纹理由 createLeftPageTexture 按 pageId 缓存，跨页复用，不能在换页时 dispose。
  const leftPageTexture = useMemo(
    () => (overlaySide ? createLeftPageTexture(overlaySide) : null),
    [overlaySide],
  )

  const coverMaterials = useMemo(() => {
    const leather = new THREE.MeshPhysicalMaterial({
      map: slotCoverColor ?? leatherMaps.colorMap,
      normalMap: slotCoverNormal ?? leatherMaps.normalMap,
      bumpMap: slotCoverBump ?? leatherMaps.bumpMap,
      roughnessMap: slotCoverRoughness ?? leatherMaps.roughnessMap,
      color: slotCoverColor ? '#ffffff' : visual.leather.color,
      roughness: visual.leather.roughness,
      metalness: visual.leather.metalness,
      clearcoat: visual.leather.clearcoat,
      clearcoatRoughness: visual.leather.clearcoatRoughness,
      normalScale: new THREE.Vector2(visual.leather.normalScale, visual.leather.normalScale),
      bumpScale: visual.leather.bumpScale,
      envMap: coverEnv ?? undefined,
      envMapIntensity: visual.leather.envMapIntensity,
    })
    const gold = new THREE.MeshPhysicalMaterial({
      color: visual.gold.color,
      metalness: visual.gold.metalness,
      roughness: visual.gold.roughness,
      anisotropy: visual.gold.anisotropy,
      anisotropyRotation: visual.gold.anisotropyRotation,
      clearcoat: visual.gold.clearcoat,
      clearcoatRoughness: visual.gold.clearcoatRoughness,
      envMap: coverEnv ?? undefined,
      envMapIntensity: visual.gold.envMapIntensity,
      alphaMap: coverTextures.gold.alpha,
      bumpMap: coverTextures.gold.alpha,
      bumpScale: visual.gold.bumpScale,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      side: THREE.FrontSide,
    })
    const goldSolid = new THREE.MeshPhysicalMaterial({
      color: visual.gold.color,
      metalness: visual.gold.metalness,
      roughness: visual.gold.roughness + 0.06,
      anisotropy: visual.gold.anisotropy,
      anisotropyRotation: visual.gold.anisotropyRotation,
      clearcoat: visual.gold.clearcoat,
      clearcoatRoughness: visual.gold.clearcoatRoughness,
      envMap: coverEnv ?? undefined,
      envMapIntensity: visual.gold.envMapIntensity,
    })
    const insideFront = new THREE.MeshLambertMaterial({
      map: coverTextures.insideFront,
      color: '#eadfc2',
      // 翻开后从上方俯视内侧：平面必须双面可见
      side: THREE.DoubleSide,
    })
    const insideBack = new THREE.MeshLambertMaterial({
      map: coverTextures.insideBack,
      color: '#f0e5cc',
    })
    // 封面基础颜色贴图（来自 03-cover）：皮革法线/凹凸/粗糙仍复用同一套皮革材质
    const coverBase = artCoverMap
      ? new THREE.MeshPhysicalMaterial({
          map: artCoverMap,
          normalMap: leatherMaps.normalMap,
          bumpMap: leatherMaps.bumpMap,
          roughnessMap: leatherMaps.roughnessMap,
          color: '#ffffff',
          roughness: visual.leather.roughness - 0.06,
          metalness: 0.02,
          clearcoat: 0.4,
          clearcoatRoughness: 0.48,
          normalScale: new THREE.Vector2(visual.leather.normalScale * 0.7, visual.leather.normalScale * 0.7),
          bumpScale: visual.leather.bumpScale * 0.8,
          envMap: coverEnv ?? undefined,
          envMapIntensity: 0.85,
        })
      : null
    return { leather, gold, goldSolid, insideFront, insideBack, coverBase }
  }, [
    coverTextures,
    coverEnv,
    leatherMaps,
    slotCoverColor,
    slotCoverNormal,
    slotCoverBump,
    slotCoverRoughness,
    artCoverMap,
    visual,
  ])

  useEffect(() => {
    return () => {
      coverMaterials.leather.dispose()
      coverMaterials.gold.dispose()
      coverMaterials.goldSolid.dispose()
      coverMaterials.insideFront.dispose()
      coverMaterials.insideBack.dispose()
      coverMaterials.coverBase?.dispose()
    }
  }, [coverMaterials])

  const tableShadow = useMemo(() => createContactShadowTexture(), [])
  useEffect(() => () => tableShadow.dispose(), [tableShadow])
  const tableTexture = useMemo(() => createTableTexture(), [])
  useEffect(() => () => tableTexture.dispose(), [tableTexture])

  useEffect(() => {
    displayedRef.current = displayed
  }, [displayed])

  useEffect(() => {
    coverState.current.target = coverOpen ? 1 : 0
    coverState.current.startAt = 0
    coverState.current.startP = coverState.current.p
  }, [coverOpen])

  // 静置书页的姿态
  useLayoutEffect(() => {
    sheetRefs.current.forEach((handle, i) => {
      if (!handle || flipRef.current?.index === i) return
      const side: PageSide = i < displayed ? 'left' : 'right'
      handle.setPose(side === 'left' ? 1 : 0, restMid(i, side))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayed, n, bookData])

  // 受控 currentPage 变化 → 启动一次单页翻页（一次只翻一张）
  useEffect(() => {
    const target = clampPage(currentPage)
    if (target === displayedRef.current || flipRef.current) return
    const diff = target - displayedRef.current
    const dir: 1 | -1 = diff > 0 ? 1 : -1
    if (Math.abs(diff) !== 1) {
      displayedRef.current = target
      setDisplayed(target)
      return
    }
    const index = dir > 0 ? displayedRef.current : displayedRef.current - 1
    if (index < 0 || index >= n) return
    const startSide: PageSide = dir > 0 ? 'right' : 'left'
    const endSide: PageSide = dir > 0 ? 'left' : 'right'
    flipRef.current = {
      index,
      dir,
      from: dir > 0 ? 0 : 1,
      to: dir > 0 ? 1 : 0,
      start: performance.now(),
      // 900ms：纸角抬起 → 连续弯曲 → 过脊落下；总翻页时序控制在 1.6–2.2s
      duration: 900,
      startY: restMid(index, startSide),
      endY: restMid(index, endSide),
    }
    animatingRef.current = true
    setAnimating(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, n])

  useFrame((_state, _delta) => {
    const now = performance.now()

    // QA 姿态探针：固定机位 + 固定进度，只渲染纸张姿态
    const preview = flipPreviewRef.current
    if (preview) {
      if (coverGroupRef.current) {
        coverGroupRef.current.rotation.z = Math.PI
        coverGroupRef.current.position.y = openCoverY
      }
      sheetRefs.current.forEach((handle, i) => {
        if (!handle) return
        handle.setVisible(true)
        const side: PageSide =
          i < preview.index ? 'left' : i === preview.index && preview.progress > 0.5 ? 'left' : 'right'
        const progress = i < preview.index ? 1 : i === preview.index ? preview.progress : 0
        handle.setPose(progress, restMid(i, side))
      })
      spineShellRef.current?.update(1)
      leftStackRef.current?.update(preview.index + (preview.progress > 0.5 ? 1 : 0))
      rightStackRef.current?.update(n - preview.index - (preview.progress > 0.5 ? 1 : 0))
      gutterRef.current?.update(
        stackTop(preview.index + (preview.progress > 0.5 ? 1 : 0)),
        stackTop(n - preview.index - (preview.progress > 0.5 ? 1 : 0)),
      )
      return
    }

    // 翻页
    const flip = flipRef.current
    if (flip) {
      const t = Math.min(1, (now - flip.start) / flip.duration)
      const eased = easeInOutCubic(t)
      // 落页轻微回弹：最后 16% 让纸张过冲一点点再落定，避免“啪”地贴死
      const settleT = t > 0.84 ? Math.sin(((t - 0.84) / 0.16) * Math.PI) : 0
      const recoil = settleT * 0.02 * flip.dir
      const progress = clamp01(flip.from + (flip.to - flip.from) * eased - recoil)
      const baseY = lerp(flip.startY, flip.endY, eased)
      sheetRefs.current[flip.index]?.setPose(progress, baseY)
      if (t >= 1) {
        const next = flip.dir > 0 ? flip.index + 1 : flip.index
        flipRef.current = null
        displayedRef.current = next
        setDisplayed(next)
        animatingRef.current = false
        setAnimating(false)
        onPageTurned?.()
      }
    }

    // 封面开合：按真实时间推进，低帧率下也不会卡在中途
    const cover = coverState.current
    if (cover.p !== cover.target) {
      if (!cover.startAt) {
        cover.startAt = now
        cover.startP = cover.p
      }
      const step = (now - cover.startAt) / 960
      const distance = cover.target - cover.startP
      const direction = Math.sign(distance)
      cover.p = cover.startP + direction * Math.min(Math.abs(distance), step)
      if (Math.abs(cover.target - cover.p) < 1e-4) cover.p = cover.target
      if (cover.p === cover.target && cover.reported !== cover.p) {
        cover.reported = cover.p
        onCoverSettled(cover.p === 1)
        setCoverSettled(cover.p === 1)
      }
    }
    const previewCover = coverPreviewRef.current
    const renderCoverP = previewCover ?? cover.p
    const easedCover = easeInOutCubic(renderCoverP)
    if (coverGroupRef.current) {
      coverGroupRef.current.rotation.z = easedCover * Math.PI
      coverGroupRef.current.position.y = lerp(closedCoverY, openCoverY, easedCover)
    }
    spineShellRef.current?.update(renderCoverP)

    // 左右纸堆厚度：右侧翻走一张 → 右堆减薄；落到左侧 → 左堆增厚。
    // 飞行中的那张纸不计入任何一侧，所以“左 + 右 + 空中”始终等于总厚度。
    const d = displayedRef.current
    let leftCount = d
    let rightCount = n - d
    if (flip) {
      const t = clamp01((now - flip.start) / flip.duration)
      if (flip.dir > 0) {
        rightCount = n - d - easeOutCubic(clamp01(t / 0.24))
        leftCount = d + easeInOutCubic(clamp01((t - 0.66) / 0.34))
      } else {
        leftCount = d - easeOutCubic(clamp01(t / 0.24))
        rightCount = n - d + easeInOutCubic(clamp01((t - 0.66) / 0.34))
      }
    }
    leftStackRef.current?.update(leftCount)
    rightStackRef.current?.update(rightCount)
    gutterRef.current?.update(stackTop(leftCount), stackTop(rightCount))

    // 只渲染每侧最上面的两张纸 + 正在翻的纸（软件渲染下显著省填充）
    const showLeft = renderCoverP > 0.08
    sheetRefs.current.forEach((handle, i) => {
      if (!handle) return
      const flipping = flipRef.current?.index === i
      const onLeft = i < displayedRef.current
      let visible = flipping
      if (!visible) {
        if (onLeft) visible = showLeft && i >= displayedRef.current - 2
        else visible = i <= displayedRef.current + 1
      }
      handle.setVisible(visible)
    })
  })

  const handleCoverClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    const distance = Math.abs(coverState.current.p - coverState.current.target)
    if (distance > 0.01) return
    // 只有合上的封面可以“点开”；打开后的封面/左页不再承担合书热区。
    if (coverState.current.p < 0.5) onOpenRequest()
  }

  const rightScene = displayed < n ? sheets[displayed]?.front.scene3d : undefined
  // 末尾跨页（p08 + 封底）没有右页，纸艺改由左页背面承担，仍按同一套跨页坐标渲染。
  const leftScene = !rightScene && displayed > 0 ? sheets[displayed - 1]?.back.scene3d : undefined
  const activeScene = rightScene ?? leftScene
  const activeSceneSide: PageSide = rightScene ? 'right' : 'left'
  const sceneVersion = activeScene?.version

  // 真实动画完成事件：折回 / 落定 / 展开三段落，都等动画时钟走完才推进状态机。
  const phaseCallbacks = useRef({ onPopupFolded, onPageSettled, onPopupUnfolded })
  phaseCallbacks.current = { onPopupFolded, onPageSettled, onPopupUnfolded }
  useEffect(() => {
    if (phase === 'POPUP_FOLDING' && activeScene) {
      const ms = getPopupFoldMs(activeScene)
      const id = window.setTimeout(() => phaseCallbacks.current.onPopupFolded?.(), ms)
      return () => window.clearTimeout(id)
    }
    if (phase === 'PAGE_SETTLING') {
      const id = window.setTimeout(() => phaseCallbacks.current.onPageSettled?.(), 220)
      return () => window.clearTimeout(id)
    }
    if (phase === 'POPUP_UNFOLDING' && activeScene) {
      const ms = getPopupUnfoldMs(activeScene)
      const id = window.setTimeout(() => phaseCallbacks.current.onPopupUnfolded?.(), ms)
      return () => window.clearTimeout(id)
    }
    return undefined
  }, [phase, activeScene, sceneVersion])

  // 纸艺只在“折回中 / 展开中 / 已交互 / 合书”四种状态挂载，翻纸阶段一定不在场。
  const popupClosing = phase === 'POPUP_FOLDING' || phase === 'BOOK_CLOSING'
  const showPopUp =
    coverSettled &&
    Boolean(activeScene) &&
    !flipPreview &&
    (phase === 'POPUP_FOLDING' ||
      phase === 'POPUP_UNFOLDING' ||
      phase === 'INTERACTIVE' ||
      phase === 'BOOK_CLOSING')

  const leftTop = stackTop(displayed)
  const rightTop = stackTop(n - displayed)

  return (
    <group>
      {/* 桌面 + 接触阴影：仅独立阅读页使用；并入图书馆时改由 ReadingDesk 承担 */}
      {showDesk ? (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
            <planeGeometry args={[26, 26]} />
            <meshBasicMaterial map={tableTexture} />
          </mesh>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.0015, 0]}
            scale={[2.65, 1.4, 1]}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial map={tableShadow} transparent opacity={0.85} depthWrite={false} />
          </mesh>
        </>
      ) : null}

      {/* 书脊外壳：合拢时包住书芯；打开后淡出，只留下装订沟 */}
      <SpineShell ref={spineShellRef} height={spineHeight} />

      {/* 书芯与封底之间的分离阴影缝 */}
      <BlockShadow />

      {/* 打开后的装订沟：中间自然下凹，左右纸肩在装订处轻微隆起（由 pageGeometry 负责） */}
      <BookGutter ref={gutterRef} />

      {/* 左右纸堆：厚度随翻页实时变化，切边有层线纹理 */}
      <PageStack ref={leftStackRef} side="left" />
      <PageStack ref={rightStackRef} side="right" />

      {/* 封底：独立硬质几何 */}
      <RoundedBox
        args={[PAGE_W, COVER_T, PAGE_H]}
        radius={COVER_BEVEL}
        smoothness={3}
        position={[PAGE_W / 2, COVER_T / 2, 0]}
        castShadow
        receiveShadow
        material={coverMaterials.leather}
      />
      {/* 封底内侧环衬：只在天头/地脚/书口露出的窄边可见 */}
      <mesh
        position={[PAGE_W / 2, COVER_T + 0.0012, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        renderOrder={1}
        material={coverMaterials.insideBack}
      >
        <planeGeometry args={[PAGE_W - 0.03, PAGE_H - 0.03]} />
      </mesh>

      {/* 书页 */}
      {sheets.map((sheet, i) => (
        <Sheet
          key={sheet.id}
          ref={(handle) => {
            sheetRefs.current[i] = handle
          }}
          index={i}
          front={sheet.front}
          back={sheet.back}
          accent={bookData.accentColor ?? '#b9913f'}
          seed={1200 + i * 97}
          thickness={SHEET_T}
          edgeColor={visual.paper.edgeColors[i % visual.paper.edgeColors.length]}
          restSide={i < displayed ? 'left' : 'right'}
          restBaseY={restMid(i, i < displayed ? 'left' : 'right')}
          hotspotY={hotspotY(i, i < displayed ? 'left' : 'right')}
          interactive={!animating && allowInteraction}
          onElementClick={onElementClick}
          onPointerDown={(event) => {
            event.stopPropagation()
            onDragStart(event.clientX, event.clientY)
          }}
        />
      ))}

      {/* 左页诗文文字层：前 1/3 文字带，深度测试开启，纸艺会正常遮挡它 */}
      {!animating && leftPageTexture ? (
        <mesh
          name="left-page-text"
          position={[-(SHEET_W / 2), stackTop(overlayIndex) + 0.007, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={6}
        >
          <planeGeometry args={[SHEET_W - 0.02, SHEET_H - 0.02]} />
          <meshBasicMaterial
            map={leftPageTexture}
            transparent
            toneMapped={false}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
      ) : null}

      {/* 纸艺立体场景：只读当前右页 scene3d；左右页各有自己的纸堆高度 */}
      {showPopUp && activeScene ? (
        <PopUpScene
          key={`popup-${displayed}-${activeScene.version}`}
          scene={activeScene}
          baseYLeft={leftTop + 0.004}
          baseYRight={rightTop + 0.004}
          interactive={phase === 'INTERACTIVE' && allowInteraction}
          closing={popupClosing}
          externalPulse={pulse}
          qualityTier={qualityTier}
          onHotspot={(hotspot) => onHotspotActivate?.(hotspot, displayed, activeSceneSide)}
        />
      ) : null}

      {/* 独立硬质封面：绕书脊旋转，闭合时盖在右侧 */}
      <group ref={coverGroupRef} position={[0, closedCoverY, 0]}>
        <RoundedBox
          args={[PAGE_W, COVER_T, PAGE_H]}
          radius={COVER_BEVEL}
          smoothness={3}
          position={[PAGE_W / 2, 0, 0]}
          castShadow
          receiveShadow
          material={coverMaterials.leather}
          onClick={handleCoverClick}
        />

        {/* 封面基础颜色贴图：03-cover 的皮革 + 烫金星纹（书名不在此贴图内） */}
        {coverMaterials.coverBase ? (
          <mesh
            position={[PAGE_W / 2, COVER_T / 2 + 0.0016, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            material={coverMaterials.coverBase}
            onClick={handleCoverClick}
          >
            <planeGeometry args={[PAGE_W - 0.016, PAGE_H - 0.016]} />
          </mesh>
        ) : null}

        {/* 金色烫印：书名/边框/花饰（书名由 CanvasTexture 动态绘制） */}
        <mesh
          position={[PAGE_W / 2, COVER_T / 2 + 0.0026, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={coverMaterials.gold}
          onClick={handleCoverClick}
        >
          <planeGeometry args={[PAGE_W - 0.045, PAGE_H - 0.045]} />
        </mesh>

        {/* 预留 GLB 封面摆件槽位：为空时完全不加载 */}
        <CoverModelSlot src={visual.slots.coverModel} />

        {/* 封面内侧环衬：翻开后朝上，文字不镜像 */}
        <mesh
          position={[PAGE_W / 2, -COVER_T / 2 - 0.0014, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={coverMaterials.insideFront}
          renderOrder={2}
          onClick={handleCoverClick}
        >
          <planeGeometry args={[PAGE_W - 0.03, PAGE_H - 0.03]} />
        </mesh>
      </group>
    </group>
  )
}
