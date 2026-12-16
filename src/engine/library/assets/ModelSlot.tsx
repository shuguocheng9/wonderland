import { useGLTF } from '@react-three/drei'
import { Suspense, type ReactNode } from 'react'
import type { Vec3 } from '../../contracts'

/**
 * GLB 加载位占位。
 * 当前没有模型资产，LIBRARY_MODEL_SLOTS.* 全部为 null，场景使用程序化几何。
 * 后续把 GLB 放到 public/models/ 并填入 URL 即可在这个槽位替换建筑/书本装饰；
 * fallback 在加载中/缺失时保留程序化几何，避免白屏。
 */
export const LIBRARY_MODEL_SLOTS: {
  architecture: string | null
  heroBookDecoration: string | null
} = {
  architecture: null,
  heroBookDecoration: null,
}

interface ModelSlotProps {
  url?: string | null
  fallback?: ReactNode
  position?: Vec3
  rotation?: Vec3
  scale?: Vec3 | number
}

function LoadedModel({ url, position, rotation, scale }: ModelSlotProps & { url: string }) {
  const gltf = useGLTF(url)
  const scene = Array.isArray(gltf) ? gltf[0].scene : gltf.scene
  return (
    <primitive
      object={scene}
      position={position ? [...position] : undefined}
      rotation={rotation ? [...rotation] : undefined}
      scale={typeof scale === 'number' ? scale : scale ? [...scale] : undefined}
    />
  )
}

export function ModelSlot({ url, fallback = null, position, rotation, scale }: ModelSlotProps) {
  if (!url) return <>{fallback}</>
  return (
    <Suspense fallback={<>{fallback}</>}>
      <LoadedModel url={url} position={position} rotation={rotation} scale={scale} />
    </Suspense>
  )
}
