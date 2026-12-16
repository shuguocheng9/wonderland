import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type { Locale } from '../engine/contracts'
import { getBooksByCategory, getCategory, pickLocalized, type BookMeta } from '../content/catalog'
import { t } from '../scene-stage/ui-strings'
import { createContactShadowTexture } from '../book3d/scene/textures'
import type { LocaleCode } from '../scene-stage/locales'
import { SHELF_CENTER } from '../flow/config'
import { useAssetTexture } from '../book3d/asset-slots'
import {
  SHELF_BOOK_GAP,
  SHELF_BOOK_H,
  SHELF_BOOK_W,
  useShelfArtLayout,
  type ShelfArtLayout,
} from './artLayout'

/**
 * 分类书架（v8）。
 *
 * 设计约束：
 *   1. 环境墙不再是程序化木架：01-shelf.png 作为高清底图（DOM 层），
 *      本组件只负责“壁龛里的东西”，像素级对齐见 artLayout.ts；
 *   2. 壁龛中央摆 2–4 本真实 3D 绘本（有厚度、圆书脊、硬封面、纸口），
 *      悬停前移 + 金色反光，只有被选中的那本会被抽出；
 *   3. 底图里的背景藏书只是画面，没有任何热区；
 *   4. 壁龛铭牌仍按当前分类动态绘制，和书架内容同源。
 *   5. 万一底图加载失败，自动回落到 v7 的程序化书架，不会出现“书浮在虚空里”。
 */

const SHELF_W = 6.8
const SHELF_H = 4.9
const SHELF_D = 0.62
const NICHE_W = 5.05
/** 无底图时的程序化层板高度（书本底面）。 */
const BOOK_BOARD_Y = 1.55

const GOLD = '#c9a468'

/** 书本封面：皮革底 + 金色压纹边框 + 动态书名 + 状态角标。 */
function createBookCoverTexture(meta: BookMeta, locale: Locale) {
  // 画布宽高比 = 封面几何宽高比（1.15 : 0.86），避免文字被横向拉伸
  const W = 448
  const H = 336
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.CanvasTexture(canvas)

  const base = ctx.createLinearGradient(0, 0, W, H)
  base.addColorStop(0, meta.cover.base)
  base.addColorStop(0.55, meta.cover.deep)
  base.addColorStop(1, meta.cover.base)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)

  // 皮革颗粒
  for (let i = 0; i < 1600; i += 1) {
    const x = (i * 9301 + 49297) % 233280
    const y = (i * 233 + 917) % 233280
    ctx.fillStyle = `rgba(255,255,255,${0.012 + ((i % 7) * 0.004)})`
    ctx.fillRect((x / 233280) * W, (y / 233280) * H, 1.4, 1.4)
  }

  // 双线金框
  ctx.strokeStyle = 'rgba(201,164,104,0.86)'
  ctx.lineWidth = 3
  ctx.strokeRect(16, 16, W - 32, H - 32)
  ctx.lineWidth = 1
  ctx.strokeRect(26, 26, W - 52, H - 52)

  // 中央大字（书口图案）
  ctx.globalAlpha = 0.16
  ctx.fillStyle = meta.cover.ink
  ctx.font = '600 160px "Noto Serif SC", "Songti SC", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(meta.cover.glyph, W / 2, H * 0.5)
  ctx.globalAlpha = 1

  // 书名（随语言切换）
  const title = pickLocalized(meta.title, locale as Locale)
  ctx.fillStyle = meta.cover.ink
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const size = title.length > 10 ? 19 : title.length > 7 ? 24 : 30
  ctx.font = `600 ${size}px "Noto Serif SC", "Songti SC", serif`
  ctx.fillText(title, W / 2, H * 0.58, W - 96)

  // 出版社小字
  ctx.globalAlpha = 0.7
  ctx.font = '500 10px "Noto Serif SC", serif'
  ctx.fillText('WONDERLAND', W / 2, H * 0.72)
  ctx.globalAlpha = 1

  // 状态角标
  if (meta.status !== 'ready') {
    ctx.fillStyle = 'rgba(10,14,18,0.72)'
    ctx.fillRect(0, H - 44, W, 44)
    ctx.fillStyle = GOLD
    ctx.font = '600 15px "Noto Serif SC", serif'
    ctx.fillText(t('inProduction', locale as LocaleCode), W / 2, H - 22)
  } else if (meta.reviewLocked) {
    ctx.fillStyle = 'rgba(10,14,18,0.72)'
    ctx.fillRect(0, H - 44, W, 44)
    ctx.fillStyle = '#9fe6d5'
    ctx.font = '600 15px "Noto Serif SC", serif'
    ctx.fillText(t('reviewLocked', locale as LocaleCode), W / 2, H - 22)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

interface ShelfBookProps {
  meta: BookMeta
  locale: Locale
  position: [number, number, number]
  lean: number
  scale: number
  hovered: boolean
  hidden: boolean
  onHover: (bookId: string | null) => void
  onSelect: (meta: BookMeta) => void
}

/** 立在木板上的一本真实 3D 书：硬封面 + 书脊 + 纸口 + 接触阴影。 */
function ShelfBook({
  meta,
  locale,
  position,
  lean,
  scale,
  hovered,
  hidden,
  onHover,
  onSelect,
}: ShelfBookProps) {
  const group = useRef<THREE.Group>(null)
  const baseZ = useRef(position[2])
  const shadow = useMemo(() => createContactShadowTexture(), [])
  const coverTex = useMemo(() => createBookCoverTexture(meta, locale), [meta, locale])
  useEffect(() => () => coverTex.dispose(), [coverTex])
  useEffect(() => () => shadow.dispose(), [shadow])

  useEffect(() => {
    baseZ.current = position[2]
    if (group.current) group.current.position.z = position[2]
  }, [position])

  const coverMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: coverTex,
        color: '#ffffff',
        roughness: 0.55,
        metalness: 0.06,
        clearcoat: 0.32,
        clearcoatRoughness: 0.5,
        envMapIntensity: 0.6,
      }),
    [coverTex],
  )
  useEffect(() => () => coverMat.dispose(), [coverMat])

  useFrame((_state, delta) => {
    const node = group.current
    if (!node) return
    // 悬停 = 在原有 z 上向前推出一点，而不是把 z 拉向 0（会把书推到镜头后面）
    const targetZ = baseZ.current + (hovered ? 0.14 : 0)
    node.position.z += (targetZ - node.position.z) * Math.min(1, delta * 8)
    const targetLean = lean + (hovered ? -0.05 : 0)
    node.rotation.z += (targetLean - node.rotation.z) * Math.min(1, delta * 8)
  })
  useEffect(() => {
    if (group.current) group.current.rotation.z = lean
  }, [lean])

  if (hidden) return null

  return (
    <group
      ref={group}
      position={position}
      scale={scale}
      name={`shelf-book-${meta.bookId}`}
      onPointerEnter={(event) => {
        event.stopPropagation()
        onHover(meta.bookId)
        document.body.style.cursor = 'pointer'
      }}
      onPointerLeave={() => {
        onHover(null)
        document.body.style.cursor = ''
      }}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(meta)
      }}
    >
      {/* 接触阴影：贴在层板上 */}
      <mesh position={[0, 0.002, 0.02]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.62, 0.2, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={shadow} transparent opacity={0.72} depthWrite={false} />
      </mesh>

      {/* 壁龛背板方向的柔和落影：让书不是“贴”在底图上，而是站在壁龛里 */}
      <mesh position={[-0.03, SHELF_BOOK_H * 0.5 - 0.02, -0.075]} scale={[1.18, 1.02, 1]}>
        <planeGeometry args={[SHELF_BOOK_W, SHELF_BOOK_H]} />
        <meshBasicMaterial map={shadow} transparent opacity={0.32} depthWrite={false} />
      </mesh>

      {/* 书芯（纸张切边）：三面奶油白 */}
      <RoundedBox
        args={[SHELF_BOOK_W - 0.035, SHELF_BOOK_H - 0.03, 0.108]}
        radius={0.006}
        smoothness={2}
        position={[0.008, SHELF_BOOK_H / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#efe4c8" roughness={0.92} />
      </RoundedBox>

      {/* 前封面（朝观众） */}
      <RoundedBox
        args={[SHELF_BOOK_W, SHELF_BOOK_H, 0.02]}
        radius={0.008}
        smoothness={2}
        position={[0, SHELF_BOOK_H / 2, 0.053]}
        castShadow
        receiveShadow
        material={coverMat}
      />
      {/* 封底 */}
      <RoundedBox
        args={[SHELF_BOOK_W, SHELF_BOOK_H, 0.016]}
        radius={0.007}
        smoothness={2}
        position={[0, SHELF_BOOK_H / 2, -0.055]}
        castShadow
      >
        <meshStandardMaterial color={meta.cover.deep} roughness={0.7} metalness={0.04} />
      </RoundedBox>

      {/* 书脊：圆润装订 + 三道烫金 */}
      <RoundedBox
        args={[0.05, SHELF_BOOK_H, 0.13]}
        radius={0.02}
        smoothness={3}
        position={[-SHELF_BOOK_W / 2 + 0.014, SHELF_BOOK_H / 2, 0]}
        castShadow
      >
        <meshStandardMaterial color={meta.cover.deep} roughness={0.58} metalness={0.05} />
      </RoundedBox>
      {[0.18, 0.5, 0.82].map((ratio) => (
        <mesh key={ratio} position={[-SHELF_BOOK_W / 2 + 0.014, SHELF_BOOK_H * ratio, 0]}>
          <boxGeometry args={[0.052, 0.012, 0.132]} />
          <meshStandardMaterial color={GOLD} metalness={0.85} roughness={0.3} />
        </mesh>
      ))}

      {/* 悬停金色反光：薄薄一层高光片 */}
      {hovered ? (
        <mesh position={[0, SHELF_BOOK_H / 2, 0.064]}>
          <planeGeometry args={[SHELF_BOOK_W - 0.02, SHELF_BOOK_H - 0.02]} />
          <meshBasicMaterial
            color="#ffe6b0"
            transparent
            opacity={0.16}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}
    </group>
  )
}

/** 壁龛铭牌：用当前分类名动态绘制，和书架内容同源。 */
function createShelfLabelTexture(text: string) {
  const W = 640
  const H = 128
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.CanvasTexture(canvas)
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, '#e6cf9a')
  grad.addColorStop(0.5, '#c9a468')
  grad.addColorStop(1, '#8f6d3c')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(60,42,22,0.65)'
  ctx.lineWidth = 5
  ctx.strokeRect(12, 12, W - 24, H - 24)
  ctx.fillStyle = '#2a1d0f'
  ctx.font = '600 54px "Noto Serif SC", "Songti SC", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, W / 2, H / 2 + 2, W - 60)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** 两侧装饰藏书：只有书脊，没有热区（仅程序化回落时使用）。 */
function DecorRow({
  y,
  width,
  x,
  seed,
}: {
  y: number
  width: number
  x: number
  seed: number
}) {
  const items = useMemo(() => {
    const list: Array<{ x: number; h: number; w: number; color: string; tilt: number }> = []
    const palette = ['#3c5a48', '#7d3f34', '#b08a45', '#2f4256', '#6b6a3a', '#8a5a3a']
    let cursor = -width / 2
    let i = 0
    while (cursor < width / 2 - 0.06) {
      const rand = (n: number) => {
        const v = Math.sin((seed + i * 17 + n * 41) * 12.9898) * 43758.5453
        return v - Math.floor(v)
      }
      const w = 0.075 + rand(1) * 0.05
      const h = 0.42 + rand(2) * 0.24
      if (cursor + w > width / 2) break
      list.push({
        x: cursor + w / 2,
        h,
        w,
        color: palette[Math.floor(rand(3) * palette.length) % palette.length],
        tilt: (rand(4) - 0.5) * 0.05,
      })
      cursor += w + 0.012
      i += 1
    }
    return list
  }, [width, seed])

  return (
    <group position={[x, y, 0]}>
      {items.map((item, index) => (
        <group key={index} position={[item.x, 0, 0]} rotation={[0, 0, item.tilt]}>
          <mesh position={[0, item.h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[item.w, item.h, 0.22]} />
            <meshStandardMaterial color={item.color} roughness={0.8} metalness={0.02} />
          </mesh>
          {[0.2, 0.52, 0.84].map((ratio) => (
            <mesh key={ratio} position={[0, item.h * ratio, 0.111]}>
              <boxGeometry args={[item.w * 0.86, 0.008, 0.004]} />
              <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.4} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

/** 无底图时回落的程序化书架（v7 结构，仅在 01-shelf 加载失败时出现）。 */
function ProceduralShelfShell() {
  return (
    <>
      {/* 背板：墨绿皮革 + 竖向木肋 */}
      <mesh position={[0, SHELF_H / 2 + 0.1, -SHELF_D / 2 + 0.03]} receiveShadow>
        <boxGeometry args={[SHELF_W - 0.18, SHELF_H, 0.06]} />
        <meshStandardMaterial color="#22392f" roughness={0.86} metalness={0.02} />
      </mesh>
      {Array.from({ length: 13 }, (_, i) => (
        <mesh key={i} position={[-2.05 + i * 0.34, SHELF_H / 2 + 0.1, -SHELF_D / 2 + 0.075]}>
          <boxGeometry args={[0.035, SHELF_H - 0.2, 0.02]} />
          <meshStandardMaterial color="#2e4a3c" roughness={0.9} />
        </mesh>
      ))}

      {/* 侧柱 + 顶檐 + 踢脚 */}
      {[-1, 1].map((side) => (
        <RoundedBox
          key={side}
          args={[0.18, SHELF_H + 0.24, SHELF_D]}
          radius={0.02}
          smoothness={2}
          position={[side * (SHELF_W / 2 - 0.09), SHELF_H / 2 + 0.1, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#5a3d27" roughness={0.66} metalness={0.04} />
        </RoundedBox>
      ))}
      <RoundedBox
        args={[SHELF_W + 0.3, 0.2, SHELF_D + 0.12]}
        radius={0.03}
        smoothness={2}
        position={[0, SHELF_H + 0.28, 0.02]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#4a3020" roughness={0.6} />
      </RoundedBox>

      {/* 层板 */}
      <mesh position={[0, BOOK_BOARD_Y, 0.02]} receiveShadow castShadow>
        <boxGeometry args={[NICHE_W + 0.12, 0.055, SHELF_D - 0.04]} />
        <meshStandardMaterial color="#6b4a30" roughness={0.72} />
      </mesh>
      {[0.42, 2.62, 3.72].map((y) => (
        <mesh key={y} position={[0, y, 0.02]} receiveShadow>
          <boxGeometry args={[SHELF_W - 0.22, 0.05, SHELF_D - 0.06]} />
          <meshStandardMaterial color="#6b4a30" roughness={0.74} />
        </mesh>
      ))}

      {/* 两侧装饰书（无热区） */}
      {[
        { y: 0.62, width: 0.66, x: -2.96, seed: 3 },
        { y: 0.62, width: 0.66, x: 2.96, seed: 9 },
        { y: 2.82, width: 0.66, x: -2.96, seed: 17 },
        { y: 2.82, width: 0.66, x: 2.96, seed: 23 },
        { y: 3.92, width: 0.66, x: -2.96, seed: 31 },
        { y: 3.92, width: 0.66, x: 2.96, seed: 37 },
      ].map((row) => (
        <DecorRow key={`${row.x}-${row.y}`} {...row} />
      ))}
    </>
  )
}

export function CategoryShelf({
  categoryId,
  locale,
  selectedBookId,
  onSelect,
}: {
  categoryId: string | null
  locale: Locale
  selectedBookId: string | null
  onSelect: (meta: BookMeta) => void
}) {
  const [hoveredBookId, setHoveredBookId] = useState<string | null>(null)
  const books = useMemo(() => getBooksByCategory(categoryId), [categoryId])
  const shelfArt = useAssetTexture('bookshelf')
  const layout = useShelfArtLayout(books.length)

  const category = getCategory(categoryId)
  const labelText = category ? pickLocalized(category.title, locale) : ''
  const labelTexture = useMemo(() => createShelfLabelTexture(labelText), [labelText])
  useEffect(() => () => labelTexture.dispose(), [labelTexture])

  const artReady = Boolean(shelfArt)
  const [x, , z] = SHELF_CENTER
  const originX = artReady ? 0 : x
  const originZ = artReady ? 0 : z

  return (
    <group
      position={[originX, 0, originZ]}
      name="category-shelf"
      userData={{ categoryId, artBacked: artReady }}
    >
      {artReady ? null : <ProceduralShelfShell />}

      {/* 中央壁龛：2–4 本真实 3D 绘本 */}
      {books.map((book, index) => {
        const localX = (index - (books.length - 1) / 2) * SHELF_BOOK_GAP
        const position: [number, number, number] = artReady
          ? [layout.centerX + localX * layout.scale, layout.boardY + 0.003, layout.bookZ]
          : [localX, BOOK_BOARD_Y + 0.028, 0.05]
        return (
          <ShelfBook
            key={book.bookId}
            meta={book}
            locale={locale}
            position={position}
            lean={index === 0 ? 0.03 : index === books.length - 1 ? -0.03 : 0}
            scale={artReady ? layout.scale : 1}
            hovered={hoveredBookId === book.bookId}
            hidden={selectedBookId === book.bookId}
            onHover={setHoveredBookId}
            onSelect={onSelect}
          />
        )
      })}

      {/* 壁龛铭牌：只写当前分类，和书架内容同源 */}
      <mesh
        position={
          artReady
            ? [
                layout.centerX,
                layout.boardY + SHELF_BOOK_H * layout.scale + 0.3 * layout.scale,
                layout.bookZ - 0.06,
              ]
            : [0, BOOK_BOARD_Y + 1.72, -SHELF_D / 2 + 0.1]
        }
        scale={artReady ? layout.scale : 1}
      >
        <planeGeometry args={[1.7, 0.34]} />
        <meshStandardMaterial map={labelTexture} metalness={0.45} roughness={0.42} />
      </mesh>
    </group>
  )
}

/** 无底图时的书本位姿（仅回落渲染使用）。 */
export function getFallbackShelfSlot(
  categoryId: string | null,
  bookId: string | null,
): [number, number, number] {
  const books = getBooksByCategory(categoryId)
  const index = Math.max(0, books.findIndex((book) => book.bookId === bookId))
  const bookX = (index - (books.length - 1) / 2) * SHELF_BOOK_GAP
  return [
    SHELF_CENTER[0] + bookX - 0.64,
    BOOK_BOARD_Y + 0.03,
    SHELF_CENTER[2] + SHELF_D / 2,
  ]
}

export const SHELF_BOOK_SIZE = { width: SHELF_BOOK_W, height: SHELF_BOOK_H, thickness: 0.13 }
export type { ShelfArtLayout }
