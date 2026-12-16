import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Edges, RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { PageScene3D, Scene3DHotspot, Scene3DObject } from '../types'
import { SHEET_H, SHEET_W } from './dimensions'
import type { QualityTier } from '../../engine/contracts'

/**
 * 纸艺立体场景：只读取 content-v2 的 scene3d 标准结构。
 *
 * v5 的两点结构变化：
 *   1) 左右两页各有自己的纸堆高度，物件按所在页取各自基准面；
 *   2) 场景固定占书页后 2/3，前 1/3 留给诗句/拼音/意译/解释文字带。
 * 物件仍是“纸艺机关”：每件有铰链（fold）、独立层高（position.z）与收回层级，
 * 不是把参考图当静态背景；人物/月亮/建筑都由作者轮廓（Lathe / Extrude / Shape）
 * 建模，不用球体圆柱方块直接充当最终造型。
 */

interface PopUpSceneProps {
  scene: PageScene3D
  baseYLeft: number
  baseYRight: number
  interactive: boolean
  /** 后退翻页时按层收回，而不是直接卸载 */
  closing?: boolean
  /** 外层 HUD 触发指定物件脉冲。 */
  externalPulse?: { objectId: string; nonce: number } | null
  onHotspot?: (hotspot: Scene3DHotspot, object: Scene3DObject) => void
  /** 低档：裁掉云/星/挂轴等装饰件，保留可点击主物件。 */
  qualityTier?: QualityTier
}

const SPREAD_MARGIN = 0.025
const MAP_W = SHEET_W * 2 - SPREAD_MARGIN * 2
const MAP_H = SHEET_H * 0.94
const MAP_SHIFT_Z = 0.02
/** 纸艺离页高度系数：v7 抬高到 0.55，让前中远景有真实高差。 */
const DEPTH_SCALE = 0.55

/**
 * 收回层级：按纸艺离页面的高度分 4 层，展开时由后往前立起、收回时由前往后折回，
 * 因此正反两个方向都保持“先立后倒 / 先倒后落”的分层时序。
 */
function retractLayer(object: Scene3DObject) {
  const z = object.position.z
  if (z >= 0.34) return 0
  if (z >= 0.16) return 1
  if (z >= 0.05) return 2
  return 3
}

const RETRACT_DELAY = [0, 220, 480, 760]
const RETRACT_DURATION = [560, 600, 640, 700]

/** 整幕纸艺完全折回所需时间（真实动画时长，供状态机等待“收回完成”）。 */
export function getPopupFoldMs(scene: PageScene3D): number {
  let max = 0
  for (const object of scene.objects) {
    const layer = retractLayer(object)
    max = Math.max(max, RETRACT_DELAY[layer] + RETRACT_DURATION[layer])
  }
  return max
}

/** 整幕纸艺逐层展开完成所需时间（背板/天空按 76° 立起也算在内）。 */
export function getPopupUnfoldMs(scene: PageScene3D): number {
  let max = 0
  for (const object of scene.objects) {
    const id = `${object.objectId} ${object.animationKey ?? ''}`.toLowerCase()
    const isBackdrop = /sky|backdrop|wall/.test(id)
    const isFlatEffect = /frost|light-spread|floor|ground|snow/.test(id)
    if (isFlatEffect) continue
    if (isBackdrop) {
      max = Math.max(max, 320 + 900)
      continue
    }
    if (object.fold.initialState === 'open') continue
    max = Math.max(max, object.fold.delayMs + object.fold.durationMs)
  }
  return max
}

/**
 * 纸艺展开的时钟。正常运行时直接读 performance.now()；
 * QA 可通过 window.__expandClock 注入固定时间，逐帧截取“逐层展开”的证据。
 */
function nowMs() {
  const override = (window as unknown as { __expandClock?: number }).__expandClock
  return typeof override === 'number' ? override : performance.now()
}

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const deg = (value: number) => (value * Math.PI) / 180
const minSize = (w: number, h: number) => Math.min(w, h)

function tint(hex: string, amount: number) {
  const color = new THREE.Color(hex)
  if (amount >= 0) color.lerp(new THREE.Color('#ffffff'), amount)
  else color.lerp(new THREE.Color('#000000'), -amount)
  return `#${color.getHexString()}`
}

/** 把跨页归一化坐标映射到世界坐标；横向按“所属页面”夹紧，纸艺不会越过书口。 */
function objectWorldPosition(object: Scene3DObject) {
  const w = object.size.w * MAP_W
  const halfSpread = MAP_W / 2
  const onLeft = object.position.x < 0.5
  let x = (object.position.x - 0.5) * MAP_W
  const margin = 0.012
  const limitMin = onLeft ? -halfSpread + w / 2 + margin : margin + w / 2
  const limitMax = onLeft ? -margin - w / 2 : halfSpread - w / 2 - margin
  if (limitMin <= limitMax) {
    x = Math.min(limitMax, Math.max(limitMin, x))
  } else {
    // 物件比半页还宽：居中在半页里，并对齐到最靠内的一侧
    x = onLeft ? -halfSpread / 2 - w / 2 : halfSpread / 2 + w / 2
    if (onLeft) x = Math.max(-halfSpread + w / 2, x)
    else x = Math.min(halfSpread - w / 2, x)
  }
  const z = (object.position.y - 0.5) * MAP_H + MAP_SHIFT_Z
  const lift = object.position.z * DEPTH_SCALE
  return { x, z, lift }
}

/* ------------------------------- 背板纸墙 -------------------------------- */

/**
 * 背板不再用整幅绘制贴图，而是用纸板拼出来：
 *   - 夜空：深蓝卡纸 + 一层纸山脊 + 若干独立纸星；
 *   - 室内：夯土色卡纸 + 木梁/立柱 + 踢脚纸带。
 * 这样每一块都是独立几何，换页/收回时能跟着折轴一起动作，不是一张图片贴在页面上。
 */
function PaperBackdrop({
  w,
  h,
  variant,
  color,
  edge,
  lowDetail,
}: {
  w: number
  h: number
  variant: 'sky' | 'interior'
  color: string
  edge: string
  lowDetail: boolean
}) {
  const panel = variant === 'interior' ? tint(color, 0.08) : tint(color, -0.1)
  const beam = tint(edge, -0.1)
  const panelH = h * 0.88
  // 背板是一张“撕边卡纸”：顶边起伏，而不是一块方板
  const panelShape = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-w / 2, 0)
    s.lineTo(-w / 2, panelH * 0.92)
    s.quadraticCurveTo(-w * 0.32, panelH * 1.12, -w * 0.08, panelH * 0.98)
    s.quadraticCurveTo(w * 0.12, panelH * 0.84, w * 0.32, panelH * 1.04)
    s.quadraticCurveTo(w * 0.44, panelH * 1.12, w / 2, panelH * 0.94)
    s.lineTo(w / 2, 0)
    s.closePath()
    return s
  }, [w, panelH])
  const stars = useMemo(
    () =>
      Array.from({ length: lowDetail ? 0 : 14 }, (_, i) => {
        const seed = ((i * 2654435761) % 1000) / 1000
        const seed2 = ((i * 40503) % 997) / 997
        return {
          x: (seed - 0.5) * w * 0.88,
          y: panelH * (0.1 + seed2 * 0.66),
          r: Math.min(w, h) * (0.007 + ((i * 7) % 5) * 0.0018),
        }
      }),
    [w, h, panelH, lowDetail],
  )
  return (
    <group position={[0, 0, h / 2]}>
      <group rotation={[-Math.PI / 2, 0, 0]}>
        {/* 撕边卡纸底板：先平铺在页面上，再随折轴立起；有厚度，不是零厚度贴片 */}
        <mesh position={[0, 0, -0.004]} castShadow={false} receiveShadow>
          <extrudeGeometry args={[panelShape, { depth: 0.007, bevelEnabled: false }]} />
          <meshStandardMaterial
            color={panel}
            roughness={0.94}
            metalness={0}
            emissive={variant === 'interior' ? '#3a2412' : '#15294a'}
            emissiveIntensity={variant === 'interior' ? 0.24 : 0.5}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* 顶边压条：让撕边有纸的厚度 */}
        <mesh position={[0, panelH * 0.9, 0.006]}>
          <boxGeometry args={[w * 0.98, panelH * 0.022, 0.004]} />
          <meshStandardMaterial color={tint(panel, 0.18)} roughness={0.9} />
        </mesh>

        {variant === 'interior' ? (
          <>
            {/* 横梁 + 两根立柱 + 踢脚：堆叠纸板 */}
            <mesh position={[0, panelH * 0.9, 0.01]}>
              <boxGeometry args={[w * 1.0, panelH * 0.07, 0.016]} />
              <meshStandardMaterial color={beam} roughness={0.88} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * w * 0.34, panelH * 0.46, 0.008]}>
                <boxGeometry args={[w * 0.032, panelH * 0.86, 0.014]} />
                <meshStandardMaterial color={beam} roughness={0.9} />
              </mesh>
            ))}
            <mesh position={[0, panelH * 0.04, 0.008]}>
              <boxGeometry args={[w, panelH * 0.07, 0.012]} />
              <meshStandardMaterial color={beam} roughness={0.9} />
            </mesh>
            {/* 夯土墙的纸条纹理，不是贴图 */}
            {Array.from({ length: lowDetail ? 3 : 5 }, (_, i) => (
              <mesh key={`strip-${i}`} position={[0, panelH * (0.16 + i * 0.15), 0.005]}>
                <boxGeometry args={[w * 0.88, panelH * 0.008, 0.004]} />
                <meshStandardMaterial color={tint(panel, 0.12)} roughness={0.96} />
              </mesh>
            ))}
          </>
        ) : (
          <>
            {/* 纸山脊：两层错位剪影 */}
            {[0, 1].map((layer) => (
              <mesh key={layer} position={[0, panelH * (0.1 + layer * 0.08), 0.008 + layer * 0.002]}>
                <extrudeGeometry
                  args={[
                    (() => {
                      const s = new THREE.Shape()
                      const width = w * (1.0 - layer * 0.14)
                      s.moveTo(-width / 2, 0)
                      const peaks = 5
                      for (let i = 1; i <= peaks; i += 1) {
                        const x0 = -width / 2 + (width / peaks) * (i - 1)
                        const x1 = -width / 2 + (width / peaks) * i
                        s.lineTo((x0 + x1) / 2, panelH * (0.12 + ((i + layer) % 3) * 0.06))
                        s.lineTo(x1, 0)
                      }
                      s.lineTo(width / 2, 0)
                      s.closePath()
                      return s
                    })(),
                    { depth: 0.004, bevelEnabled: false },
                  ]}
                />
                <meshStandardMaterial
                  color={tint(panel, layer ? 0.2 : 0.08)}
                  roughness={0.95}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ))}
            {stars.map((star, i) => (
              <mesh key={i} position={[star.x, star.y, 0.016]}>
                <circleGeometry args={[star.r, 6]} />
                <meshBasicMaterial color="#fff4d6" transparent opacity={0.9} side={THREE.DoubleSide} />
              </mesh>
            ))}
          </>
        )}
      </group>
    </group>
  )
}

/* ------------------------------- 通用几何 -------------------------------- */

function latheFrom(points: Array<[number, number]>, segments = 22) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)),
    segments,
  )
}

function starShape(outer: number, inner: number) {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return shape
}

/* ------------------------------- 模型 ---------------------------------- */

/** 李白：长袍用旋转体轮廓，头用带下巴的旋转体，袖子是喇叭形旋转体。 */
function PoetFigure({
  object,
  w,
  h,
  pulse,
}: {
  object: Scene3DObject
  w: number
  h: number
  pulse: number
}) {
  const root = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const arm = useRef<THREE.Group>(null)
  const pulseAt = useRef(0)
  useEffect(() => {
    if (pulse) pulseAt.current = performance.now()
  }, [pulse])

  const lookUp = (object.animationKey ?? '').includes('look-up')
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const env = Math.max(0, 1 - (performance.now() - pulseAt.current) / 1200)
    const base = lookUp ? -0.3 : 0.16
    if (head.current) {
      // 点击诗人后抬头：转动轴在颈部，靠 rotation.x 负值把头抬起来
      const raise = env > 0 ? (lookUp ? -0.2 : -0.52) : 0
      head.current.rotation.x = lerp(head.current.rotation.x, base + raise, 0.12)
      head.current.rotation.z = Math.sin(t * 0.9) * 0.02
    }
    if (root.current) root.current.rotation.z = Math.sin(t * 0.7) * 0.008
    if (arm.current) arm.current.rotation.z = -0.05 + Math.sin(t * 0.8) * 0.015
  })

  const robe = tint(object.visual.fill, -0.1)
  const robeBack = tint(object.visual.fill, -0.26)
  const trim = object.visual.edge
  const skin = '#efd3b1'
  const ink = '#2b2521'
  const bodyH = h * 0.76
  const headH = h * 0.2
  const faceR = w * 0.088
  const faceRy = headH * 0.46

  // 纸板袍身轮廓：前后两层纸板，后层略小，边缘能看到纸的厚度
  const robeGeo = useMemo(() => {
    const s = new THREE.Shape()
    const hem = w * 0.25
    const waist = w * 0.148
    const shoulder = w * 0.158
    s.moveTo(-hem, 0)
    s.quadraticCurveTo(-hem * 0.99, bodyH * 0.24, -waist, bodyH * 0.5)
    s.quadraticCurveTo(-shoulder * 0.99, bodyH * 0.71, -shoulder, bodyH * 0.84)
    s.quadraticCurveTo(-shoulder * 0.72, bodyH * 0.93, -w * 0.048, bodyH * 0.955)
    s.lineTo(w * 0.048, bodyH * 0.955)
    s.quadraticCurveTo(shoulder * 0.72, bodyH * 0.93, shoulder, bodyH * 0.84)
    s.quadraticCurveTo(shoulder * 0.99, bodyH * 0.71, waist, bodyH * 0.5)
    s.quadraticCurveTo(hem * 0.99, bodyH * 0.24, hem, 0)
    s.quadraticCurveTo(0, -bodyH * 0.028, -hem, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.0045, bevelEnabled: false, curveSegments: 10 })
  }, [w, bodyH])

  // 宽袖：折向前方的一片纸，不是圆柱
  const sleeveGeo = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(0, 0)
    s.lineTo(-w * 0.008, -h * 0.14)
    s.quadraticCurveTo(-w * 0.09, -h * 0.235, -w * 0.168, -h * 0.2)
    s.quadraticCurveTo(-w * 0.14, -h * 0.08, -w * 0.046, h * 0.01)
    s.quadraticCurveTo(-w * 0.02, h * 0.03, 0, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false, curveSegments: 8 })
  }, [w, h])

  const faceGeo = useMemo(() => {
    const s = new THREE.Shape()
    s.absellipse(0, 0, faceR, faceRy, 0, Math.PI * 2, false, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false, curveSegments: 18 })
  }, [faceR, faceRy])

  const hairGeo = useMemo(() => {
    const s = new THREE.Shape()
    s.absellipse(0, faceRy * 0.16, faceR * 1.03, faceRy * 1.02, 0, Math.PI * 2, false, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.0042, bevelEnabled: false, curveSegments: 18 })
  }, [faceR, faceRy])

  const hatGeo = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-w * 0.075, 0)
    s.lineTo(w * 0.075, 0)
    s.lineTo(w * 0.058, h * 0.052)
    s.quadraticCurveTo(0, h * 0.066, -w * 0.058, h * 0.052)
    s.lineTo(-w * 0.075, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false, curveSegments: 8 })
  }, [w, h])

  return (
    <group ref={root} rotation={[-0.08, 0, 0]}>
      {/* 袍身：后层纸板略小，正面看到一圈纸边 */}
      <mesh
        geometry={robeGeo}
        position={[0, 0, -0.012]}
        scale={[0.965, 0.985, 1]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={robeBack} roughness={0.92} />
      </mesh>
      <mesh geometry={robeGeo} castShadow receiveShadow>
        <meshStandardMaterial color={robe} roughness={0.9} />
      </mesh>
      {/* 中缝折线 */}
      <mesh position={[0, bodyH * 0.46, 0.0052]}>
        <planeGeometry args={[w * 0.004, bodyH * 0.9]} />
        <meshBasicMaterial color={robeBack} transparent opacity={0.5} />
      </mesh>
      {/* 交领 */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * w * 0.032, bodyH * 0.77, 0.0062]}
          rotation={[0, 0, side * 0.42]}
        >
          <planeGeometry args={[w * 0.032, bodyH * 0.24]} />
          <meshStandardMaterial color={trim} roughness={0.85} />
        </mesh>
      ))}
      {/* 腰带与垂带 */}
      <mesh position={[0, bodyH * 0.5, 0.0058]}>
        <boxGeometry args={[w * 0.315, h * 0.02, 0.004]} />
        <meshStandardMaterial color="#7d3f34" roughness={0.7} />
      </mesh>
      <mesh position={[0, bodyH * 0.44, 0.0062]}>
        <boxGeometry args={[w * 0.026, bodyH * 0.16, 0.003]} />
        <meshStandardMaterial color="#8a4a3c" roughness={0.75} />
      </mesh>
      {/* 宽袖：左右两片折纸，右袖带极轻微摆动 */}
      <mesh
        geometry={sleeveGeo}
        position={[-w * 0.135, bodyH * 0.84, 0.012]}
        rotation={[0, 0.12, 0.06]}
        castShadow
      >
        <meshStandardMaterial color={robe} roughness={0.92} side={THREE.DoubleSide} />
      </mesh>
      <group ref={arm} position={[w * 0.135, bodyH * 0.84, 0.012]}>
        <mesh
          geometry={sleeveGeo}
          scale={[-1, 1, 1]}
          rotation={[0, -0.12, 0.06]}
          castShadow
        >
          <meshStandardMaterial color={robe} roughness={0.92} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {/* 交叠在袖中的手 */}
      <mesh position={[0, bodyH * 0.57, 0.018]} rotation={[0, 0, 0.2]}>
        <planeGeometry args={[w * 0.075, h * 0.028]} />
        <meshStandardMaterial color={skin} roughness={0.8} />
      </mesh>
      {/* 颈 */}
      <mesh position={[0, bodyH * 0.955, 0.004]}>
        <boxGeometry args={[w * 0.038, h * 0.05, 0.006]} />
        <meshStandardMaterial color={skin} roughness={0.8} />
      </mesh>
      {/* 头部：纸板脸 + 头发 + 幞头 + 胡须 */}
      <group ref={head} position={[0, bodyH * 0.97, 0.008]}>
        <mesh geometry={hairGeo} position={[0, faceRy * 0.95, 0]} castShadow>
          <meshStandardMaterial color={ink} roughness={0.85} />
        </mesh>
        <mesh geometry={faceGeo} position={[0, faceRy * 1.02, 0.0045]} castShadow>
          <meshStandardMaterial color={skin} roughness={0.82} />
        </mesh>
        <mesh geometry={hatGeo} position={[0, faceRy * 1.92, 0.004]} castShadow>
          <meshStandardMaterial color={ink} roughness={0.8} />
        </mesh>
        <mesh position={[0, faceRy * 2.0, 0.0095]}>
          <boxGeometry args={[w * 0.12, h * 0.008, 0.003]} />
          <meshStandardMaterial color="#c9a468" roughness={0.4} metalness={0.5} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * faceR * 0.42, faceRy * 1.1, 0.0102]}>
            <circleGeometry args={[w * 0.0095, 10]} />
            <meshBasicMaterial color={ink} />
          </mesh>
        ))}
        {[-1, 1].map((side) => (
          <mesh
            key={`brow-${side}`}
            position={[side * faceR * 0.46, faceRy * 1.36, 0.0102]}
            rotation={[0, 0, side * 0.1]}
          >
            <planeGeometry args={[w * 0.032, h * 0.006]} />
            <meshBasicMaterial color={ink} />
          </mesh>
        ))}
        {[-1, 1].map((side) => (
          <mesh
            key={`stache-${side}`}
            position={[side * faceR * 0.3, faceRy * 0.62, 0.0105]}
            rotation={[0, 0, side * 0.32]}
          >
            <planeGeometry args={[w * 0.03, h * 0.0045]} />
            <meshBasicMaterial color="#3a332c" />
          </mesh>
        ))}
      </group>
      {/* 底座折片：人物是立在折轴上的纸片 */}
      {[-1, 1].map((side) => (
        <mesh
          key={`tab-${side}`}
          position={[side * w * 0.1, 0.0025, w * 0.075]}
          rotation={[-Math.PI / 2, 0, side * 0.18]}
        >
          <planeGeometry args={[w * 0.07, w * 0.12]} />
          <meshStandardMaterial color={trim} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}

/** 木窗棂：外框 + 井字格 + 半透窗纸 + 冷月光 + 两扇可开合的木窗扇。 */
function LatticeWindow({
  object,
  w,
  h,
  pulse,
}: {
  object: Scene3DObject
  w: number
  h: number
  pulse: number
}) {
  const glow = useRef<THREE.MeshBasicMaterial>(null)
  const leftPanel = useRef<THREE.Group>(null)
  const rightPanel = useRef<THREE.Group>(null)
  // 0 = 窗扇关着；1 = 完全打开。点一次开、再点一次关。
  const open = useRef(0)
  const target = useRef(0)
  const lastPulse = useRef(0)
  useEffect(() => {
    if (!pulse || pulse === lastPulse.current) return
    lastPulse.current = pulse
    target.current = target.current > 0.5 ? 0 : 1
  }, [pulse])
  useFrame((_state, delta) => {
    const step = Math.min(delta, 0.08) * 2.4
    const diff = target.current - open.current
    open.current += Math.sign(diff) * Math.min(Math.abs(diff), step)
    const angle = open.current * 1.92
    if (leftPanel.current) leftPanel.current.rotation.y = -angle
    if (rightPanel.current) rightPanel.current.rotation.y = angle
    if (glow.current) glow.current.opacity = 0.2 + open.current * 0.42
  })
  const wood = object.visual.fill
  const edge = object.visual.edge
  const bar = w * 0.028
  const cols = 4
  const rows = 6
  return (
    <group>
      {/* 窗纸 / 月光背板 */}
      <mesh position={[0, h * 0.5, -h * 0.012]}>
        <planeGeometry args={[w * 0.93, h * 0.95]} />
        <meshBasicMaterial ref={glow} color="#cfe3ff" transparent opacity={0.2} depthWrite={false} />
      </mesh>
      {/* 外框 */}
      <mesh position={[0, h * 0.5, 0]} castShadow>
        <boxGeometry args={[w, bar * 1.5, w * 0.045]} />
        <meshStandardMaterial color={wood} roughness={0.72} />
      </mesh>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[w, bar * 1.5, w * 0.045]} />
        <meshStandardMaterial color={edge} roughness={0.72} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (w / 2 - bar), h * 0.5, 0]} castShadow>
          <boxGeometry args={[bar * 1.6, h, w * 0.045]} />
          <meshStandardMaterial color={wood} roughness={0.72} />
        </mesh>
      ))}
      {/* 井字窗棂 */}
      {Array.from({ length: cols }, (_, i) => {
        const x = -w * 0.5 + bar * 2 + ((w - bar * 4) / (cols - 1)) * i
        return (
          <mesh key={`v-${i}`} position={[x, h * 0.5, w * 0.01]}>
            <boxGeometry args={[bar * 0.7, h * 0.94, w * 0.022]} />
            <meshStandardMaterial color={edge} roughness={0.75} />
          </mesh>
        )
      })}
      {Array.from({ length: rows }, (_, i) => {
        const y = bar * 2 + ((h - bar * 4) / (rows - 1)) * i
        return (
          <mesh key={`h-${i}`} position={[0, y, w * 0.012]}>
            <boxGeometry args={[w * 0.94, bar * 0.7, w * 0.022]} />
            <meshStandardMaterial color={edge} roughness={0.75} />
          </mesh>
        )
      })}
      {/* 两扇木窗扇：铰链在左右两侧的立梃上，点击后向外打开 */}
      <group ref={leftPanel} position={[-w / 2 + bar, h * 0.5, w * 0.035]}>
        <group position={[w / 4, 0, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w / 2 - bar * 0.6, h * 0.94, 0.012]} />
            <meshStandardMaterial color={tint(wood, 0.04)} roughness={0.82} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, s * h * 0.28, 0.009]}>
              <boxGeometry args={[w * 0.4, h * 0.06, 0.006]} />
              <meshStandardMaterial color={edge} roughness={0.8} />
            </mesh>
          ))}
          <mesh position={[w * 0.18, 0, 0.012]}>
            <circleGeometry args={[Math.max(0.004, w * 0.014), 10]} />
            <meshStandardMaterial color="#c9a468" roughness={0.4} metalness={0.45} />
          </mesh>
        </group>
      </group>
      <group ref={rightPanel} position={[w / 2 - bar, h * 0.5, w * 0.035]}>
        <group position={[-w / 4, 0, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w / 2 - bar * 0.6, h * 0.94, 0.012]} />
            <meshStandardMaterial color={tint(wood, 0.04)} roughness={0.82} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, s * h * 0.28, 0.009]}>
              <boxGeometry args={[w * 0.4, h * 0.06, 0.006]} />
              <meshStandardMaterial color={edge} roughness={0.8} />
            </mesh>
          ))}
          <mesh position={[-w * 0.18, 0, 0.012]}>
            <circleGeometry args={[Math.max(0.004, w * 0.014), 10]} />
            <meshStandardMaterial color="#c9a468" roughness={0.4} metalness={0.45} />
          </mesh>
        </group>
      </group>
      {/* 窗台 */}
      <mesh position={[0, -bar, w * 0.05]} castShadow>
        <boxGeometry args={[w * 1.12, bar, w * 0.14]} />
        <meshStandardMaterial color={wood} roughness={0.68} />
      </mesh>
    </group>
  )
}

/** 床榻：平台 + 支腿 + 围栏 + 枕 + 薄被。 */
function BedCouch({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const wood = object.visual.fill
  const edge = object.visual.edge
  return (
    <group>
      {/* 榻面 */}
      <RoundedBox
        args={[w, h * 0.14, h * 0.66]}
        radius={h * 0.02}
        smoothness={2}
        position={[0, h * 0.3, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={wood} roughness={0.8} />
      </RoundedBox>
      {/* 席垫 */}
      <mesh position={[0, h * 0.38, 0]}>
        <boxGeometry args={[w * 0.88, h * 0.05, h * 0.58]} />
        <meshStandardMaterial color="#d9c9a2" roughness={0.92} />
      </mesh>
      {/* 薄被 */}
      <mesh position={[w * 0.06, h * 0.41, h * 0.02]} rotation={[0, 0, 0.02]}>
        <boxGeometry args={[w * 0.5, h * 0.035, h * 0.5]} />
        <meshStandardMaterial color="#6f7d8d" roughness={0.95} />
      </mesh>
      {/* 枕 */}
      <RoundedBox
        args={[w * 0.3, h * 0.1, h * 0.2]}
        radius={h * 0.04}
        smoothness={2}
        position={[-w * 0.3, h * 0.44, -h * 0.1]}
        castShadow
      >
        <meshStandardMaterial color="#e4d6b6" roughness={0.9} />
      </RoundedBox>
      {/* 支腿 */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * w * 0.42, h * 0.12, sz * h * 0.24]} castShadow>
            <boxGeometry args={[w * 0.05, h * 0.24, h * 0.05]} />
            <meshStandardMaterial color={edge} roughness={0.85} />
          </mesh>
        )),
      )}
      {/* 靠背栏 */}
      <mesh position={[0, h * 0.52, -h * 0.31]} castShadow>
        <boxGeometry args={[w * 0.96, h * 0.26, h * 0.035]} />
        <meshStandardMaterial color={edge} roughness={0.8} />
      </mesh>
      <mesh position={[0, h * 0.66, -h * 0.31]}>
        <boxGeometry args={[w * 1.02, h * 0.035, h * 0.06]} />
        <meshStandardMaterial color={wood} roughness={0.78} />
      </mesh>
    </group>
  )
}

/** 圆月：浅穹面圆盘 + 光晕环，不是球体。 */
function MoonDisc({ object, w, h, pulse }: { object: Scene3DObject; w: number; h: number; pulse: number }) {
  const glow = useRef<THREE.MeshStandardMaterial>(null)
  const halo = useRef<THREE.MeshBasicMaterial>(null)
  const pulseAt = useRef(0)
  useEffect(() => {
    if (pulse) pulseAt.current = performance.now()
  }, [pulse])
  useFrame(() => {
    const env = Math.max(0, 1 - (performance.now() - pulseAt.current) / 1200)
    if (glow.current) glow.current.emissiveIntensity = 0.62 + env * 1.3
    if (halo.current) halo.current.opacity = 0.14 + env * 0.28
  })
  const r = minSize(w, h) * 0.46
  // 柔和月晕：径向渐变贴图，避免出现一圈生硬的半透明白盘
  const haloTexture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const gradient = ctx.createRadialGradient(64, 64, 8, 64, 64, 64)
      gradient.addColorStop(0, 'rgba(226,238,255,0.9)')
      gradient.addColorStop(0.45, 'rgba(198,220,255,0.3)')
      gradient.addColorStop(1, 'rgba(190,215,255,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, 128, 128)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.needsUpdate = true
    return tex
  }, [])
  useEffect(() => () => haloTexture.dispose(), [haloTexture])
  // 纸圆盘：一片有厚度的圆纸，不是球/圆柱
  const disc = useMemo(() => {
    const s = new THREE.Shape()
    s.absarc(0, 0, r, 0, Math.PI * 2, false)
    return new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false, curveSegments: 48 })
  }, [r])
  return (
    <group position={[0, h * 0.9, 0]} rotation={[-0.1, 0, 0]}>
      <mesh geometry={disc} position={[0, 0, -0.002]}>
        <meshStandardMaterial
          ref={glow}
          color={object.visual.fill}
          emissive={object.visual.fill}
          emissiveIntensity={0.62}
          roughness={0.44}
          metalness={0.04}
          side={THREE.DoubleSide}
        />
      </mesh>
      {[1.16, 1.34].map((scale, i) => (
        <mesh key={scale} position={[0, 0, -0.001 - 0.001 * i]} scale={scale}>
          <torusGeometry args={[r, r * 0.012, 6, 40]} />
          <meshBasicMaterial color={object.visual.fill} transparent opacity={0.3 - i * 0.1} depthWrite={false} />
        </mesh>
      ))}
      {/* 月纹（环形山）：凹下去的浅灰纸片，不是纯白圆盘 */}
      {[
        { x: -0.34, y: 0.22, s: 0.17 },
        { x: 0.18, y: 0.34, s: 0.12 },
        { x: 0.3, y: -0.16, s: 0.2 },
        { x: -0.12, y: -0.32, s: 0.1 },
        { x: -0.48, y: -0.12, s: 0.08 },
      ].map((crater, i) => (
        <mesh
          key={`crater-${i}`}
          position={[crater.x * r, crater.y * r, 0.0025]}
        >
          <circleGeometry args={[r * crater.s, 24]} />
          <meshStandardMaterial
            color={tint(object.visual.fill, -0.24)}
            roughness={0.85}
            metalness={0}
            transparent
            opacity={0.55}
            depthWrite={false}
          />
        </mesh>
      ))}
      {/* 柔和冷白月晕 */}
      <mesh position={[0, 0, -0.02]} scale={2.6}>
        <planeGeometry args={[r * 2, r * 2]} />
        <meshBasicMaterial
          map={haloTexture}
          transparent
          opacity={0.5}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}

function StarPaper({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (ref.current) {
      const s = 0.85 + Math.sin(t * 2.2 + object.position.x * 10) * 0.18
      ref.current.scale.setScalar(s)
    }
  })
  const geo = useMemo(() => {
    const r = minSize(w, h) * 0.5
    return new THREE.ExtrudeGeometry(starShape(r, r * 0.42), { depth: 0.006, bevelEnabled: false })
  }, [w, h])
  return (
    <mesh ref={ref} geometry={geo} position={[0, h * 0.55, 0]}>
      <meshStandardMaterial
        color={object.visual.fill}
        emissive={object.visual.fill}
        emissiveIntensity={1.1}
        roughness={0.35}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

/** 灯笼：腰鼓形纸灯 + 竹骨环 + 流苏。 */
function LanternFigure({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const r = minSize(w, h) * 0.42
  const body = useMemo(
    () =>
      latheFrom([
        [0.0001, 0],
        [r * 0.4, 0],
        [r * 0.56, h * 0.04],
        [r, h * 0.22],
        [r * 0.96, h * 0.4],
        [r * 0.62, h * 0.52],
        [r * 0.4, h * 0.54],
        [0.0001, h * 0.54],
      ], 26),
    [r, h],
  )
  return (
    <group position={[0, h * 0.42, 0]}>
      <mesh geometry={body}>
        <meshStandardMaterial
          color={object.visual.fill}
          emissive={object.visual.fill}
          emissiveIntensity={0.72}
          roughness={0.62}
          transparent
          opacity={0.94}
        />
      </mesh>
      {[0.18, 0.36, 0.48].map((ratio) => (
        <mesh key={ratio} position={[0, h * ratio, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r * (0.9 - ratio * 0.28), r * 0.035, 6, 24]} />
          <meshStandardMaterial color={object.visual.edge} roughness={0.6} />
        </mesh>
      ))}
      {[0.02, 0.53].map((y) => (
        <mesh key={`cap-${y}`} position={[0, h * y, 0]}>
          <boxGeometry args={[r * 0.7, h * 0.025, r * 0.7]} />
          <meshStandardMaterial color={object.visual.edge} roughness={0.5} metalness={0.15} />
        </mesh>
      ))}
      {/* 吊绳与流苏 */}
      <mesh position={[0, h * 0.6, 0]}>
        <boxGeometry args={[r * 0.035, h * 0.14, r * 0.035]} />
        <meshStandardMaterial color="#3a2c1d" roughness={0.9} />
      </mesh>
      <mesh position={[0, -h * 0.08, 0]}>
        <latheGeometry
          args={[
            [
              new THREE.Vector2(0.0001, 0),
              new THREE.Vector2(r * 0.1, h * 0.01),
              new THREE.Vector2(r * 0.06, h * 0.07),
              new THREE.Vector2(0.0001, h * 0.1),
            ],
            12,
          ]}
        />
        <meshStandardMaterial color="#b0442f" roughness={0.85} />
      </mesh>
    </group>
  )
}

/** 青绿远山：一层带山脊的挤出卡纸。 */
function MountainFigure({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const shape = new THREE.Shape()
  shape.moveTo(-w / 2, 0)
  shape.lineTo(-w * 0.4, h * 0.4)
  shape.lineTo(-w * 0.3, h * 0.26)
  shape.lineTo(-w * 0.16, h * 0.66)
  shape.lineTo(-w * 0.04, h * 0.4)
  shape.lineTo(w * 0.08, h * 0.56)
  shape.lineTo(w * 0.2, h * 0.3)
  shape.lineTo(w * 0.32, h * 0.46)
  shape.lineTo(w * 0.42, h * 0.24)
  shape.lineTo(w / 2, 0)
  shape.closePath()

  return (
    <mesh position={[0, 0, 0]}>
      <extrudeGeometry args={[shape, { depth: 0.006, bevelEnabled: false }]} />
      {/* 青绿卡纸：不受光的印刷色，稳定读成远山 */}
      <meshBasicMaterial color={object.visual.fill} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** 松树：锥形树干 + 分层锯齿松针卡纸。 */
function PineTree({ object, w, h, pulse }: { object: Scene3DObject; w: number; h: number; pulse: number }) {
  const root = useRef<THREE.Group>(null)
  const pulseAt = useRef(0)
  useEffect(() => {
    if (pulse) pulseAt.current = performance.now()
  }, [pulse])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const env = Math.max(0, 1 - (performance.now() - pulseAt.current) / 1100)
    if (root.current) root.current.rotation.z = Math.sin(t * 1.4) * (0.02 + env * 0.08)
  })
  const trunk = useMemo(
    () =>
      latheFrom([
        [w * 0.055, 0],
        [w * 0.05, h * 0.16],
        [w * 0.03, h * 0.5],
        [w * 0.02, h * 0.72],
        [0.0001, h * 0.74],
      ], 10),
    [w, h],
  )
  const tier = (width: number, height: number) => {
    const shape = new THREE.Shape()
    const teeth = 7
    shape.moveTo(-width / 2, 0)
    for (let i = 0; i < teeth; i += 1) {
      const x0 = -width / 2 + (width / teeth) * i
      const x1 = x0 + width / teeth / 2
      const x2 = x0 + width / teeth
      shape.lineTo(x1, height * 0.24)
      shape.lineTo(x2, 0)
    }
    shape.lineTo(width / 2, 0)
    shape.lineTo(width * 0.18, height)
    shape.lineTo(0, height * 0.78)
    shape.lineTo(-width * 0.18, height)
    shape.closePath()
    return shape
  }
  const tiers = useMemo(
    () => [
      { y: h * 0.2, s: 1, hh: h * 0.3 },
      { y: h * 0.42, s: 0.82, hh: h * 0.3 },
      { y: h * 0.62, s: 0.62, hh: h * 0.28 },
      { y: h * 0.78, s: 0.42, hh: h * 0.24 },
    ],
    [h],
  )
  return (
    <group ref={root}>
      <mesh geometry={trunk} castShadow>
        <meshStandardMaterial color="#6b4a2f" roughness={0.94} />
      </mesh>
      {/* 真实枝干：左右交替伸出的木枝，枝端有针叶簇 */}
      {[0.28, 0.45, 0.6, 0.73].map((ratio, i) => {
        const dir = i % 2 === 0 ? 1 : -1
        return (
          <group key={`branch-${i}`} position={[0, h * ratio, 0]}>
            <mesh rotation={[0, 0, dir * 0.62]} position={[dir * w * 0.1, h * 0.04, 0]} castShadow>
              <cylinderGeometry args={[w * 0.012, w * 0.02, h * 0.26, 6]} />
              <meshStandardMaterial color="#5d4128" roughness={0.95} />
            </mesh>
            <mesh position={[dir * w * 0.2, h * 0.1, w * 0.02]} castShadow>
              <coneGeometry args={[w * 0.065, h * 0.11, 7]} />
              <meshStandardMaterial color={tint(object.visual.fill, 0.04)} roughness={0.9} />
            </mesh>
          </group>
        )
      })}
      {tiers.map((t, index) => (
        <mesh key={index} position={[0, t.y, 0]}>
          <extrudeGeometry
            args={[tier(w * 0.86 * t.s, t.hh), { depth: w * 0.025, bevelEnabled: false }]}
          />
          <meshStandardMaterial
            color={tint(object.visual.fill, index % 2 ? 0.05 : -0.03)}
            roughness={0.92}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  )
}

/** 亭台楼阁：台基 + 四柱 + 栏杆 + 两层翘檐 + 暖窗。 */
function Pavilion({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const wood = object.visual.fill
  const trim = object.visual.edge
  const roofShape = (width: number, height: number) => {
    const shape = new THREE.Shape()
    shape.moveTo(-width / 2, 0)
    shape.quadraticCurveTo(-width * 0.3, -height * 0.24, 0, -height * 0.3)
    shape.quadraticCurveTo(width * 0.3, -height * 0.24, width / 2, 0)
    shape.lineTo(width * 0.34, height * 0.55)
    shape.lineTo(0, height)
    shape.lineTo(-width * 0.34, height * 0.55)
    shape.closePath()
    return shape
  }
  return (
    <group>
      {/* 台基 */}
      <mesh position={[0, h * 0.045, 0]} castShadow>
        <boxGeometry args={[w, h * 0.09, w * 0.5]} />
        <meshStandardMaterial color="#b9b3a4" roughness={0.95} />
      </mesh>
      {/* 四柱 */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * w * 0.36, h * 0.36, sz * w * 0.18]} castShadow>
            <latheGeometry
              args={[
                [
                  new THREE.Vector2(w * 0.034, 0),
                  new THREE.Vector2(w * 0.027, h * 0.16),
                  new THREE.Vector2(w * 0.03, h * 0.42),
                  new THREE.Vector2(w * 0.04, h * 0.6),
                ],
                10,
              ]}
            />
            <meshStandardMaterial color={trim} roughness={0.7} />
          </mesh>
        )),
      )}
      {/* 栏杆 */}
      <mesh position={[0, h * 0.3, w * 0.22]} castShadow>
        <boxGeometry args={[w * 0.76, h * 0.03, w * 0.03]} />
        <meshStandardMaterial color={wood} roughness={0.8} />
      </mesh>
      {[-0.3, -0.1, 0.1, 0.3].map((x) => (
        <mesh key={x} position={[x * w, h * 0.2, w * 0.22]}>
          <boxGeometry args={[w * 0.022, h * 0.2, w * 0.022]} />
          <meshStandardMaterial color={trim} roughness={0.8} />
        </mesh>
      ))}
      {/* 暖窗 */}
      <mesh position={[0, h * 0.42, w * 0.2]}>
        <boxGeometry args={[w * 0.5, h * 0.28, 0.004]} />
        <meshStandardMaterial color="#ffd79b" emissive="#ffbe6e" emissiveIntensity={0.62} roughness={0.6} />
      </mesh>
      {/* 两层翘檐 */}
      <mesh position={[0, h * 0.66, 0]} castShadow>
        <extrudeGeometry args={[roofShape(w * 1.08, h * 0.2), { depth: w * 0.06, bevelEnabled: false }]} />
        <meshStandardMaterial color="#33443c" roughness={0.88} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, h * 0.8, 0]} castShadow>
        <extrudeGeometry args={[roofShape(w * 0.64, h * 0.16), { depth: w * 0.05, bevelEnabled: false }]} />
        <meshStandardMaterial color="#283731" roughness={0.88} side={THREE.DoubleSide} />
      </mesh>
      {/* 檐角金饰 */}
      {[-1, 1].map((side) => (
        <mesh key={`tip-${side}`} position={[side * w * 0.53, h * 0.68, w * 0.03]}>
          <boxGeometry args={[w * 0.035, h * 0.018, w * 0.02]} />
          <meshStandardMaterial color="#c9a468" roughness={0.4} metalness={0.45} />
        </mesh>
      ))}
      {/* 屋脊宝顶 */}
      <mesh position={[0, h * 0.94, 0]}>
        <latheGeometry
          args={[
            [
              new THREE.Vector2(0.0001, 0),
              new THREE.Vector2(w * 0.035, h * 0.02),
              new THREE.Vector2(w * 0.02, h * 0.06),
              new THREE.Vector2(0.0001, h * 0.08),
            ],
            12,
          ]}
        />
        <meshStandardMaterial color="#c9a468" roughness={0.42} metalness={0.4} />
      </mesh>
    </group>
  )
}

/** 屋脊/屋檐：单片翘檐卡纸 + 脊线 + 两端脊兽，不复用整座亭台。 */
function RoofFigure({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const shape = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-w / 2, 0)
    s.quadraticCurveTo(-w * 0.24, -h * 0.14, 0, -h * 0.2)
    s.quadraticCurveTo(w * 0.24, -h * 0.14, w / 2, 0)
    s.lineTo(w * 0.4, h * 0.42)
    s.lineTo(w * 0.06, h * 0.86)
    s.lineTo(-w * 0.06, h * 0.86)
    s.lineTo(-w * 0.4, h * 0.42)
    s.closePath()
    return s
  }, [w, h])
  return (
    <group>
      <mesh castShadow>
        <extrudeGeometry args={[shape, { depth: 0.008, bevelEnabled: false }]} />
        <meshStandardMaterial color={object.visual.fill} roughness={0.88} side={THREE.DoubleSide} />
      </mesh>
      {/* 瓦垄：一排细纸条压在檐面上 */}
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[(-0.32 + i * 0.16) * w, h * 0.24, 0.01]} rotation={[0, 0, 0.5]}>
          <boxGeometry args={[w * 0.03, h * 0.5, 0.004]} />
          <meshStandardMaterial color={object.visual.edge} roughness={0.9} />
        </mesh>
      ))}
      {/* 正脊 + 两端翘角 */}
      <mesh position={[0, h * 0.88, 0.004]} castShadow>
        <boxGeometry args={[w * 0.7, h * 0.05, 0.012]} />
        <meshStandardMaterial color={tint(object.visual.fill, -0.14)} roughness={0.85} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * w * 0.52, h * 0.04, 0]} rotation={[0, 0, side * 0.42]}>
          <boxGeometry args={[w * 0.1, h * 0.06, 0.01]} />
          <meshStandardMaterial color={object.visual.edge} roughness={0.85} />
        </mesh>
      ))}
    </group>
  )
}

/** 相拥的两个人：两片纸板剪影相互倚靠，头是纸圆片，不是球体。 */
function HugFigure({ w, h }: { w: number; h: number }) {
  const body = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-w * 0.5, 0)
    s.quadraticCurveTo(-w * 0.44, h * 0.42, -w * 0.2, h * 0.62)
    s.quadraticCurveTo(-w * 0.06, h * 0.74, 0, h * 0.74)
    s.quadraticCurveTo(w * 0.06, h * 0.74, w * 0.2, h * 0.62)
    s.quadraticCurveTo(w * 0.44, h * 0.42, w * 0.5, 0)
    s.quadraticCurveTo(0, -h * 0.04, -w * 0.5, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false, curveSegments: 14 })
  }, [w, h])
  const head = useMemo(() => {
    const s = new THREE.Shape()
    s.absellipse(0, 0, w * 0.12, h * 0.11, 0, Math.PI * 2, false, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false, curveSegments: 16 })
  }, [w, h])
  const figures = [
    { x: -w * 0.17, scale: 1, rot: 0.12, fill: '#6b7f9a', hair: '#2b2521', y: h * 0.18 },
    { x: w * 0.15, scale: 0.66, rot: -0.24, fill: '#c9a468', hair: '#3a2c1d', y: h * 0.1 },
  ]
  return (
    <group>
      {figures.map((figure, index) => (
        <group key={index} position={[figure.x, figure.y, index * 0.012]} rotation={[0, 0, figure.rot]}>
          <mesh geometry={body} scale={[figure.scale, figure.scale, 1]} castShadow receiveShadow>
            <meshStandardMaterial color={figure.fill} roughness={0.92} />
          </mesh>
          <mesh
            geometry={head}
            position={[0, h * 0.74 * figure.scale, 0.006]}
            scale={figure.scale}
            castShadow
          >
            <meshStandardMaterial color="#efd3b1" roughness={0.84} />
          </mesh>
          {/* 发髻纸片 */}
          <mesh
            geometry={head}
            position={[0, h * 0.8 * figure.scale, 0.004]}
            scale={[figure.scale * 0.86, figure.scale * 0.6, 1]}
          >
            <meshStandardMaterial color={figure.hair} roughness={0.86} />
          </mesh>
          {/* 手臂：一条折起的纸条，环向对方 */}
          <mesh
            position={[index === 0 ? w * 0.16 : -w * 0.18, h * 0.46 * figure.scale, 0.014]}
            rotation={[0, 0, index === 0 ? -0.5 : 0.6]}
          >
            <boxGeometry args={[w * 0.24 * figure.scale, h * 0.035, 0.006]} />
            <meshStandardMaterial color={figure.fill} roughness={0.92} />
          </mesh>
        </group>
      ))}
      {/* 底座折片 */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * w * 0.22, 0.003, w * 0.12]} rotation={[-Math.PI / 2, 0, side * 0.2]}>
          <planeGeometry args={[w * 0.22, w * 0.18]} />
          <meshStandardMaterial color="#8a6a3f" roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}


function StoneRailing({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  return (
    <group>
      <mesh position={[0, h * 0.8, 0]} castShadow>
        <boxGeometry args={[w, h * 0.075, w * 0.055]} />
        <meshStandardMaterial color={object.visual.fill} roughness={0.92} />
      </mesh>
      <mesh position={[0, h * 0.5, 0]}>
        <boxGeometry args={[w * 0.96, h * 0.04, w * 0.045]} />
        <meshStandardMaterial color={object.visual.fill} roughness={0.92} />
      </mesh>
      {[-0.46, -0.16, 0.16, 0.46].map((x) => (
        <mesh key={x} position={[x * w, h * 0.42, 0]} castShadow>
          <boxGeometry args={[w * 0.045, h * 0.84, w * 0.045]} />
          <meshStandardMaterial color={object.visual.edge} roughness={0.9} />
        </mesh>
      ))}
      {[-0.31, 0, 0.31].map((x) => (
        <mesh key={`panel-${x}`} position={[x * w, h * 0.41, 0]}>
          <boxGeometry args={[w * 0.22, h * 0.46, w * 0.022]} />
          <meshStandardMaterial color={tint(object.visual.fill, 0.04)} roughness={0.95} />
        </mesh>
      ))}
    </group>
  )
}

/** 云：三团叠合的云头卡纸。 */
function CloudPaper({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const shape = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-w / 2, -h * 0.2)
    s.bezierCurveTo(-w * 0.55, h * 0.1, -w * 0.36, h * 0.5, -w * 0.12, h * 0.26)
    s.bezierCurveTo(0, h * 0.62, w * 0.22, h * 0.62, w * 0.28, h * 0.24)
    s.bezierCurveTo(w * 0.52, h * 0.4, w * 0.58, h * 0.02, w * 0.36, -h * 0.1)
    s.bezierCurveTo(w * 0.16, -h * 0.34, -w * 0.3, -h * 0.34, -w / 2, -h * 0.2)
    s.closePath()
    return s
  }, [w, h])
  return (
    <mesh position={[0, h * 0.2, 0]}>
      <extrudeGeometry args={[shape, { depth: 0.005, bevelEnabled: false }]} />
      <meshBasicMaterial color={object.visual.fill} transparent opacity={0.86} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** 植物：几片弯叶卡纸。 */
function PlantTuft({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  const blades = useMemo(
    () =>
      [-0.42, -0.24, -0.06, 0.12, 0.3, 0.44].map((offset, index) => {
        const s = new THREE.Shape()
        const bend = offset * w * 0.5
        s.moveTo(-w * 0.02, 0)
        s.quadraticCurveTo(bend, h * 0.5, bend * 0.6 + offset * w * 0.2, h * (0.8 + (index % 3) * 0.07))
        s.quadraticCurveTo(bend * 0.5, h * 0.45, w * 0.02, 0)
        s.closePath()
        return s
      }),
    [w, h],
  )
  return (
    <group>
      {blades.map((s, i) => (
        <mesh key={i}>
          <extrudeGeometry args={[s, { depth: 0.004, bevelEnabled: false }]} />
          <meshStandardMaterial
            color={tint(object.visual.fill, i % 2 ? 0.06 : -0.04)}
            roughness={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  )
}

/** 挂轴：纸面 + 上下木轴 + 淡墨。 */
function ScrollFigure({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  return (
    <group>
      <mesh position={[0, h * 0.5, 0]}>
        <boxGeometry args={[w * 0.72, h * 0.86, 0.003]} />
        <meshStandardMaterial color="#e8dcc0" roughness={0.96} />
      </mesh>
      {[0.06, 0.94].map((ratio) => (
        <mesh key={ratio} position={[0, h * ratio, 0]} rotation={[0, 0, Math.PI / 2]}>
          <latheGeometry
            args={[
              [
                new THREE.Vector2(w * 0.018, -w * 0.5),
                new THREE.Vector2(w * 0.018, w * 0.5),
                new THREE.Vector2(w * 0.012, w * 0.52),
                new THREE.Vector2(w * 0.012, -w * 0.52),
              ],
              10,
            ]}
          />
          <meshStandardMaterial color="#3a2c1d" roughness={0.8} />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0, h * (0.2 + i * 0.13), 0.004]}>
          <boxGeometry args={[w * (0.3 - i * 0.03), h * 0.014, 0.002]} />
          <meshStandardMaterial color="#4b3a28" roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

function StepFigure({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  return (
    <group>
      {[0, 1, 2, 3].map((index) => (
        <mesh
          key={index}
          position={[-w * 0.28 + index * w * 0.19, h * 0.08 + index * h * 0.17, 0]}
          castShadow
        >
          <boxGeometry args={[w * (0.72 - index * 0.12), h * 0.18, w * 0.06]} />
          <meshStandardMaterial
            color={tint(object.visual.fill, index * 0.05 - 0.04)}
            roughness={0.94}
            flatShading
          />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * w * 0.42, h * 0.3, 0]} castShadow>
          <boxGeometry args={[w * 0.08, h * 0.42, w * 0.08]} />
          <meshStandardMaterial color={object.visual.edge} roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

function DeskFigure({ object, w, h }: { object: Scene3DObject; w: number; h: number }) {
  return (
    <group>
      <RoundedBox
        args={[w, h * 0.09, h * 0.6]}
        radius={h * 0.02}
        smoothness={2}
        position={[0, h * 0.55, 0]}
        castShadow
      >
        <meshStandardMaterial color={object.visual.fill} roughness={0.76} />
      </RoundedBox>
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * w * 0.4, h * 0.26, sz * h * 0.24]}>
            <boxGeometry args={[w * 0.05, h * 0.5, h * 0.05]} />
            <meshStandardMaterial color={object.visual.edge} roughness={0.8} />
          </mesh>
        )),
      )}
      {/* 案上小杯 */}
      <mesh position={[w * 0.2, h * 0.61, 0]}>
        <latheGeometry
          args={[
            [
              new THREE.Vector2(0.0001, 0),
              new THREE.Vector2(w * 0.03, 0),
              new THREE.Vector2(w * 0.036, h * 0.05),
              new THREE.Vector2(w * 0.028, h * 0.06),
              new THREE.Vector2(0.0001, h * 0.062),
            ],
            12,
          ]}
        />
        <meshStandardMaterial color="#c9b98f" roughness={0.5} />
      </mesh>
    </group>
  )
}

function FlatPaper({
  object,
  w,
  h,
  color,
}: {
  object: Scene3DObject
  w: number
  h: number
  color?: string
}) {
  const anim = object.animationKey ?? ''
  const emissive = /light-spread|frost|glow|moon/i.test(anim) ? object.visual.fill : '#000000'
  const intensity = /light-spread|frost/i.test(anim) ? 0.5 : 0
  const isBackdrop = /sky|backdrop/i.test(`${object.objectId} ${object.animationKey ?? ''}`)
  return (
    <mesh
      position={[0, 0.0035, 0]}
      castShadow={object.castShadow !== false && !isBackdrop}
      receiveShadow
    >
      <boxGeometry args={[w, 0.005, h]} />
      <meshStandardMaterial
        color={color ?? object.visual.fill}
        roughness={0.88}
        metalness={0}
        emissive={emissive}
        emissiveIntensity={intensity}
        transparent={object.visual.opacity < 1}
        opacity={object.visual.opacity}
      />
      <Edges color={object.visual.edge} threshold={20} />
    </mesh>
  )
}

function ObjectModel({
  object,
  w,
  h,
  pulse,
}: {
  object: Scene3DObject
  w: number
  h: number
  pulse: number
}) {
  const id = `${object.objectId} ${object.animationKey ?? ''}`.toLowerCase()
  if (id.includes('step') || id.includes('stair')) return <StepFigure object={object} w={w} h={h} />
  if (id.includes('railing') || id.includes('fence'))
    return <StoneRailing object={object} w={w} h={h} />
  if (id.includes('hug')) return <HugFigure w={w * 0.95} h={h * 0.95} />
  if (id.includes('pavilion') || id.includes('tower'))
    return <Pavilion object={object} w={w} h={h} />
  if (id.includes('roof') || id.includes('eave')) return <RoofFigure object={object} w={w} h={h} />
  if (id.includes('window') || id.includes('lattice'))
    return <LatticeWindow object={object} w={w} h={h} pulse={pulse} />
  if (object.kind === 'character')
    return <PoetFigure object={object} w={w * 0.92} h={h * 1.05} pulse={pulse} />
  if (id.includes('cloud')) return <CloudPaper object={object} w={w} h={h} />
  if (id.includes('pine') || id.includes('tree'))
    return <PineTree object={object} w={w * 1.05} h={h * 1.05} pulse={pulse} />
  if (object.kind === 'plant') return <PlantTuft object={object} w={w} h={h} />
  if (id.includes('moon')) return <MoonDisc object={object} w={w} h={h} pulse={pulse} />
  if (id.includes('star')) return <StarPaper object={object} w={w} h={h} />
  if (id.includes('lantern')) return <LanternFigure object={object} w={w} h={h} />
  if (id.includes('mountain')) return <MountainFigure object={object} w={w} h={h} />
  if (id.includes('bed') || id.includes('couch')) return <BedCouch object={object} w={w} h={h} />
  if (id.includes('scroll')) return <ScrollFigure object={object} w={w} h={h} />
  if (id.includes('desk')) return <DeskFigure object={object} w={w} h={h} />
  return <FlatPaper object={object} w={w} h={h} />
}

/* ------------------------------ 单物件 ---------------------------------- */

function PaperObject({
  object,
  baseYLeft,
  baseYRight,
  closing = false,
  externalPulse = null,
  lowDetail = false,
}: {
  object: Scene3DObject
  baseYLeft: number
  baseYRight: number
  closing?: boolean
  externalPulse?: { objectId: string; nonce: number } | null
  lowDetail?: boolean
}) {
  const foldRef = useRef<THREE.Group>(null)
  const modelRef = useRef<THREE.Group>(null)
  const startedAt = useRef<number | null>(null)
  const closeStartedAt = useRef<number | null>(null)
  const [pulse, setPulse] = useState(0)
  const { x, z, lift } = objectWorldPosition(object)
  const baseY = object.position.x < 0.5 ? baseYLeft : baseYRight

  const w = object.size.w * MAP_W
  const h = object.size.h * MAP_H
  const isOpen = object.fold.initialState === 'open'
  const isFlat = object.kind === 'paper-card'
  const idKey = `${object.objectId} ${object.animationKey ?? ''}`.toLowerCase()
  const isBackdrop = /sky|backdrop|wall/.test(idKey)
  const isInteriorWall = /wall|interior/.test(idKey)
  const isFlatEffect = /frost|light-spread|floor|ground|snow/.test(idKey)
  const isSky = /moon|star/.test(idKey)
  // 背板是一张立在页尾的卡纸：内容从折轴往后铺，折轴放在页面后缘之内，
  // 立起后整张纸仍落在书页上，不会伸到书外。
  const panelDepth = isBackdrop ? h * 0.88 : 0
  const zPos = isBackdrop ? -MAP_H / 2 + 0.02 + panelDepth - h / 2 : z
  const fw = w
  const fh = h
  const skyLift = isSky ? Math.max(0, 0.32 - object.position.y) * 0.22 : 0

  const { cx, cz, pivotAxis, pivotAngle } = useMemo(() => {
    const px = (object.fold.pivot.x - 0.5) * fw
    const pz = (object.fold.pivot.y - 0.5) * fh
    return {
      cx: object.fold.hingeAxis === 'y' ? px : 0,
      cz: object.fold.hingeAxis === 'y' ? 0 : pz,
      pivotAxis: object.fold.hingeAxis === 'y' ? 'z' : 'x',
      pivotAngle: { closed: deg(object.fold.closedAngle), open: deg(object.fold.openAngle) },
    }
  }, [object.fold, fw, fh])

  useEffect(() => {
    closeStartedAt.current = closing ? nowMs() : null
  }, [closing])

  // 只有主要纸艺参与投影：背板/云/星/月等装饰不进入 shadow pass，
  // 中档阴影 drawcall 约减半；低档本身关闭阴影。
  useEffect(() => {
    const allow =
      object.castShadow !== false &&
      !isBackdrop &&
      /poet|character|pavilion|roof|hug|window|pine|tree|bed|step|railing|lantern/.test(idKey)
    modelRef.current?.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) (child as THREE.Mesh).castShadow = allow
    })
  }, [object.castShadow, isBackdrop, idKey])

  useEffect(() => {
    if (externalPulse && externalPulse.objectId === object.objectId) {
      setPulse((value) => value + 1)
    }
  }, [externalPulse, object.objectId])

  useFrame(() => {
    if (!foldRef.current) return
    const layer = retractLayer(object)
    if (isFlatEffect) {
      foldRef.current.rotation.x = 0
      return
    }
    if (closing) {
      if (closeStartedAt.current === null) return
      const raw =
        (nowMs() - closeStartedAt.current - RETRACT_DELAY[layer]) /
        RETRACT_DURATION[layer]
      const t = easeInOutCubic(Math.max(0, Math.min(1, raw)))
      if (isBackdrop) {
        foldRef.current.rotation.x = lerp(deg(76), 0, t)
        return
      }
      if (isSky || object.kind === 'plant') {
        foldRef.current.scale.set(1, Math.max(0.04, 1 - t * 0.96), 1)
        return
      }
      const angle = lerp(pivotAngle.open, pivotAngle.closed, t)
      if (pivotAxis === 'x') foldRef.current.rotation.x = angle
      else foldRef.current.rotation.z = angle
      return
    }
    foldRef.current.scale.set(1, 1, 1)
    if (isBackdrop) {
      if (startedAt.current === null) startedAt.current = nowMs()
      const raw =
        (nowMs() - startedAt.current - object.fold.delayMs) /
        Math.max(1, object.fold.durationMs)
      const t = easeOutCubic(Math.max(0, Math.min(1, raw)))
      foldRef.current.rotation.x = lerp(0, deg(76), t)
      return
    }
    if (isOpen) {
      if (pivotAxis === 'x') foldRef.current.rotation.x = pivotAngle.open
      else foldRef.current.rotation.z = pivotAngle.open
      return
    }
    if (startedAt.current === null) startedAt.current = nowMs()
    const elapsed = nowMs() - startedAt.current
    const duration = Math.max(1, object.fold.durationMs)
    const raw = (elapsed - object.fold.delayMs) / duration
    const t = easeOutCubic(Math.max(0, Math.min(1, raw)))
    const angle = lerp(pivotAngle.closed, pivotAngle.open, t)
    if (pivotAxis === 'x') foldRef.current.rotation.x = angle
    else foldRef.current.rotation.z = angle
  })

  return (
    <group position={[x, baseY + skyLift, zPos]}>
      {/* 底部连接折片：纸艺不是凭空立着，根部有两片粘在页面上的折纸 */}
      {!isFlat ? (
        <group position={[cx, 0.0016, cz]}>
          {[-1, 1].map((side) => (
            <mesh
              key={`foot-${side}`}
              position={[side * fw * 0.14, 0, -fh * 0.13]}
              rotation={[-Math.PI / 2, 0, side * 0.24]}
            >
              <planeGeometry args={[fw * 0.3, fh * 0.26]} />
              <meshStandardMaterial
                color={tint(object.visual.edge, 0.06)}
                roughness={0.95}
                side={THREE.DoubleSide}
                transparent
                opacity={0.92}
              />
            </mesh>
          ))}
        </group>
      ) : null}
      <group position={[cx, 0, cz]}>
        <group ref={foldRef}>
          <group
            position={[-cx, lift + 0.004, -cz]}
            rotation={[deg(object.rotation.x), deg(object.rotation.y), deg(object.rotation.z)]}
            scale={[object.scale.x, object.scale.y, object.scale.z]}
          >
            <group userData={{ hotspotVisual: object.objectId }} ref={modelRef}>
              {isFlat ? (
                isBackdrop ? (
                  <PaperBackdrop
                    w={fw}
                    h={fh}
                    variant={isInteriorWall ? 'interior' : 'sky'}
                    color={object.visual.fill}
                    edge={object.visual.edge}
                    lowDetail={lowDetail}
                  />
                ) : (
                  <FlatPaper object={object} w={fw} h={fh} />
                )
              ) : (
                <group position={[0, 0, h / 2]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ObjectModel object={object} w={w} h={h} pulse={pulse} />
                </group>
              )}
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

function hotspotAncestor(object: THREE.Object3D): string | null {
  let node: THREE.Object3D | null = object
  while (node) {
    const id = node.userData?.hotspotVisual
    if (typeof id === 'string') return id
    node = node.parent
  }
  return null
}

/** 只取可见几何的射线最近命中；重叠时严格按 distance 排序。 */
function nearestHotspot(event: ThreeEvent<PointerEvent | MouseEvent>) {
  let nearest: { objectId: string; distance: number } | null = null
  for (const hit of event.intersections) {
    const objectId = hotspotAncestor(hit.object)
    if (!objectId) continue
    if (!nearest || hit.distance < nearest.distance) {
      nearest = { objectId, distance: hit.distance }
    }
  }
  return nearest
}

export function PopUpScene({
  scene,
  baseYLeft,
  baseYRight,
  interactive,
  closing = false,
  externalPulse = null,
  onHotspot,
  qualityTier = 'medium',
}: PopUpSceneProps) {
  const hotspotByObject = useMemo(() => {
    const map = new Map<string, Scene3DHotspot>()
    for (const hotspot of scene.hotspots ?? []) {
      if (hotspot.enabled === false) continue
      if (!map.has(hotspot.objectId)) map.set(hotspot.objectId, hotspot)
    }
    return map
  }, [scene.hotspots])

  if (scene.status !== 'ready' || scene.locked) return null

  const lowDetail = qualityTier === 'low'
  const objects = lowDetail
    ? scene.objects.filter((object) => !/cloud|star|scroll/.test(object.objectId))
    : scene.objects

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (!interactive) return
    const nearest = nearestHotspot(event)
    document.body.style.cursor = nearest && hotspotByObject.has(nearest.objectId) ? 'pointer' : ''
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactive) return
    event.stopPropagation()
    const nearest = nearestHotspot(event)
    if (!nearest) return
    const hotspot = hotspotByObject.get(nearest.objectId)
    if (!hotspot) return
    const target = scene.objects.find((item) => item.objectId === nearest.objectId)
    if (target) onHotspot?.(hotspot, target)
  }

  return (
    <group
      name="popup-scene"
      userData={{ sceneVersion: scene.version }}
      onClick={handleClick}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerOut={interactive ? () => (document.body.style.cursor = '') : undefined}
    >
      {objects.map((object) => (
        <PaperObject
          key={object.objectId}
          object={object}
          baseYLeft={baseYLeft}
          baseYRight={baseYRight}
          closing={closing}
          externalPulse={externalPulse}
          lowDetail={lowDetail}
        />
      ))}
    </group>
  )
}
