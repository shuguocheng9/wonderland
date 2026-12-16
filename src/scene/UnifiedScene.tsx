import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { QualityTier } from '../engine/contracts'
import { LibraryLighting } from '../engine/shared/Lighting'
import { getQualitySettings } from '../engine/shared/quality'
import { PerfSampler } from '../engine/shared/PerfSampler'
import { perfState } from '../engine/shared/perf'
import { LibraryRoom } from '../engine/library/room/LibraryRoom'
import { DustMotes } from '../engine/library/effects/DustMotes'
import { CategoryShelf } from './CategoryShelf'
import { BookRig } from './BookRig'
import { CameraRig } from './CameraRig'
import { FlowDirector } from './FlowDirector'
import { ReadingDesk } from './EnvironmentSlots'
import { ReadingRoom } from './ReadingRoom'
import { PORTRAIT_BOOK_SCALE } from '../flow/config'
import { getHotspotChips, getSheetCount } from '../flow/bookData'
import { useFlowStore } from '../flow/flow-store'
import { debugState, publishDebug } from '../flow/debug'
import { useLocaleStore } from '../scene-stage/locale-store'
import type { Locale } from '../engine/contracts'
import type { BookMeta } from '../content/catalog'

function project(
  vector: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
) {
  const ndc = vector.clone().project(camera)
  return {
    x: Math.round(((ndc.x + 1) / 2) * width),
    y: Math.round(((1 - ndc.y) / 2) * height),
    visible: ndc.z > -1 && ndc.z < 1 && Math.abs(ndc.x) < 1.1 && Math.abs(ndc.y) < 1.1,
  }
}

function projectHotspots(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  bookId: string | null,
  sheetIndex: number,
) {
  const meta = new Map(
    getHotspotChips(bookId, sheetIndex).map((chip) => [
      chip.objectId,
      { label: chip.label, kind: chip.kind },
    ]),
  )
  const boxes = new Map<string, THREE.Box3>()
  scene.traverse((object) => {
    const id = object.userData?.hotspotVisual as string | undefined
    if (!id || boxes.has(id)) return
    const box = new THREE.Box3().setFromObject(object)
    if (!box.isEmpty()) boxes.set(id, box)
  })
  const result: Array<Record<string, unknown>> = []
  for (const [objectId, item] of meta) {
    const box = boxes.get(objectId)
    if (!box) continue
    const center = box.getCenter(new THREE.Vector3())
    const foot = new THREE.Vector3(center.x, box.min.y, center.z)
    result.push({
      objectId,
      label: item.label,
      kind: item.kind,
      base: project(foot, camera, width, height),
      center: project(center, camera, width, height),
    })
  }
  return result
}

export function UnifiedScene({ qualityTier }: { qualityTier: QualityTier }) {
  const settings = getQualitySettings(qualityTier)
  const phase = useFlowStore((state) => state.phase)
  const categoryId = useFlowStore((state) => state.categoryId)
  const bookId = useFlowStore((state) => state.bookId)
  const bookPage = useFlowStore((state) => state.bookPage)
  const readingEnv = useFlowStore((state) => state.readingEnv)
  const coverOpen = useFlowStore((state) => state.coverOpen)
  const closingSettled = useFlowStore((state) => state.closingSettled)
  const pulse = useFlowStore((state) => state.pulse)
  const selectBook = useFlowStore((state) => state.selectBook)
  const locale = useLocaleStore((state) => state.locale) as Locale
  const size = useThree((state) => state.size)
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const gl = useThree((state) => state.gl)
  const threeScene = useThree((state) => state.scene)

  const inBookFlow = phase !== 'LIBRARY' && phase !== 'CATEGORY'
  const portrait = size.width < size.height
  const stageScale = portrait ? PORTRAIT_BOOK_SCALE : 1
  const sheetCount = getSheetCount(bookId)

  useEffect(() => {
    perfState.quality = qualityTier
  }, [qualityTier])

  // 验收探针：用与点击完全一致的「可见几何最近命中」规则做射线测试。
  useEffect(() => {
    const probe = (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      )
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(ndc, camera)
      const hits = raycaster.intersectObjects(threeScene.children, true)
      for (const hit of hits) {
        let node: THREE.Object3D | null = hit.object
        while (node) {
          const id = node.userData?.hotspotVisual
          if (typeof id === 'string') return { objectId: id, distance: hit.distance }
          node = node.parent
        }
      }
      return null
    }
    ;(window as unknown as { __probeHotspot?: typeof probe }).__probeHotspot = probe
    // QA 探针：只读场景引用，用于统计 drawcall / 书本屏幕占比，不参与渲染逻辑
    ;(window as unknown as { __wonderlandScene?: THREE.Scene }).__wonderlandScene = threeScene
  }, [gl, camera, threeScene])
  const handleSelect = (meta: BookMeta) => {
    ;(window as unknown as { __lastUiAction?: unknown }).__lastUiAction = {
      action: `book:${meta.bookId}`,
      at: performance.now(),
    }
    const store = useFlowStore.getState()
    const accepted = selectBook(meta.bookId)
    if (!accepted) {
      const reason = store.lastReject?.reason ?? '这本书暂时不能打开'
      store.showToast(reason)
    }
  }

  useFrame((state) => {
    debugState.phase = phase
    debugState.categoryId = categoryId
    debugState.bookPage = bookPage
    debugState.sheetCount = sheetCount
    debugState.coverOpen = useFlowStore.getState().coverOpen
    debugState.lastReject = useFlowStore.getState().lastReject
    debugState.lastInteraction = useFlowStore.getState().lastInteraction
    debugState.perf = {
      fps: perfState.fps,
      frameMs: perfState.frameMs,
      p50Ms: perfState.p50Ms,
      p95Ms: perfState.p95Ms,
      maxMs: perfState.maxMs,
      longFrames: perfState.longFrames,
      drawCalls: perfState.drawCalls,
      triangles: perfState.triangles,
      textures: perfState.textures,
      geometries: perfState.geometries,
      programs: perfState.programs,
      shadows: perfState.shadows,
      quality: perfState.quality,
    }
    debugState.hotspots =
      phase === 'INTERACTIVE' || phase === 'POPUP_UNFOLDING'
        ? projectHotspots(
            state.scene,
            camera,
            state.size.width,
            state.size.height,
            bookId,
            bookPage,
          )
        : []
    const rig = state.scene.getObjectByName('book-rig')
    if (rig && inBookFlow) {
      const box = new THREE.Box3()
      rig.updateWorldMatrix(true, true)
      rig.traverseVisible((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh || !mesh.geometry) return
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const local = mesh.geometry.boundingBox
        if (!local) return
        box.union(local.clone().applyMatrix4(mesh.matrixWorld))
      })
      if (!box.isEmpty()) {
        let minX = Infinity
        let minY = Infinity
        let maxX = -Infinity
        let maxY = -Infinity
        const corners: THREE.Vector3[] = []
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              corners.push(new THREE.Vector3(x, y, z))
            }
          }
        }
        for (const corner of corners) {
          const ndc = corner.project(camera)
          const sx = ((ndc.x + 1) / 2) * state.size.width
          const sy = ((1 - ndc.y) / 2) * state.size.height
          minX = Math.min(minX, sx)
          minY = Math.min(minY, sy)
          maxX = Math.max(maxX, sx)
          maxY = Math.max(maxY, sy)
        }
        debugState.bookScreen = {
          x: Math.round(minX),
          y: Math.round(minY),
          w: Math.round(maxX - minX),
          h: Math.round(maxY - minY),
          viewport: { width: state.size.width, height: state.size.height },
          orientation: portrait ? 'portrait' : 'landscape',
          inside:
            minX >= -1 &&
            minY >= -1 &&
            maxX <= state.size.width + 1 &&
            maxY <= state.size.height + 1,
        }
      }
    } else {
      debugState.bookScreen = null
    }
    const leftPageText = state.scene.getObjectByName('left-page-text')
    debugState.leftPage = leftPageText
      ? project(
          new THREE.Vector3().setFromMatrixPosition(leftPageText.matrixWorld),
          camera,
          state.size.width,
          state.size.height,
        )
      : null
    publishDebug()
  })

  const shelfVisible = phase === 'CATEGORY' || phase === 'BOOK_SELECTED'

  return (
    <>
      <PerfSampler />

      {/* 图书馆几何只在大厅机位存在：分类页已换成 01-shelf 官方底图（DOM），
          进入阅读后连灯带几何一起卸载，避免巨架背景压在新底图上 */}
      {!readingEnv ? (
        <>
          <fog attach="fog" args={['#251d14', 22, 60]} />
          <LibraryLighting quality={settings} />
          {phase === 'LIBRARY' ? (
            <>
              <LibraryRoom quality={settings} />
              <DustMotes reducedMotion={false} count={Math.round(settings.dustCount * 0.5)} />
            </>
          ) : null}
        </>
      ) : null}

      <ReadingRoom visible={readingEnv} />

      {shelfVisible ? (
        <CategoryShelf
          categoryId={categoryId}
          locale={locale}
          selectedBookId={bookId}
          onSelect={handleSelect}
        />
      ) : null}

      {inBookFlow ? (
        <BookRig
          phase={phase}
          bookPage={bookPage}
          coverOpen={coverOpen}
          closingSettled={closingSettled}
          pulse={pulse}
          stageScale={stageScale}
          qualityTier={qualityTier}
        />
      ) : null}

      <ReadingDesk visible={readingEnv} />

      <CameraRig phase={phase} />
      <FlowDirector />
      <group visible={false} userData={{ width: size.width, height: size.height }} />
    </>
  )
}
