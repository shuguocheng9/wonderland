import { MeshReflectorMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { QualitySettings } from '../../shared/quality'
import { LIBRARY_MODEL_SLOTS, ModelSlot } from '../assets/ModelSlot'
import { ROOM, SHELF_LAYOUTS } from '../data/library-layout'
import { createLightShaftTexture } from '../textures'

/**
 * 温暖童话图书馆。
 *
 * 配色：森林绿墙板 / 复古墨绿壁龛 / 暖胡桃木 / 奶油白护墙板 / 香槟金压条。
 * 空间层次：护墙板 + 高侧拱窗 + 穹顶采光井 + 吊灯 + 旋转楼梯 + 拱形壁龛，
 * 让“空间”本身承担氛围，而不是靠漂浮光点堆砌。
 */

const PALETTE = {
  backWall: '#2c4536',
  sideWall: '#243a2e',
  wainscot: '#e3d5b6',
  wainscotShadow: '#cbb894',
  gold: '#c9a468',
  goldDeep: '#a67f43',
  floor: '#4b3624',
  rug: '#5c3a30',
  rugInner: '#8a5f3c',
  dome: '#33493b',
} as const

function makeArchShape(width: number, height: number) {
  const radius = width / 2
  const shape = new THREE.Shape()
  shape.moveTo(-radius, 0)
  shape.lineTo(-radius, Math.max(0.01, height - radius))
  shape.absarc(0, height - radius, radius, Math.PI, 0, true)
  shape.lineTo(radius, 0)
  shape.closePath()
  return shape
}

function InstancedTransforms({
  geometry,
  material,
  transforms,
}: {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  transforms: Array<{
    position: [number, number, number]
    rotation?: [number, number, number]
    scale?: [number, number, number]
  }>
}) {
  const ref = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    transforms.forEach((transform, index) => {
      dummy.position.set(...transform.position)
      dummy.rotation.set(...(transform.rotation ?? [0, 0, 0]))
      dummy.scale.set(...(transform.scale ?? [1, 1, 1]))
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [transforms])

  return <instancedMesh ref={ref} args={[geometry, material, transforms.length]} />
}

/* ------------------------------- 地面 ---------------------------------- */

function Floor({ quality }: { quality: QualitySettings }) {
  const plankRef = useRef<THREE.InstancedMesh>(null)
  const rowCount = 28
  const plankGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const plankMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.03 }),
    [],
  )

  useLayoutEffect(() => {
    const mesh = plankRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    for (let index = 0; index < rowCount; index += 1) {
      const z = -13.5 + index * 1.02
      dummy.position.set(0, 0.006, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(34, 0.012, 0.94)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      const tone = 0.86 + ((index * 37) % 23) / 100
      color.set(PALETTE.floor).multiplyScalar(tone)
      mesh.setColorAt(index, color)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [])

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[44, 44]} />
        {quality.reflector ? (
          <MeshReflectorMaterial
            resolution={quality.reflectorResolution}
            blur={[300, 120]}
            mixBlur={1.2}
            mixStrength={0.9}
            roughness={0.82}
            depthScale={1.1}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.6}
            color={PALETTE.floor}
            metalness={0.06}
            mirror={0.14}
          />
        ) : (
          <meshStandardMaterial color={PALETTE.floor} roughness={0.72} metalness={0.04} />
        )}
      </mesh>

      {/* 木地板长条：暖胡桃木，微弱明暗差带来手工感 */}
      <instancedMesh
        ref={plankRef}
        args={[plankGeometry, plankMaterial, rowCount]}
        castShadow={false}
      />

      {/* 中央阅读地毯：酒红底 + 香槟金纹样 */}
      <mesh position={[0, 0.014, -0.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[3.35, 64]} />
        <meshStandardMaterial color={PALETTE.rug} roughness={0.95} metalness={0} />
      </mesh>
      <mesh position={[0, 0.016, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.92, 3.02, 96]} />
        <meshStandardMaterial color={PALETTE.goldDeep} roughness={0.4} metalness={0.55} />
      </mesh>
      <mesh position={[0, 0.017, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.72, 1.8, 96]} />
        <meshStandardMaterial color={PALETTE.rugInner} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.018, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.74, 64]} />
        <meshStandardMaterial color="#6b4634" roughness={0.92} />
      </mesh>
      {/* 地毯中央罗盘星 */}
      <mesh position={[0, 0.02, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.62, 0.68, 8]} />
        <meshStandardMaterial color={PALETTE.gold} roughness={0.35} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0.021, -0.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.2, 24]} />
        <meshStandardMaterial
          color={PALETTE.gold}
          roughness={0.3}
          metalness={0.7}
          emissive="#7a5a26"
          emissiveIntensity={0.35}
        />
      </mesh>
    </group>
  )
}

/* ------------------------------- 壳体 ---------------------------------- */

function Shell() {
  const panelGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const panelMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: PALETTE.wainscot,
        roughness: 0.88,
        metalness: 0.02,
      }),
    [],
  )
  const goldMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.36, metalness: 0.68 }),
    [],
  )

  // 护墙板竖向分格：后墙 + 两侧墙
  const panels = useMemo(() => {
    const list: Array<{
      position: [number, number, number]
      rotation?: [number, number, number]
      scale: [number, number, number]
    }> = []
    const count = 12
    for (let i = 0; i < count; i += 1) {
      const x = -ROOM.width / 2 + 1 + i * ((ROOM.width - 2) / (count - 1))
      list.push({ position: [x, 0.56, ROOM.backZ + 0.035], scale: [1.02, 0.92, 0.05] })
    }
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 7; i += 1) {
        const z = -7.4 + i * 2.2
        list.push({
          position: [side * (ROOM.sideX - 0.035), 0.56, z],
          rotation: [0, (side * Math.PI) / 2, 0],
          scale: [1.9, 0.92, 0.05],
        })
      }
    }
    return list
  }, [])

  const corniceTransforms = useMemo(
    () => [
      {
        position: [0, 6.9, ROOM.backZ + 0.09] as [number, number, number],
        scale: [ROOM.width, 0.18, 0.2] as [number, number, number],
      },
      {
        position: [-ROOM.sideX + 0.09, 6.9, 0.4] as [number, number, number],
        rotation: [0, Math.PI / 2, 0] as [number, number, number],
        scale: [ROOM.depth + 8, 0.18, 0.2] as [number, number, number],
      },
      {
        position: [ROOM.sideX - 0.09, 6.9, 0.4] as [number, number, number],
        rotation: [0, -Math.PI / 2, 0] as [number, number, number],
        scale: [ROOM.depth + 8, 0.18, 0.2] as [number, number, number],
      },
    ],
    [],
  )

  return (
    <group>
      {/* 后墙：森林绿 + 奶油白护墙板 */}
      <mesh position={[0, ROOM.height / 2, ROOM.backZ - 0.16]} receiveShadow>
        <planeGeometry args={[ROOM.width + 2, ROOM.height]} />
        <meshStandardMaterial color={PALETTE.backWall} roughness={0.94} metalness={0.02} />
      </mesh>
      <mesh position={[0, 0.6, ROOM.backZ - 0.1]} receiveShadow>
        <planeGeometry args={[ROOM.width + 2, 1.24]} />
        <meshStandardMaterial color={PALETTE.wainscotShadow} roughness={0.9} />
      </mesh>

      {/* 侧墙 */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * ROOM.sideX, ROOM.height / 2, 0.4]}
          rotation={[0, (side * Math.PI) / 2, 0]}
          receiveShadow
        >
          <planeGeometry args={[ROOM.depth + 8, ROOM.height]} />
          <meshStandardMaterial color={PALETTE.sideWall} roughness={0.94} metalness={0.02} />
        </mesh>
      ))}

      {/* 护墙板 */}
      <InstancedTransforms geometry={panelGeometry} material={panelMaterial} transforms={panels} />

      {/* 顶部与腰线香槟金压条 */}
      <InstancedTransforms
        geometry={panelGeometry}
        material={goldMaterial}
        transforms={corniceTransforms}
      />
      <mesh position={[0, 1.16, ROOM.backZ + 0.06]}>
        <boxGeometry args={[ROOM.width + 2, 0.07, 0.1]} />
        <meshStandardMaterial color={PALETTE.gold} roughness={0.4} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0.12, ROOM.backZ + 0.06]}>
        <boxGeometry args={[ROOM.width + 2, 0.22, 0.12]} />
        <meshStandardMaterial color="#3d2b1d" roughness={0.7} metalness={0.1} />
      </mesh>

      {/* 穹顶：宽而浅的墨绿拱顶，内侧可见 */}
      <mesh position={[0, -11.4, -0.6]}>
        <sphereGeometry args={[22, 24, 8, 0, Math.PI * 2, 0, 0.43]} />
        <meshStandardMaterial color={PALETTE.dome} roughness={0.96} side={THREE.BackSide} />
      </mesh>
      {/* 穹顶采光井：暖金圆窗，给大厅一个亮的顶点 */}
      <mesh position={[0, 10.32, -0.6]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.5, 40]} />
        <meshBasicMaterial color="#ffe6bc" toneMapped={false} />
      </mesh>
      <mesh position={[0, 10.1, -0.6]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.5, 1.78, 48]} />
        <meshStandardMaterial
          color={PALETTE.gold}
          roughness={0.3}
          metalness={0.8}
          emissive="#8a6428"
          emissiveIntensity={0.4}
        />
      </mesh>

      {/* 吊灯：香槟金圆环 + 暖烛光 */}
      <group position={[0, 6.55, -1.2]}>
        <mesh position={[0, 0.9, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 1.8, 6]} />
          <meshStandardMaterial color={PALETTE.goldDeep} metalness={0.7} roughness={0.4} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.55, 0.05, 8, 40]} />
          <meshStandardMaterial color={PALETTE.gold} metalness={0.75} roughness={0.32} />
        </mesh>
        {Array.from({ length: 6 }, (_, index) => {
          const angle = (index / 6) * Math.PI * 2
          return (
            <group key={index} position={[Math.cos(angle) * 1.55, 0.02, Math.sin(angle) * 1.55]}>
              <mesh position={[0, 0.11, 0]}>
                <cylinderGeometry args={[0.05, 0.06, 0.18, 8]} />
                <meshStandardMaterial color="#f3e3c2" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.24, 0]}>
                <sphereGeometry args={[0.045, 8, 8]} />
                <meshBasicMaterial color="#ffcf8a" toneMapped={false} />
              </mesh>
            </group>
          )
        })}
      </group>
    </group>
  )
}

/* ------------------------------ 拱窗与光柱 ------------------------------ */

function ArchedWindows() {
  const shaftTexture = useMemo(() => createLightShaftTexture(), [])
  // 高侧拱窗：位于侧墙书架上方的采光层，既不会被书架挡住，又能把光斜射到地面
  const windowPositions = useMemo(() => {
    const list: Array<{ position: [number, number, number]; rotation: [number, number, number] }> = []
    for (const side of [-1, 1] as const) {
      for (const z of [-4.6, 0.2, 4.2]) {
        list.push({
          position: [side * (ROOM.sideX - 0.14), 5.06, z],
          rotation: [0, (side * -Math.PI) / 2, 0],
        })
      }
    }
    return list
  }, [])

  const glassGeometry = useMemo(() => new THREE.ShapeGeometry(makeArchShape(2.2, 3.1)), [])
  const frameGeometry = useMemo(() => new THREE.ShapeGeometry(makeArchShape(2.52, 3.36)), [])
  const glassMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffe3b0',
        emissive: '#ffd79a',
        emissiveIntensity: 0.95,
        roughness: 0.55,
        side: THREE.DoubleSide,
      }),
    [],
  )
  const frameMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#3d2a1c',
        roughness: 0.66,
        metalness: 0.12,
        side: THREE.DoubleSide,
      }),
    [],
  )
  const mullionGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const mullionMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#4a3222', roughness: 0.6, metalness: 0.18 }),
    [],
  )
  const mullions = useMemo(() => {
    const list: Array<{
      position: [number, number, number]
      rotation?: [number, number, number]
      scale: [number, number, number]
    }> = []
    for (const item of windowPositions) {
      const side = item.position[0] > 0 ? 1 : -1
      for (const k of [-0.52, 0, 0.52]) {
        list.push({
          position: [item.position[0] - side * 0.075, item.position[1] + 1.28, item.position[2] + k],
          rotation: [0, 0, 0],
          scale: [0.07, 2.56, 0.07],
        })
      }
      list.push({
        position: [item.position[0] - side * 0.075, item.position[1] + 1.35, item.position[2]],
        scale: [2.1, 0.07, 0.07],
      })
    }
    return list
  }, [windowPositions])

  const glassTransforms = useMemo(
    () =>
      windowPositions.map((item) => {
        const side = item.position[0] > 0 ? 1 : -1
        return {
          position: [item.position[0] - side * 0.03, item.position[1], item.position[2]] as [
            number,
            number,
            number,
          ],
          rotation: item.rotation,
        }
      }),
    [windowPositions],
  )

  return (
    <group>
      <InstancedTransforms
        geometry={frameGeometry}
        material={frameMaterial}
        transforms={windowPositions}
      />
      <InstancedTransforms
        geometry={glassGeometry}
        material={glassMaterial}
        transforms={glassTransforms}
      />
      <InstancedTransforms
        geometry={mullionGeometry}
        material={mullionMaterial}
        transforms={mullions}
      />

      {/* 从右侧拱窗透入的暖金光柱：贴着窗洞向下倾斜，加法混合的轻体积感 */}
      {[
        { z: -4.6, opacity: 0.2 },
        { z: 0.2, opacity: 0.24 },
        { z: 4.2, opacity: 0.18 },
      ].map((shaft) => (
        <mesh
          key={shaft.z}
          position={[7.35, 3.5, shaft.z - 0.15]}
          rotation={[0, 0.12, -0.16]}
          renderOrder={2}
        >
          <planeGeometry args={[2.1, 6.2]} />
          <meshBasicMaterial
            map={shaftTexture}
            color="#ffd79c"
            transparent
            opacity={shaft.opacity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  )
}

/* ------------------------------- 旋转楼梯 ------------------------------- */

function SpiralStair() {
  const steps = 18
  const centerX = 7.3
  const centerZ = -2.6
  const stepRef = useRef<THREE.InstancedMesh>(null)
  const stepGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const stepMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.74, metalness: 0.04 }),
    [],
  )
  const railCurve = useMemo(() => {
    const points: THREE.Vector3[] = []
    for (let i = 0; i <= 40; i += 1) {
      const t = i / 40
      const angle = t * Math.PI * 2.1
      points.push(
        new THREE.Vector3(
          centerX + Math.cos(angle) * 0.92,
          0.55 + t * 4.2,
          centerZ + Math.sin(angle) * 0.92,
        ),
      )
    }
    return new THREE.CatmullRomCurve3(points)
  }, [])

  useLayoutEffect(() => {
    const mesh = stepRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    for (let index = 0; index < steps; index += 1) {
      const angle = (index / steps) * Math.PI * 2.1
      dummy.position.set(
        centerX + Math.cos(angle) * 0.62,
        0.18 + index * 0.24,
        centerZ + Math.sin(angle) * 0.62,
      )
      dummy.rotation.set(0, -angle, 0)
      dummy.scale.set(0.98, 0.1, 0.56)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [])

  return (
    <group>
      <instancedMesh ref={stepRef} args={[stepGeometry, stepMaterial, steps]} castShadow receiveShadow />
      {/* 中柱 */}
      <mesh position={[centerX, 2.4, centerZ]} castShadow>
        <cylinderGeometry args={[0.13, 0.16, 4.9, 12]} />
        <meshStandardMaterial color="#3b2a1d" roughness={0.6} metalness={0.2} />
      </mesh>
      {/* 螺旋扶手 */}
      <mesh>
        <tubeGeometry args={[railCurve, 44, 0.035, 6, false]} />
        <meshStandardMaterial color={PALETTE.gold} roughness={0.35} metalness={0.7} />
      </mesh>
    </group>
  )
}

/* ------------------------------- 拱形壁龛 ------------------------------- */

function ArchedNiches() {
  const backArchGeometry = useMemo(() => new THREE.ShapeGeometry(makeArchShape(3.72, 2.05)), [])
  const backArchMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#1f3429',
        roughness: 0.9,
        metalness: 0.04,
        emissive: '#3a2a16',
        emissiveIntensity: 0.18,
        side: THREE.DoubleSide,
      }),
    [],
  )
  const backTrimGeometry = useMemo(() => new THREE.TorusGeometry(1.8, 0.035, 8, 56, Math.PI), [])
  const trimMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: PALETTE.gold,
        roughness: 0.34,
        metalness: 0.7,
        emissive: '#6d4c20',
        emissiveIntensity: 0.22,
      }),
    [],
  )

  const backArchTransforms = useMemo(
    () =>
      SHELF_LAYOUTS.map((shelf) => ({
        position: [shelf.position[0], 4.86, ROOM.backZ - 0.08] as [number, number, number],
      })),
    [],
  )
  const backTrimTransforms = useMemo(
    () =>
      SHELF_LAYOUTS.map((shelf) => ({
        position: [shelf.position[0], 5.02, ROOM.backZ + 0.16] as [number, number, number],
      })),
    [],
  )

  return (
    <group>
      <InstancedTransforms
        geometry={backArchGeometry}
        material={backArchMaterial}
        transforms={backArchTransforms}
      />
      <InstancedTransforms
        geometry={backTrimGeometry}
        material={trimMaterial}
        transforms={backTrimTransforms}
      />
    </group>
  )
}

export function LibraryRoom({ quality }: { quality: QualitySettings }) {
  // 拱窗暖光极轻微的呼吸，强化“窗外有阳光”的错觉
  const windowGlowRef = useRef<THREE.Group>(null)
  useFrame((state) => {
    if (!windowGlowRef.current) return
    windowGlowRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.25) * 0.008
  })

  return (
    <group>
      <Floor quality={quality} />
      <Shell />
      <group ref={windowGlowRef}>
        <ArchedWindows />
      </group>
      <ArchedNiches />
      <SpiralStair />
      {/* GLB 建筑替换位：当前为 null，使用上方程序化几何；填入 URL 即可叠加/替换。 */}
      <ModelSlot url={LIBRARY_MODEL_SLOTS.architecture} />
    </group>
  )
}
