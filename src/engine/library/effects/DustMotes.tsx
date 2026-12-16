import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

interface DustMotesProps {
  reducedMotion: boolean
  count: number
}

function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function DustMotes({ reducedMotion, count }: DustMotesProps) {
  const ref = useRef<THREE.Points>(null)

  const geometry = useMemo(() => {
    const positions = new Float32Array(Math.max(0, count) * 3)
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (seeded(i * 3 + 1) - 0.5) * 15
      positions[i * 3 + 1] = 1.1 + seeded(i * 3 + 2) * 6.2
      positions[i * 3 + 2] = -8 + seeded(i * 3 + 3) * 13
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return g
  }, [count])

  const material = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#ffdca6',
        size: 0.032,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  )

  useFrame((state, delta) => {
    const points = ref.current
    if (!points || reducedMotion) return
    points.rotation.y += delta * 0.012
    points.position.y = Math.sin(state.clock.elapsedTime * 0.22) * 0.08
  })

  if (count === 0) return null

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />
}
