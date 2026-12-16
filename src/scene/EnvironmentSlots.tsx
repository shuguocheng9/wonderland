import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { createContactShadowTexture, createTableTexture } from '../book3d/scene/textures'
import { useAssetTexture } from '../book3d/asset-slots'
import { BOOK_STAGE_POSITION } from '../flow/config'
import { DESK_ART } from '../content/art-assets'

/**
 * 阅读桌环境槽位（v8）。
 *
 * 02-desk.png 到位后，桌面不再是 3D 木板：底图本身就是一张暖色木桌，
 * 这里只保留两样“跟着图走”的东西：
 *   1. 阴影接收平面（ShadowMaterial）：与图片桌面共面（书底高度），
 *      只显示真实投影，不遮挡底图；主光方向改到右上后，影子朝左前方，
 *      与图片里右上黄铜台灯的主光一致；
 *   2. 书与桌面的接触阴影（径向渐变），贴在同一平面上，让书“坐实”。
 * 底图缺失时自动回落到 v7 的程序化木桌，不会出现无桌可站的画面。
 */

const DESK_T = 0.055

export function ReadingDesk({ visible }: { visible: boolean }) {
  const deskArt = useAssetTexture('readingDesk')
  const fallback = useMemo(() => createTableTexture(), [])
  useEffect(() => () => fallback.dispose(), [fallback])
  const shadow = useMemo(() => createContactShadowTexture(), [])
  useEffect(() => () => shadow.dispose(), [shadow])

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

  if (deskArt) {
    return (
      <group ref={groupRef}>
        {/* 阴影接收平面：水平面与书底同高，透视/消失点由 02-desk 机位决定（见 DELIVERY-V8 第 3 节） */}
        <mesh
          position={[x, y - 0.004, z - 1.4]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          name="desk-shadow-catcher"
        >
          <planeGeometry args={[16, 12]} />
          <shadowMaterial transparent opacity={0.62} color="#2a1608" />
        </mesh>
        {/* 书本与桌面之间的接触阴影：贴在同一平面上，只露出书外一圈 */}
        <mesh position={[x, y + 0.0008, z]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.1, 1.45, 1]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={shadow} transparent opacity={0.55} depthWrite={false} />
        </mesh>
      </group>
    )
  }

  const topY = y - 0.001
  return (
    <group ref={groupRef}>
      <group position={[x, topY - DESK_T / 2, z]}>
        <RoundedBox args={[3.5, DESK_T, 2.1]} radius={0.012} smoothness={2} receiveShadow>
          <meshStandardMaterial color="#7a5636" roughness={0.72} metalness={0} />
        </RoundedBox>
        <mesh position={[0, DESK_T / 2 + 0.0002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3.42, 2.02]} />
          <meshStandardMaterial map={fallback} color="#c69b68" roughness={0.86} metalness={0} />
        </mesh>
        <mesh position={[0, DESK_T / 2 + 0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3.06, 1.32]} />
          <meshStandardMaterial color="#2c4a3a" roughness={0.92} metalness={0} />
        </mesh>
        <mesh position={[0, DESK_T / 2 + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.3, 1.5, 1]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={shadow} transparent opacity={0.62} depthWrite={false} />
        </mesh>
      </group>
    </group>
  )
}

/** 01-shelf 已接管分类页背景；这里仅保留 02-desk 的尺寸常量供文档核对。 */
export const DESK_ART_SIZE = { width: DESK_ART.width, height: DESK_ART.height }
