import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BookSummary, CategoryId, Locale } from '../../contracts'
import { getCategory, pickLocalized } from '../../../content/catalog'
import {
  DECOR_BOOKS,
  SHELF_LAYOUTS,
  WOOD_PARTS,
  type ShelfLayout,
} from '../data/library-layout'
import { createPlaqueTexture } from '../textures'
import { HeroBook } from '../books/HeroBook'

/**
 * 四个学习区的立体徽记。
 *
 * 每个区在空间里有独立的轮廓与主题装饰，孩子从门口就能靠形状分辨，
 * 而不是只能读底部按钮。所有徽记共用香槟金材质 + 各区强调色微光。
 */
function ZoneCrest({ shelf }: { shelf: ShelfLayout }) {
  const gold = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#d8b878',
        metalness: 0.72,
        roughness: 0.32,
        emissive: shelf.accent,
        emissiveIntensity: 0.16,
      }),
    [shelf.accent],
  )
  const accent = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: shelf.accent,
        metalness: 0.2,
        roughness: 0.55,
        emissive: shelf.accent,
        emissiveIntensity: 0.5,
      }),
    [shelf.accent],
  )

  if (shelf.categoryId === 'poetry') {
    // 古诗区：展开的卷轴 + 羽毛笔 + 弯月
    return (
      <group>
        <mesh rotation={[0, 0, Math.PI / 2]} material={gold}>
          <cylinderGeometry args={[0.11, 0.11, 0.66, 14]} />
        </mesh>
        <mesh position={[0, 0, 0.05]} material={accent}>
          <boxGeometry args={[0.56, 0.34, 0.02]} />
        </mesh>
        <mesh position={[0.34, 0.2, 0.06]} rotation={[0, 0, -0.42]} material={gold}>
          <coneGeometry args={[0.07, 0.42, 8]} />
        </mesh>
        <mesh position={[-0.4, 0.24, 0.02]} rotation={[0, 0, Math.PI / 2]} material={accent}>
          <torusGeometry args={[0.16, 0.035, 8, 24, Math.PI * 1.25]} />
        </mesh>
      </group>
    )
  }

  if (shelf.categoryId === 'language') {
    // 语言区：地球仪 + 上下两片打开的书页
    return (
      <group>
        <mesh material={accent}>
          <sphereGeometry args={[0.24, 18, 14]} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={gold}>
          <torusGeometry args={[0.24, 0.016, 6, 28]} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2.4]} material={gold}>
          <torusGeometry args={[0.24, 0.016, 6, 28]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * 0.26, -0.3, 0.04]}
            rotation={[0.32, 0, side * 0.36]}
            material={gold}
          >
            <boxGeometry args={[0.36, 0.24, 0.025]} />
          </mesh>
        ))}
      </group>
    )
  }

  if (shelf.categoryId === 'mathematics') {
    // 数学区：星盘 + 正多面体 + 量角弧
    return (
      <group>
        <mesh material={gold}>
          <icosahedronGeometry args={[0.2, 0]} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={accent}>
          <torusGeometry args={[0.34, 0.022, 8, 32]} />
        </mesh>
        <mesh rotation={[0, 0.5, 0.4]} material={gold}>
          <torusGeometry args={[0.34, 0.014, 6, 32]} />
        </mesh>
        <mesh position={[0, -0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={gold}>
          <torusGeometry args={[0.18, 0.02, 6, 20, Math.PI]} />
        </mesh>
      </group>
    )
  }

  // 身体与安全区：盾牌 + 十字 + 心形护符
  return (
    <group>
      <mesh material={accent} scale={[0.82, 1, 0.5]}>
        <cylinderGeometry args={[0.3, 0.3, 0.05, 5]} />
      </mesh>
      <mesh position={[0, 0.06, 0.04]} material={gold}>
        <boxGeometry args={[0.34, 0.06, 0.03]} />
      </mesh>
      <mesh position={[0, 0.0, 0.04]} material={gold}>
        <boxGeometry args={[0.07, 0.34, 0.03]} />
      </mesh>
      <mesh position={[0, 0.34, 0]} rotation={[0, 0, Math.PI]} material={gold}>
        <torusGeometry args={[0.1, 0.028, 8, 16, Math.PI]} />
      </mesh>
    </group>
  )
}

export function ShelfFurniture() {
  const woodRef = useRef<THREE.InstancedMesh>(null)
  const decorRef = useRef<THREE.InstancedMesh>(null)
  const accentRef = useRef<THREE.InstancedMesh>(null)

  const woodGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const decorGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.04 }),
    [],
  )
  const decorMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.03 }),
    [],
  )
  const accentGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const accentMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ toneMapped: false }),
    [],
  )

  useLayoutEffect(() => {
    const mesh = woodRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    WOOD_PARTS.forEach((part, index) => {
      dummy.position.set(...part.position)
      dummy.rotation.set(...(part.rotation ?? [0, 0, 0]))
      dummy.scale.set(...part.size)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      mesh.setColorAt(index, color.set(part.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [])

  useLayoutEffect(() => {
    const mesh = decorRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    DECOR_BOOKS.forEach((book, index) => {
      dummy.position.set(...book.position)
      dummy.rotation.set(...book.rotation)
      dummy.scale.set(...book.size)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      mesh.setColorAt(index, color.set(book.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [])

  useLayoutEffect(() => {
    const mesh = accentRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    SHELF_LAYOUTS.forEach((shelf, index) => {
      dummy.position.set(shelf.position[0], 5.13, -7.04)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(2.95, 0.035, 0.035)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      mesh.setColorAt(index, color.set(shelf.accent))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [])

  return (
    <group>
      <instancedMesh
        ref={woodRef}
        args={[woodGeometry, woodMaterial, WOOD_PARTS.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={decorRef}
        args={[decorGeometry, decorMaterial, DECOR_BOOKS.length]}
      />
      <instancedMesh ref={accentRef} args={[accentGeometry, accentMaterial, SHELF_LAYOUTS.length]} />
    </group>
  )
}

interface ShelfRowProps {
  shelf: ShelfLayout
  book: BookSummary
  locale: Locale
  focused: boolean
  categoryHovered: boolean
  selectedBookId: string | null
  hoveredBookId: string | null
  reducedMotion: boolean
  /** 书本已浮出书架时，隐藏槽位里的精装书，避免与阅读模型重叠。 */
  suppressBook?: boolean
  onCategoryFocus: (categoryId: CategoryId) => void
  onCategoryHover: (categoryId: CategoryId | null) => void
  onBookHover: (bookId: string | null) => void
  onBookSelect: (shelf: ShelfLayout, book: BookSummary) => void
}

export function ShelfRow({
  shelf,
  book,
  locale,
  focused,
  categoryHovered,
  selectedBookId,
  hoveredBookId,
  reducedMotion,
  suppressBook = false,
  onCategoryFocus,
  onCategoryHover,
  onBookHover,
  onBookSelect,
}: ShelfRowProps) {
  const category = getCategory(shelf.categoryId)
  const plaqueTexture = useMemo(
    () =>
      createPlaqueTexture({
        title: category ? category.title.zh : shelf.categoryId,
        subtitle: category ? category.title.en : '',
        accent: shelf.accent,
        glow: shelf.glow,
      }),
    [category, shelf.accent, shelf.glow, shelf.categoryId],
  )

  const emphasize = focused || categoryHovered
  const selected = selectedBookId === book.bookId

  return (
    <group position={[0, 0, 0]}>
      {/* 整面书架命中代理：位于精装绘本之后，书本点击会 stopPropagation，不会穿透 */}
      <mesh
        position={[shelf.position[0], 2.75, shelf.position[2] + 0.4]}
        onClick={(event) => {
          event.stopPropagation()
          onCategoryFocus(shelf.categoryId)
        }}
        onPointerEnter={(event) => {
          event.stopPropagation()
          onCategoryHover(shelf.categoryId)
          document.body.style.cursor = 'pointer'
        }}
        onPointerLeave={() => {
          onCategoryHover(null)
          document.body.style.cursor = ''
        }}
      >
        <planeGeometry args={[shelf.width + 0.1, shelf.height + 0.9]} />
        <meshBasicMaterial transparent opacity={0.001} depthWrite={false} />
      </mesh>

      {/* 分类铭牌：中文 + 英文立体分区名，远处也能读 */}
      <mesh position={[shelf.position[0], 5.72, -7.15]}>
        <planeGeometry args={[2.62, 0.85]} />
        <meshStandardMaterial
          map={plaqueTexture}
          roughness={0.55}
          metalness={0.1}
          emissiveMap={plaqueTexture}
          emissive={shelf.glow}
          emissiveIntensity={emphasize ? 0.42 : 0.14}
        />
      </mesh>

      {/* 分区立体徽记：卷轴/地球/星盘/盾牌 */}
      <group position={[shelf.position[0], 6.42, -7.12]} scale={emphasize ? 1.12 : 1}>
        <ZoneCrest shelf={shelf} />
      </group>

      {/* 书架两侧暖光壁灯，替代原来的冷色水晶信标 */}
      {[-1, 1].map((side) => (
        <group key={side} position={[shelf.position[0] + side * 1.72, 5.4, -7.16]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.1, 8]} />
            <meshStandardMaterial color="#b98d4f" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.04, 0.06]}>
            <sphereGeometry args={[0.085, 10, 8]} />
            <meshBasicMaterial color="#ffd9a4" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* 书本背后的柔光，让精装绘本从装饰书中跳出来 */}
      <mesh position={[shelf.position[0], 2.62, -7.02]}>
        <planeGeometry args={[1.18, 1.55]} />
        <meshBasicMaterial
          color={shelf.glow}
          transparent
          opacity={emphasize ? 0.34 : 0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <HeroBook
        shelf={shelf}
        book={book}
        locale={locale}
        selected={selected}
        hovered={hoveredBookId === book.bookId}
        reducedMotion={reducedMotion}
        suppress={suppressBook}
        onHover={(hovering) => onBookHover(hovering ? book.bookId : null)}
        onSelect={onBookSelect}
      />
    </group>
  )
}
