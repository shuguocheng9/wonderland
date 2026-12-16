import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { createContactShadowTexture, createTableTexture } from '../book3d/scene/textures'
import { useAssetTexture } from '../book3d/asset-slots'
import { BOOK_STAGE_POSITION } from '../flow/config'

/**
 * 两个环境资产槽位（本轮缺图 → 占位渲染）：
 *   readingDesk  阅读桌环境底图：有图时作为桌面贴图，缺图时程序化木纹/亚麻桌面。
 *   bookshelf    书架环境底图：有图时作为分类书架背景板，缺图时沿用既有 3D 图书馆。
 * 两者都不会阻塞渲染，也不会因为 404 抛错。
 */

const DESK_T = 0.055

export function ReadingDesk({ visible }: { visible: boolean }) {
  const deskArt = useAssetTexture('readingDesk')
  const fallback = useMemo(() => createTableTexture(), [])
  useEffect(() => () => fallback.dispose(), [fallback])
  const shadow = useMemo(() => createContactShadowTexture(), [])
  useEffect(() => () => shadow.dispose(), [shadow])

  const topTexture = deskArt ?? fallback
  useEffect(() => {
    if (deskArt) {
      deskArt.wrapS = THREE.ClampToEdgeWrapping
      deskArt.wrapT = THREE.ClampToEdgeWrapping
    }
  }, [deskArt])

  const groupRef = useRef<THREE.Group>(null)
  const fade = useRef(0)
  useFrame((_state, delta) => {
    const group = groupRef.current
    if (!group) return
    const target = visible ? 1 : 0
    fade.current += Math.sign(target - fade.current) * Math.min(Math.abs(target - fade.current), Math.min(delta, 0.1) / 0.4)
    group.visible = fade.current > 0.01
    group.scale.setScalar(0.96 + 0.04 * fade.current)
  })

  const [x, y, z] = BOOK_STAGE_POSITION
  const topY = y - 0.001
  return (
    <group ref={groupRef}>
      <group position={[x, topY - DESK_T / 2, z]}>
        {/* 桌面本体：木作台面 + 细微倒角 */}
        <RoundedBox
          args={[3.5, DESK_T, 2.1]}
          radius={0.012}
          smoothness={2}
          receiveShadow
        >
          <meshStandardMaterial color="#7a5636" roughness={0.72} metalness={0} />
        </RoundedBox>
        {/* 桌面材质层（阅读桌环境底图槽；缺图用程序化木纹/亚麻桌面） */}
        <mesh position={[0, DESK_T / 2 + 0.0002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3.42, 2.02]} />
          <meshStandardMaterial
            map={topTexture}
            color={deskArt ? '#ffffff' : '#c69b68'}
            roughness={0.86}
            metalness={0}
          />
        </mesh>
        {/* 阅读垫：深绿绒面。只有在阅读桌底图槽缺图时使用，避免盖住美术提供的桌面 */}
        {!deskArt ? (
          <>
            <mesh position={[0, DESK_T / 2 + 0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[3.06, 1.32]} />
              <meshStandardMaterial color="#2c4a3a" roughness={0.92} metalness={0} />
            </mesh>
            <mesh position={[0, DESK_T / 2 + 0.0006, 0.832]}>
              <boxGeometry args={[3.3, 0.002, 0.006]} />
              <meshStandardMaterial color="#b08d54" roughness={0.4} metalness={0.5} />
            </mesh>
            <mesh position={[0, DESK_T / 2 + 0.0006, -0.832]}>
              <boxGeometry args={[3.3, 0.002, 0.006]} />
              <meshStandardMaterial color="#b08d54" roughness={0.4} metalness={0.5} />
            </mesh>
          </>
        ) : null}
        {/* 桌前缘金色压条 */}
        <mesh position={[0, DESK_T / 2 + 0.0006, 1.042]}>
          <boxGeometry args={[3.46, 0.004, 0.01]} />
          <meshStandardMaterial color="#c9a468" roughness={0.35} metalness={0.55} />
        </mesh>
        {/* 书与桌面之间的接触阴影（贴合桌面） */}
        <mesh position={[0, DESK_T / 2 + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.3, 1.5, 1]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={shadow} transparent opacity={0.62} depthWrite={false} />
        </mesh>
      </group>
    </group>
  )
}

export function ShelfBackdrop({ visible }: { visible: boolean }) {
  const art = useAssetTexture('bookshelf')
  if (!art || !visible) return null
  // 整面背景：位于背墙前、书架单元之后，从书架之间的空隙与顶部露出。
  // 缺图时完全不渲染，沿用既有图书馆。
  return (
    <mesh position={[0, 4.3, -8.06]}>
      <planeGeometry args={[17.2, 8.6]} />
      <meshBasicMaterial map={art} toneMapped={false} />
    </mesh>
  )
}
