import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createPaperStackTexture } from './textures'
import {
  BIND_DIP,
  COVER_T,
  GUTTER_HALF,
  PAGE_BASE_Y,
  PAGE_H,
  PAGE_W,
  SHEET_H,
  SHEET_T,
  SHEET_W,
  SPINE_DEPTH,
} from './dimensions'

/**
 * 书本的“外壳”构件：书脊、装订沟、左右纸堆。
 *
 * 与 v4 的关键差别：
 *   - v4 的书脊是一根贯穿整个跨页的 cylinderGeometry，翻开后仍横在中间。
 *   - v5 把书脊拆成两块真实结构：
 *       1) 合拢时包在书芯外侧的书脊壳（有厚度、圆角、烫金带），随封面打开淡出；
 *       2) 打开后位于中间的装订沟（纸页下凹 + 深色沟底 + 书脊衬条）。
 *     翻页用的旋转轴 / 事件 / 坐标完全不受影响：轴向仍在 x = 0，由 Book 的
 *     coverGroup 与 pageGeometry 的 θ = progress·π 负责，书脊壳只是外观。
 */

export interface SpineShellHandle {
  /** p = 封面开合进度 0..1 */
  update: (p: number) => void
}

/**
 * 书脊壳的横截面：从封底边（x=0, y=0）鼓出到 x=-SPINE_DEPTH，
 * 再回到封面边（x=0, y=height）。沿 z 方向拉伸成一条真正的圆背书脊，
 * 而不是一根贯穿跨页的圆柱。
 */
function spineShellGeometry(height: number, z0: number, z1: number, inset = 0) {
  const seg = 26
  const cols = seg + 1
  const positions = new Float32Array(cols * 2 * 3)
  const uvs = new Float32Array(cols * 2 * 2)
  const indices: number[] = []
  for (let i = 0; i < cols; i += 1) {
    const s = i / seg
    const y = s * height
    const x = -SPINE_DEPTH * Math.pow(Math.sin(Math.PI * s), 0.62) + inset
    for (let j = 0; j < 2; j += 1) {
      const p = (i * 2 + j) * 3
      positions[p] = x
      positions[p + 1] = y
      positions[p + 2] = z0 + (z1 - z0) * j
      uvs[(i * 2 + j) * 2] = s
      uvs[(i * 2 + j) * 2 + 1] = j
    }
    if (i < seg) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export const SpineShell = forwardRef<SpineShellHandle, { height: number }>(
  function SpineShell({ height }, ref) {
    const groupRef = useRef<THREE.Group>(null)

    const leather = useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          color: '#1d4434',
          roughness: 0.6,
          metalness: 0,
          transparent: true,
          opacity: 1,
          side: THREE.DoubleSide,
        }),
      [],
    )
    const gold = useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          color: '#f0cf90',
          metalness: 0.45,
          roughness: 0.34,
          transparent: true,
          opacity: 1,
          side: THREE.DoubleSide,
        }),
      [],
    )
    useEffect(
      () => () => {
        leather.dispose()
        gold.dispose()
      },
      [leather, gold],
    )

    const bodyGeo = useMemo(
      () => spineShellGeometry(height, -(PAGE_H / 2 + 0.004), PAGE_H / 2 + 0.004),
      [height],
    )
    const bandGeos = useMemo(
      () =>
        [-0.3, 0, 0.3].map((z) => spineShellGeometry(height, z - 0.007, z + 0.007, -0.0018)),
      [height],
    )
    const lineGeos = useMemo(
      () =>
        [-0.435, 0.435].map((z) => spineShellGeometry(height, z - 0.0025, z + 0.0025, -0.0008)),
      [height],
    )
    useEffect(
      () => () => {
        bodyGeo.dispose()
        bandGeos.forEach((g) => g.dispose())
        lineGeos.forEach((g) => g.dispose())
      },
      [bodyGeo, bandGeos, lineGeos],
    )

    useImperativeHandle(
      ref,
      () => ({
        update(p) {
          const group = groupRef.current
          if (!group) return
          const open = Math.max(0, Math.min(1, p / 0.46))
          const eased = open * open * (3 - 2 * open)
          const opacity = 1 - eased
          group.visible = opacity > 0.012
          group.scale.y = 1 - 0.72 * eased
          leather.opacity = opacity
          leather.depthWrite = opacity > 0.9
          gold.opacity = opacity
          gold.depthWrite = opacity > 0.9
        },
      }),
      [leather],
    )

    return (
      <group ref={groupRef} name="spine-shell">
        <mesh geometry={bodyGeo} material={leather} castShadow receiveShadow />
        {bandGeos.map((geo, index) => (
          <mesh key={`band-${index}`} geometry={geo} material={gold} castShadow />
        ))}
        {lineGeos.map((geo, index) => (
          <mesh key={`line-${index}`} geometry={geo} material={gold} />
        ))}
      </group>
    )
  },
)

/* ------------------------------------------------------------------ */
/* 左右纸堆                                                            */
/* ------------------------------------------------------------------ */

export interface PageStackHandle {
  /** count 可以为小数：翻页时纸堆厚度连续过渡 */
  update: (count: number) => void
}

export const PageStack = forwardRef<PageStackHandle, { side: 'left' | 'right' }>(
  function PageStack({ side }, ref) {
    const meshRef = useRef<THREE.Mesh>(null)
    const tex = useMemo(() => createPaperStackTexture(), [])
    const mat = useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.92,
          metalness: 0,
          color: '#ffffff',
        }),
      [tex],
    )
    useEffect(
      () => () => {
        mat.dispose()
        tex.dispose()
      },
      [mat, tex],
    )

    useImperativeHandle(
      ref,
      () => ({
        update(count) {
          const mesh = meshRef.current
          if (!mesh) return
          const thickness = Math.max(0, (count - 1) * SHEET_T)
          mesh.visible = count > 0.03 && thickness > 0.0008
          mesh.scale.y = Math.max(0.0008, thickness)
          mesh.position.y = PAGE_BASE_Y + mesh.scale.y / 2
          // 层线密度保持恒定：约 2mm 一层
          tex.repeat.set(1, Math.max(0.2, thickness / 0.05))
        },
      }),
      [tex],
    )

    return (
      <mesh
        ref={meshRef}
        position={[side === 'right' ? SHEET_W / 2 : -SHEET_W / 2, PAGE_BASE_Y, 0]}
        scale={[1, 0.001, 1]}
        visible={false}
        material={mat}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[SHEET_W - 0.004, 1, SHEET_H - 0.004]} />
      </mesh>
    )
  },
)

/* ------------------------------------------------------------------ */
/* 装订沟                                                              */
/* ------------------------------------------------------------------ */

const GUTTER_SEG = 18

export interface GutterHandle {
  update: (leftTop: number, rightTop: number) => void
}

export const BookGutter = forwardRef<GutterHandle, object>(function BookGutter(_, ref) {
  const meshRef = useRef<THREE.Mesh>(null)
  const wallRef = useRef<THREE.Mesh>(null)
  const baseStripRef = useRef<THREE.Mesh>(null)
  const geo = useMemo(() => {
    const cols = GUTTER_SEG + 1
    const positions = new Float32Array(cols * 2 * 3)
    const uvs = new Float32Array(cols * 2 * 2)
    const indices: number[] = []
    for (let i = 0; i < cols; i += 1) {
      const u = i / GUTTER_SEG
      for (let j = 0; j < 2; j += 1) {
        const idx = i * 2 + j
        uvs[idx * 2] = u
        uvs[idx * 2 + 1] = j
      }
      if (i < GUTTER_SEG) {
        const a = i * 2
        const b = a + 2
        indices.push(a, b, b + 1, a, b + 1, a + 1)
      }
    }
    const geometry = new THREE.BufferGeometry()
    const pos = new THREE.BufferAttribute(positions, 3)
    pos.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', pos)
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    return geometry
  }, [])

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#241a11',
        roughness: 0.96,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    [],
  )
  const lining = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#17382b',
        roughness: 0.72,
        metalness: 0,
      }),
    [],
  )
  useEffect(
    () => () => {
      geo.dispose()
      material.dispose()
      lining.dispose()
    },
    [geo, material, lining],
  )

  useImperativeHandle(
    ref,
    () => ({
      update(leftTop, rightTop) {
        const mesh = meshRef.current
        if (!mesh) return
        const attr = geo.getAttribute('position') as THREE.BufferAttribute
        const arr = attr.array as Float32Array
        const half = GUTTER_HALF
        for (let i = 0; i <= GUTTER_SEG; i += 1) {
          const x = -half + (i / GUTTER_SEG) * half * 2
          // 书脊两侧纸堆厚度不同时，沟底在中间极窄的一段内过渡
          const blend = Math.max(0, Math.min(1, (x + 0.012) / 0.024))
          const base = leftTop + (rightTop - leftTop) * (blend * blend * (3 - 2 * blend))
          const valley = base - BIND_DIP - 0.002 + BIND_DIP * Math.pow(Math.abs(x) / half, 2)
          for (let j = 0; j < 2; j += 1) {
            const p = (i * 2 + j) * 3
            arr[p] = x
            arr[p + 1] = valley - j * 0.0012
            arr[p + 2] = (j - 0.5) * (SHEET_H + 0.02)
          }
        }
        attr.needsUpdate = true
        geo.computeVertexNormals()
        geo.computeBoundingSphere()

        // 左右纸堆厚度不同时，纸页在书脊处会出现一段高差。
        // 用一条深绿书脊衬布把纸口断面盖住，读成真实的装订内衬，而不是裸露的纸台阶。
        const wall = wallRef.current
        if (wall) {
          const low = Math.min(leftTop, rightTop) - BIND_DIP - 0.0015
          const high = Math.max(leftTop, rightTop) - BIND_DIP - 0.0015
          const height = high - low
          wall.visible = height > 0.0025
          wall.scale.y = Math.max(0.002, height)
          wall.position.y = low + height / 2
        }
      },
    }),
    [geo],
  )

  return (
    <group>
      <mesh ref={meshRef} geometry={geo} material={material} receiveShadow />
      {/* 书脊衬布：盖住左右纸堆高差形成的纸口断面 */}
      <mesh ref={wallRef} position={[0, PAGE_BASE_Y, 0]} material={lining}>
        <boxGeometry args={[0.005, 1, SHEET_H + 0.004]} />
      </mesh>
      {/* 书脊衬条：打开后沟底的一条深绿书脊衬布，给装订一个实体底 */}
      <mesh
        ref={baseStripRef}
        position={[0, PAGE_BASE_Y - BIND_DIP - 0.006, 0]}
        material={lining}
        receiveShadow
      >
        <boxGeometry args={[GUTTER_HALF * 1.5, 0.01, PAGE_H - 0.06]} />
      </mesh>
    </group>
  )
})

/* ------------------------------------------------------------------ */
/* 书芯与封底之间的分离阴影缝                                          */
/* ------------------------------------------------------------------ */

export function BlockShadow() {
  return (
    <mesh position={[SHEET_W / 2, COVER_T + (PAGE_BASE_Y - COVER_T) / 2, 0]}>
      <boxGeometry args={[SHEET_W - 0.002, PAGE_BASE_Y - COVER_T, SHEET_H - 0.002]} />
      <meshBasicMaterial color="#20150c" transparent opacity={0.55} depthWrite={false} />
    </mesh>
  )
}

/** 打开后封面内衬（环衬）与书芯之间的浅阴影，避免两块硬壳“粘”在一起。 */
export function CoverGapShadow({ y }: { y: number }) {
  return (
    <mesh position={[PAGE_W / 2, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[PAGE_W - 0.02, PAGE_H - 0.02]} />
      <meshBasicMaterial color="#1b1209" transparent opacity={0.18} depthWrite={false} />
    </mesh>
  )
}
