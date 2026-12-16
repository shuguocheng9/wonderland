import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { FLOATING_BOOKS } from '../data/library-layout'

interface FloatingBooksProps {
  reducedMotion: boolean
  enabled: boolean
}

export function FloatingBooks({ reducedMotion, enabled }: FloatingBooksProps) {
  const bodyRef = useRef<THREE.InstancedMesh>(null)
  const pagesRef = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const quaternion = useMemo(() => new THREE.Quaternion(), [])
  const offset = useMemo(() => new THREE.Vector3(), [])
  const color = useMemo(() => new THREE.Color(), [])
  const geometry = useMemo(() => new THREE.BoxGeometry(0.62, 0.09, 0.86), [])
  const pagesGeometry = useMemo(() => new THREE.BoxGeometry(0.55, 0.075, 0.8), [])
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.05 }), [])
  const pagesMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#f2e4c8', roughness: 0.95 }),
    [],
  )

  useFrame((state) => {
    if (!enabled) return
    const body = bodyRef.current
    const pages = pagesRef.current
    if (!body || !pages) return
    const time = state.clock.elapsedTime
    FLOATING_BOOKS.forEach((book, index) => {
      const bob = reducedMotion ? 0 : Math.sin(time * book.speed + book.phase) * 0.11
      const sway = reducedMotion ? 0 : Math.sin(time * book.speed * 0.7 + book.phase) * 0.08
      dummy.position.set(book.position[0] + sway, book.position[1] + bob, book.position[2])
      dummy.rotation.set(
        book.rotation[0] + (reducedMotion ? 0 : Math.sin(time * 0.4 + book.phase) * 0.06),
        book.rotation[1] + (reducedMotion ? 0 : time * 0.05 + book.phase * 0.1),
        book.rotation[2],
      )
      dummy.scale.setScalar(book.scale)
      dummy.updateMatrix()
      body.setMatrixAt(index, dummy.matrix)
      body.setColorAt(index, color.set(book.color))
      quaternion.setFromEuler(dummy.rotation)
      offset.set(0, 0.055, 0).applyQuaternion(quaternion).multiplyScalar(book.scale)
      dummy.position.add(offset)
      dummy.updateMatrix()
      pages.setMatrixAt(index, dummy.matrix)
    })
    body.instanceMatrix.needsUpdate = true
    pages.instanceMatrix.needsUpdate = true
    if (body.instanceColor) body.instanceColor.needsUpdate = true
    body.computeBoundingSphere()
    pages.computeBoundingSphere()
  })

  if (!enabled) return null

  return (
    <group>
      <instancedMesh
        ref={bodyRef}
        args={[geometry, material, FLOATING_BOOKS.length]}
        castShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={pagesRef}
        args={[pagesGeometry, pagesMaterial, FLOATING_BOOKS.length]}
        frustumCulled={false}
      />
    </group>
  )
}
