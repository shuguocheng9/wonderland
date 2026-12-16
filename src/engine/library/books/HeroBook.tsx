import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BookSummary, Locale } from '../../contracts'
import { BOOK_COVER_PALETTE, getCategory, pickLocalized } from '../../../content/catalog'
import {
  BOOK_MOVE_MS,
  type ShelfLayout,
  getBookSlotTransform,
  getBookStageTransform,
} from '../data/library-layout'
import { createCoverTexture } from '../textures'

interface HeroBookProps {
  shelf: ShelfLayout
  book: BookSummary
  locale: Locale
  selected: boolean
  hovered: boolean
  reducedMotion: boolean
  /** 阅读模型已接管时隐藏槽位里的占位精装书。 */
  suppress?: boolean
  onHover: (hovering: boolean) => void
  onSelect: (shelf: ShelfLayout, book: BookSummary) => void
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

const MOVING = {
  fromPosition: new THREE.Vector3(),
  toPosition: new THREE.Vector3(),
  fromRotation: new THREE.Euler(),
  toRotation: new THREE.Euler(),
  fromScale: 1,
  toScale: 1,
  t: 1,
  duration: BOOK_MOVE_MS,
}

export function HeroBook({
  shelf,
  book,
  locale,
  selected,
  hovered,
  reducedMotion,
  suppress = false,
  onHover,
  onSelect,
}: HeroBookProps) {
  const groupRef = useRef<THREE.Group>(null)
  const motion = useRef({ ...MOVING })
  const hoverLift = useRef(0)
  const initialized = useRef(false)

  const palette = BOOK_COVER_PALETTE[book.bookId] ?? {
    base: '#26324d',
    deep: '#111827',
    ink: '#eef4ff',
    glyph: '书',
  }
  const category = getCategory(shelf.categoryId)
  const coverTexture = useMemo(
    () =>
      createCoverTexture({
        title: pickLocalized(book.title, locale),
        category: category ? pickLocalized(category.title, locale) : '',
        glyph: palette.glyph,
        base: palette.base,
        deep: palette.deep,
        ink: palette.ink,
      }),
    [book.title, category, locale, palette.base, palette.deep, palette.glyph, palette.ink],
  )

  useEffect(() => {
    const group = groupRef.current
    if (!group) return
    const target = selected ? getBookStageTransform(shelf) : getBookSlotTransform(shelf)
    const isFirst = !initialized.current
    initialized.current = true
    motion.current.fromPosition.copy(group.position)
    motion.current.fromRotation.copy(group.rotation)
    motion.current.fromScale = group.scale.x
    motion.current.toPosition.set(...target.position)
    motion.current.toRotation.set(...target.rotation)
    motion.current.toScale = target.scale[0]
    motion.current.t = isFirst ? 1 : 0
    motion.current.duration = reducedMotion ? 160 : BOOK_MOVE_MS
    if (isFirst) {
      group.position.set(...target.position)
      group.rotation.set(...target.rotation)
      group.scale.setScalar(target.scale[0])
    }
  }, [selected, shelf, reducedMotion])

  useFrame((state, delta) => {
    const group = groupRef.current
    if (!group) return
    const m = motion.current
    if (m.t < 1) {
      m.t = Math.min(1, m.t + (delta * 1000) / m.duration)
      const k = easeInOutCubic(m.t)
      group.position.lerpVectors(m.fromPosition, m.toPosition, k)
      group.rotation.set(
        m.fromRotation.x + (m.toRotation.x - m.fromRotation.x) * k,
        m.fromRotation.y + (m.toRotation.y - m.fromRotation.y) * k,
        m.fromRotation.z + (m.toRotation.z - m.fromRotation.z) * k,
      )
      group.scale.setScalar(m.fromScale + (m.toScale - m.fromScale) * k)
    }

    const liftTarget = hovered && !selected ? 0.018 : 0
    hoverLift.current = THREE.MathUtils.damp(hoverLift.current, liftTarget, 12, delta)
    const amp = selected ? 0.035 : 0.01
    const bob = reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * (selected ? 0.9 : 0.55) + shelf.order) * amp
    if (m.t >= 1) {
      group.position.y = m.toPosition.y + hoverLift.current + bob
      group.rotation.z = m.toRotation.z + (selected && !reducedMotion
        ? Math.sin(state.clock.elapsedTime * 0.7) * 0.018
        : 0)
    }
  })

  if (suppress) return null

  return (
    <group ref={groupRef}>
      {/* 点击/悬停代理：比书本略大，保证儿童鼠标/触屏容易命中，并阻止事件穿透到分类书架 */}
      <mesh
        position={[0, 0, 0.03]}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(shelf, book)
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          onHover(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          onHover(false)
          document.body.style.cursor = ''
        }}
      >
        <boxGeometry args={[1.02, 1.34, 0.34]} />
        <meshBasicMaterial transparent opacity={0.001} depthWrite={false} colorWrite={false} />
      </mesh>
      {/* 封面硬板 */}
      <RoundedBox args={[0.86, 1.2, 0.055]} radius={0.018} smoothness={2} position={[0, 0, -0.045]} castShadow>
        <meshStandardMaterial color={palette.base} roughness={0.62} metalness={0.08} />
      </RoundedBox>
      {/* 书页块 */}
      <RoundedBox args={[0.8, 1.13, 0.1]} radius={0.012} smoothness={2} position={[0, -0.005, 0.005]} castShadow>
        <meshStandardMaterial color="#e9d9bb" roughness={0.92} metalness={0} />
      </RoundedBox>
      {/* 封面正面 */}
      <RoundedBox args={[0.86, 1.2, 0.04]} radius={0.018} smoothness={2} position={[0, 0, 0.055]} castShadow>
        <meshStandardMaterial color={palette.deep} roughness={0.58} metalness={0.1} />
      </RoundedBox>
      {/* 封面插画（程序化 CanvasTexture，可替换为 GLB/贴图槽位） */}
      <mesh position={[0, 0, 0.079]}>
        <planeGeometry args={[0.78, 1.1]} />
        <meshStandardMaterial
          map={coverTexture}
          roughness={0.55}
          metalness={0.04}
          emissiveMap={coverTexture}
          emissive="#ffffff"
          emissiveIntensity={0.1}
        />
      </mesh>
      {/* 书脊 */}
      <RoundedBox args={[0.07, 1.21, 0.17]} radius={0.015} smoothness={2} position={[-0.43, 0, 0.0]} castShadow>
        <meshStandardMaterial color={palette.deep} roughness={0.5} metalness={0.16} />
      </RoundedBox>
      {selected && (
        <pointLight position={[0, 0.15, 0.8]} intensity={3.2} distance={3.2} color="#ffd9a0" />
      )}
    </group>
  )
}
