import { useFrame, useThree } from '@react-three/fiber'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import * as THREE from 'three'
import type {
  BookId,
  BookSummary,
  LibrarySceneHandle,
  LibrarySceneProps,
  Locale,
  WorldTransform,
} from '../contracts'
import { PerfSampler } from '../shared/PerfSampler'
import { perfState } from '../shared/perf'
import { LibraryLighting } from '../shared/Lighting'
import { getQualitySettings } from '../shared/quality'
import { CameraNavigator } from './camera/LibraryCamera'
import {
  BOOK_MOVE_MS,
  CATEGORY_MOVE_MS,
  INTRO_DURATION_MS,
  INTRO_POSE,
  OVERVIEW_POSE,
  SHELF_LAYOUTS,
  getBookSlotTransform,
  getBookStageTransform,
  getShelf,
  getShelfPose,
} from './data/library-layout'
import { LibraryRoom } from './room/LibraryRoom'
import { ShelfFurniture, ShelfRow } from './shelves/ShelfRow'
import { FloatingBooks } from './books/FloatingBook'
import { StarField } from './effects/StarField'
import { DustMotes } from './effects/DustMotes'

export interface LibrarySceneHandleInternal extends LibrarySceneHandle {
  /** 本轮附加：返回书架时清除“正在浮起/已浮起”的书本。 */
  clearBookPresentation(): void
  /** 调试/验收用：当前相机位姿。 */
  getCameraPose(): { position: [number, number, number]; target: [number, number, number] }
}

type LibraryScenePropsExtended = LibrarySceneProps

interface DiamondDebugWindow extends Window {
  __wonderlandDebug?: Record<string, unknown>
}

export const LibraryScene = forwardRef<LibrarySceneHandleInternal, LibraryScenePropsExtended>(
  function LibraryScene(
    {
      contractVersion,
      categories,
      books,
      focusedCategoryId = null,
      quality,
      reducedMotion,
      active,
      onReady,
      onCategoryFocus,
      onBookActivate,
      onError,
    },
    ref,
  ) {
    const settings = useMemo(() => getQualitySettings(quality), [quality])
    const locale = useMemo<Locale>(
      () =>
        typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('en')
          ? 'en-US'
          : 'zh-CN',
      [],
    )
    const gl = useThree((state) => state.gl)
    const camera = useThree((state) => state.camera)
    const size = useThree((state) => state.size)
    const cameraNav = useMemo(() => new CameraNavigator(INTRO_POSE), [])
    /** 竖屏时倍率更窄，overview 后撤并略微加宽，避免四列书架全部被裁掉。 */
    const overviewPose = useMemo(
      () =>
        size.width < size.height
          ? { position: [0, 3.6, 10.8] as const, target: [0, 3.0, -6.7] as const, fov: 56 }
          : OVERVIEW_POSE,
      [size.width, size.height],
    )
    const introStarted = useRef(false)
    const introFrames = useRef(0)
    const readyFired = useRef(false)
    const [hoveredCategoryId, setHoveredCategoryId] = useState<string | null>(null)
    const [hoveredBookId, setHoveredBookId] = useState<string | null>(null)
    const [presentedBookId, setPresentedBookId] = useState<BookId | null>(null)

    const shelfBookPairs = useMemo(
      () =>
        SHELF_LAYOUTS.map((shelf) => ({
          shelf,
          book: books.find((item) => item.categoryId === shelf.categoryId) ?? null,
        })).filter(
          (pair): pair is { shelf: (typeof SHELF_LAYOUTS)[number]; book: BookSummary } =>
            pair.book !== null,
        ),
      [books],
    )

    const presentedPair = useMemo(() => {
      if (!presentedBookId) return null
      return shelfBookPairs.find((pair) => pair.book.bookId === presentedBookId) ?? null
    }, [presentedBookId, shelfBookPairs])

    const effectiveCategoryId = presentedPair
      ? presentedPair.shelf.categoryId
      : focusedCategoryId
    const effectiveShelf = getShelf(effectiveCategoryId)

    // 相机轨迹：目标改变时从当前实际位姿重新出发，不跳帧。
    // 初始 intro 延后到前几帧渲染完成后再启动，避免着色器编译时间吃掉推进过程。
    useEffect(() => {
      if (!focusedCategoryId && !presentedPair && !introStarted.current) return
      const pose = presentedPair
        ? presentedPair.shelf.bookPose
        : focusedCategoryId
          ? getShelfPose(focusedCategoryId)
          : overviewPose
      const duration = reducedMotion ? 180 : presentedPair ? BOOK_MOVE_MS : CATEGORY_MOVE_MS
      cameraNav.transitionTo(pose, duration, { easing: 'inOut' })
      introStarted.current = true
    }, [focusedCategoryId, presentedPair, cameraNav, reducedMotion, overviewPose])

    // 书本浮起完成后再交接给 BookEngine；点击另一本书会取消上一次交接。
    useEffect(() => {
      if (!presentedPair) return
      const delay = reducedMotion ? 180 : BOOK_MOVE_MS
      const timer = window.setTimeout(() => {
        const origin: WorldTransform = getBookStageTransform(presentedPair.shelf)
        onBookActivate?.({
          bookId: presentedPair.book.bookId,
          categoryId: presentedPair.shelf.categoryId,
          origin,
        })
      }, delay)
      return () => window.clearTimeout(timer)
    }, [presentedPair, reducedMotion, onBookActivate])

    useEffect(() => {
      gl.domElement.style.pointerEvents = active ? 'auto' : 'none'
      return () => {
        gl.domElement.style.pointerEvents = 'auto'
      }
    }, [active, gl])

    useEffect(() => {
      if (readyFired.current) return
      readyFired.current = true
      const frame = requestAnimationFrame(() => onReady?.())
      return () => cancelAnimationFrame(frame)
    }, [onReady])

    useEffect(() => {
      return () => {
        document.body.style.cursor = ''
      }
    }, [])

    useFrame((state) => {
      if (!introStarted.current && !focusedCategoryId && !presentedPair) {
        introFrames.current += 1
        if (introFrames.current >= 2) {
          introStarted.current = true
          cameraNav.transitionTo(overviewPose, reducedMotion ? 180 : INTRO_DURATION_MS, {
            easing: 'inOut',
          })
        }
      }
      const pose = cameraNav.update()
      const perspective = camera as THREE.PerspectiveCamera
      perspective.position.set(...pose.position)
      perspective.lookAt(pose.target[0], pose.target[1], pose.target[2])
      if (Math.abs(perspective.fov - pose.fov) > 0.001) {
        perspective.fov = pose.fov
        perspective.updateProjectionMatrix()
      }

      const debugWindow = window as DiamondDebugWindow
      const projection = new THREE.Vector3()
      perspective.updateMatrixWorld()
      const projectedShelves = SHELF_LAYOUTS.map((shelf) => {
        projection.set(shelf.position[0], 5.1, shelf.position[2] + 0.2).project(perspective)
        return {
          categoryId: shelf.categoryId,
          screen: {
            x: Math.round(((projection.x + 1) / 2) * state.size.width),
            y: Math.round(((1 - projection.y) / 2) * state.size.height),
          },
        }
      })
      const projectedBooks = shelfBookPairs.map(({ shelf, book }) => {
        const slot = getBookSlotTransform(shelf)
        projection.set(...slot.position).project(perspective)
        return {
          bookId: book.bookId,
          categoryId: shelf.categoryId,
          screen: {
            x: Math.round(((projection.x + 1) / 2) * state.size.width),
            y: Math.round(((1 - projection.y) / 2) * state.size.height),
          },
          world: slot.position.map((value) => Math.round(value * 1000) / 1000),
        }
      })
      debugWindow.__wonderlandDebug = {
        camera: {
          position: perspective.position.toArray().map((value) => Math.round(value * 1000) / 1000),
          target: pose.target,
          fov: Math.round(pose.fov * 10) / 10,
          transitioning: cameraNav.isTransitioning(),
        },
        books: projectedBooks,
        shelves: projectedShelves,
        focusedCategoryId,
        hoveredBookId,
        presentedBookId,
        effectiveCategoryId,
        active,
        quality,
        reducedMotion,
        contractVersion,
        bookCount: books.length,
        categoryCount: categories.length,
        perf: {
          fps: perfState.fps,
          frameMs: perfState.frameMs,
          drawCalls: perfState.drawCalls,
          triangles: perfState.triangles,
          textures: perfState.textures,
        },
      }
    })

    const focusCategory = useCallback(
      (categoryId: string) => {
        setPresentedBookId(null)
        onCategoryFocus?.({ categoryId, source: 'pointer' })
        cameraNav.transitionTo(getShelfPose(categoryId), reducedMotion ? 180 : CATEGORY_MOVE_MS, {
          easing: 'inOut',
        })
      },
      [cameraNav, onCategoryFocus, reducedMotion],
    )

    const handleBookSelect = useCallback(
      (shelf: (typeof SHELF_LAYOUTS)[number], book: BookSummary) => {
        setHoveredBookId(null)
        setPresentedBookId(book.bookId)
        onCategoryFocus?.({
          categoryId: shelf.categoryId,
          source: 'pointer',
        })
        // 相机立即向书本推进；浮起完成后再由上面的 effect 发出 onBookActivate。
        cameraNav.transitionTo(shelf.bookPose, reducedMotion ? 180 : BOOK_MOVE_MS, {
          easing: 'inOut',
        })
      },
      [cameraNav, onCategoryFocus, reducedMotion],
    )

    useImperativeHandle(
      ref,
      () => ({
        focusCategory: (categoryId, options) => {
          const duration =
            options?.animate === false
              ? 0
              : reducedMotion
                ? 180
                : options?.durationMs ?? CATEGORY_MOVE_MS
          return new Promise<void>((resolve) => {
            setPresentedBookId(null)
            cameraNav.transitionTo(getShelfPose(categoryId), duration, {
              easing: 'inOut',
              onComplete: resolve,
            })
          })
        },
        resetView: (options) =>
          new Promise<void>((resolve) => {
            setPresentedBookId(null)
            cameraNav.transitionTo(overviewPose, options?.animate === false ? 0 : reducedMotion ? 180 : CATEGORY_MOVE_MS, {
              easing: 'inOut',
              onComplete: resolve,
            })
          }),
        getBookAnchor: (bookId) => {
          const pair = shelfBookPairs.find((item) => item.book.bookId === bookId)
          return pair ? getBookSlotTransform(pair.shelf) : null
        },
        clearBookPresentation: () => setPresentedBookId(null),
        getCameraPose: () => {
          const pose = cameraNav.snapshot()
          return {
            position: [...pose.position] as [number, number, number],
            target: [...pose.target] as [number, number, number],
          }
        },
      }),
      [cameraNav, overviewPose, reducedMotion, shelfBookPairs],
    )

    useEffect(() => {
      perfState.quality = quality
    }, [quality])

    useEffect(() => {
      if (categories.length && books.length) return
      onError?.({
        code: 'INVALID_CONTENT',
        message: 'LibraryScene 需要至少一个分类与一本书',
        retryable: false,
      })
    }, [categories.length, books.length, onError])

    return (
      <>
        <fog attach="fog" args={['#070b16', 13, 38]} />
        <LibraryLighting quality={settings} />
        <PerfSampler />
        <LibraryRoom quality={settings} />
        <ShelfFurniture />
        <pointLight position={[-3.7, 3.4, -4.2]} intensity={16} distance={9} decay={2} color="#ffd9a0" />
        <pointLight position={[3.7, 3.4, -4.2]} intensity={16} distance={9} decay={2} color="#ffd9a0" />
        {shelfBookPairs.map(({ shelf, book }) => (
          <ShelfRow
            key={shelf.categoryId}
            shelf={shelf}
            book={book}
            locale={locale}
            focused={focusedCategoryId === shelf.categoryId}
            categoryHovered={hoveredCategoryId === shelf.categoryId}
            selectedBookId={presentedBookId}
            hoveredBookId={hoveredBookId}
            reducedMotion={reducedMotion}
            onCategoryFocus={focusCategory}
            onCategoryHover={setHoveredCategoryId}
            onBookHover={setHoveredBookId}
            onBookSelect={handleBookSelect}
          />
        ))}
        {effectiveShelf && presentedBookId && (
          <pointLight
            position={[effectiveShelf.position[0], 4.2, -5.6]}
            intensity={18}
            distance={8}
            decay={2}
            color={effectiveShelf.accent}
          />
        )}
        <FloatingBooks reducedMotion={reducedMotion} enabled={settings.floatingBooks} />
        <StarField reducedMotion={reducedMotion} count={settings.starCount} />
        <DustMotes reducedMotion={reducedMotion} count={settings.dustCount} />
      </>
    )
  },
)
