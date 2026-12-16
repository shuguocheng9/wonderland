import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { Book3DElement, PageSide } from '../types'
import { createPageTexture } from './textures'
import { SHEET_H, SHEET_W } from './dimensions'
import {
  createSheetGeometries,
  updateSheetGeometry,
  type SheetGeometries,
} from './pageGeometry'

export interface SheetHandle {
  setPose: (progress: number, baseY: number) => void
  setVisible: (visible: boolean) => void
}

interface SheetProps {
  index: number
  front: import('../types').Book3DPageSide
  back: import('../types').Book3DPageSide
  accent: string
  seed: number
  thickness: number
  edgeColor: string
  restSide: PageSide
  restBaseY: number
  hotspotY: number
  interactive: boolean
  onElementClick?: (elementId: string, pageIndex: number, side: PageSide) => void
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void
}

export const Sheet = forwardRef<SheetHandle, SheetProps>(function Sheet(
  {
    index,
    front,
    back,
    accent,
    seed,
    thickness,
    edgeColor,
    restSide,
    restBaseY,
    hotspotY,
    interactive,
    onElementClick,
    onPointerDown,
  },
  ref,
) {
  const groupRef = useRef<THREE.Group>(null)

  // 56 × 20 段：沿页宽足以表达弧面，沿页高足以表现纸角与鞍形；
  // 顶点总数仍只有约 1200/张，软件渲染下也不会成为瓶颈。
  const geoms = useMemo<SheetGeometries>(() => createSheetGeometries(56, 20), [])

  const textures = useMemo(() => {
    const frontTex = createPageTexture(front, {
      accent,
      seed,
      pageNumber: front.pageNumber ?? index * 2 + 1,
      variant: index * 2,
    })
    // 纸背只保留纸张肌理，文字交给左页文字层，避免镜像重影
    const backTex = createPageTexture(
      { ...back, title: undefined, subtitle: undefined, body: undefined },
      {
        accent,
        seed: seed + 41,
        pageNumber: back.pageNumber ?? index * 2 + 2,
        variant: index * 2 + 1,
      },
    )
    return { frontTex, backTex }
  }, [front, back, accent, seed, index])

  const materials = useMemo(() => {
    // 纸页使用无光照材质 + 顶点明暗：文字不会被强光洗白，弯曲仍有体积感
    const frontMat = new THREE.MeshBasicMaterial({
      map: textures.frontTex,
      color: '#f2e6c9',
      side: THREE.FrontSide,
      vertexColors: true,
      toneMapped: false,
    })
    // 背面网格已反转绕序，因此同样用 FrontSide：
    // 右页时朝下（被正面遮住），翻到左侧后朝上，正好显示纸背。
    const backMat = new THREE.MeshBasicMaterial({
      map: textures.backTex,
      color: '#ecdfc0',
      side: THREE.FrontSide,
      vertexColors: true,
      toneMapped: false,
    })
    const edgeMat = new THREE.MeshBasicMaterial({
      color: edgeColor,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    return { frontMat, backMat, edgeMat }
  }, [textures, edgeColor])

  useEffect(() => {
    return () => {
      textures.frontTex.dispose()
      textures.backTex.dispose()
      materials.frontMat.dispose()
      materials.backMat.dispose()
      materials.edgeMat.dispose()
    }
  }, [textures, materials])

  useEffect(() => {
    return () => {
      geoms.front.dispose()
      geoms.back.dispose()
      geoms.edge.dispose()
    }
  }, [geoms])

  useImperativeHandle(
    ref,
    () => ({
      setPose(progress, baseY) {
        updateSheetGeometry(geoms, {
          progress,
          width: SHEET_W,
          height: SHEET_H,
          thickness,
          baseY,
        })
      },
      setVisible(visible) {
        if (groupRef.current) groupRef.current.visible = visible
      },
    }),
    [geoms, thickness],
  )

  // 静止姿态：progress 0 在右，1 在左
  useEffect(() => {
    updateSheetGeometry(geoms, {
      progress: restSide === 'left' ? 1 : 0,
      width: SHEET_W,
      height: SHEET_H,
      thickness,
      baseY: restBaseY,
    })
  }, [geoms, restSide, restBaseY, thickness])

  const interactiveSide: PageSide = restSide === 'right' ? 'right' : 'left'
  // 有立体纸艺的场景由可见几何直接拾取，纸面不再铺透明命中片，避免遮挡诗句带
  const elements: Book3DElement[] =
    interactiveSide === 'right'
      ? front.scene3d
        ? []
        : front.elements ?? []
      : back.scene3d
        ? []
        : back.elements ?? []

  return (
    <group ref={groupRef}>
      <mesh
        geometry={geoms.front}
        material={materials.frontMat}
        castShadow
        receiveShadow
        frustumCulled={false}
        onPointerDown={onPointerDown}
      />
      <mesh
        geometry={geoms.back}
        material={materials.backMat}
        castShadow
        receiveShadow
        frustumCulled={false}
        onPointerDown={onPointerDown}
      />
      <mesh
        geometry={geoms.edge}
        material={materials.edgeMat}
        castShadow
        frustumCulled={false}
        onPointerDown={onPointerDown}
      />

      {interactive &&
        elements.map((el) => {
          const w = el.w ?? 0.26
          const h = el.h ?? 0.13
          const x = interactiveSide === 'right' ? el.x * SHEET_W : (el.x - 1) * SHEET_W
          const z = (el.y - 0.5) * SHEET_H
          return (
            <mesh
              key={el.id}
              position={[x, hotspotY, z]}
              rotation={[-Math.PI / 2, 0, 0]}
              renderOrder={5}
              onPointerDown={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation()
                onElementClick?.(el.id, index, interactiveSide)
              }}
              onPointerOver={() => {
                document.body.style.cursor = 'pointer'
              }}
              onPointerOut={() => {
                document.body.style.cursor = ''
              }}
            >
              <planeGeometry args={[w * SHEET_W, h * SHEET_H]} />
              <meshBasicMaterial
                transparent
                opacity={0.001}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          )
        })}
    </group>
  )
})
