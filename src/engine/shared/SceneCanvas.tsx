import { Canvas } from '@react-three/fiber'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import type { QualitySettings } from './quality'

export interface SceneCanvasProps {
  children: ReactNode
  quality: QualitySettings
  initialCamera: { position: [number, number, number]; fov: number }
  frameloop?: 'always' | 'demand'
  onContextLost?: () => void
  onReady?: () => void
}

/**
 * 全站单一 Canvas。LibraryScene / 未来的 BookEngine 共用这一份 WebGL 上下文。
 * 降级由外层 probeWebGL2 + SceneErrorBoundary 负责。
 */
export function SceneCanvas({
  children,
  quality,
  initialCamera,
  frameloop = 'always',
  onContextLost,
  onReady,
}: SceneCanvasProps) {
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const [created, setCreated] = useState(false)
  const onContextLostRef = useRef(onContextLost)
  onContextLostRef.current = onContextLost

  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || !created) return
    const canvas = renderer.domElement
    const handleLost = (event: Event) => {
      event.preventDefault()
      onContextLostRef.current?.()
    }
    canvas.addEventListener('webglcontextlost', handleLost)
    return () => canvas.removeEventListener('webglcontextlost', handleLost)
  }, [created])

  return (
    <Canvas
      dpr={quality.dpr}
      shadows={quality.shadows}
      frameloop={frameloop}
      gl={{
        antialias: quality.antialias,
        // 阅读/分类环境由官方美术底图（DOM）承担，画布必须透明才能叠在图片之上。
        alpha: true,
        powerPreference: 'high-performance',
        stencil: false,
        depth: true,
        failIfMajorPerformanceCaveat: false,
      }}
      camera={{
        position: initialCamera.position,
        fov: initialCamera.fov,
        near: 0.08,
        far: 60,
      }}
      onCreated={({ gl, scene }) => {
        rendererRef.current = gl
        // SwiftShader 下 shader 编译是首帧尖峰的主要来源；生产构建关闭详细错误检查，
        // 减少每个 program 的编译期日志开销（不影响画面）。
        gl.debug.checkShaderErrors = !import.meta.env.DEV
        ;(window as unknown as { __wonderlandRenderer?: THREE.WebGLRenderer }).__wonderlandRenderer = gl
        gl.toneMapping =
          quality.tier === 'low' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.14
        gl.outputColorSpace = THREE.SRGBColorSpace
        if (quality.shadows) {
          gl.shadowMap.type = THREE.PCFSoftShadowMap
        }
        // 透明画布：不设 scene.background，环境由 DOM 美术底图提供。
        scene.background = null
        gl.setClearColor(0x000000, 0)
        setCreated(true)
        requestAnimationFrame(() => onReady?.())
      }}
    >
      {children}
    </Canvas>
  )
}
