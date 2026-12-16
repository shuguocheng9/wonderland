import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { STARS } from '../data/library-layout'

interface StarFieldProps {
  reducedMotion: boolean
  count: number
}

export function StarField({ reducedMotion, count }: StarFieldProps) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const groupRef = useRef<THREE.Group>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const geometry = useMemo(() => new THREE.OctahedronGeometry(1, 0), [])
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.92 }),
    [],
  )
  const color = useMemo(() => new THREE.Color(), [])
  const stars = useMemo(() => STARS.slice(0, Math.max(0, count)), [count])

  useFrame((state) => {
    const mesh = ref.current
    if (!mesh) return
    const time = state.clock.elapsedTime
    stars.forEach((star, index) => {
      const twinkle = reducedMotion ? 1 : 0.72 + Math.sin(time * 1.6 + star.phase) * 0.28
      dummy.position.set(...star.position)
      dummy.rotation.set(time * 0.12 + star.phase, time * 0.18 + star.phase, 0)
      dummy.scale.setScalar(star.scale * twinkle)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      mesh.setColorAt(index, color.set(star.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    if (groupRef.current && !reducedMotion) {
      groupRef.current.rotation.y = Math.sin(time * 0.05) * 0.03
    }
  })

  if (stars.length === 0) return null

  return (
    <group ref={groupRef}>
      <instancedMesh ref={ref} args={[geometry, material, stars.length]} frustumCulled={false} />
    </group>
  )
}
