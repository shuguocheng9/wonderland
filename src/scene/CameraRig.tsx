import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { CameraNavigator } from '../engine/library/camera/LibraryCamera'
import type { CameraPose } from '../engine/library/data/library-layout'
import {
  INTRO_POSE,
  OVERVIEW_POSE,
  PORTRAIT_BOOK_SCALE,
  READING_POSES,
  getReadingPose,
} from '../flow/config'
import type { Phase } from '../flow/flow-store'
import { debugState } from '../flow/debug'

const DURATIONS: Record<Phase, number> = {
  LIBRARY: 1500,
  CATEGORY: 1100,
  BOOK_SELECTED: 2500,
  BOOK_READY: 900,
  BOOK_OPENING: 900,
  READING: 700,
  POPUP_FOLDING: 560,
  PAGE_TURNING: 720,
  PAGE_SETTLING: 480,
  POPUP_UNFOLDING: 900,
  INTERACTIVE: 800,
  BOOK_CLOSING: 1200,
}

function poseFor(
  phase: Phase,
  overview: CameraPose,
  reading: Record<'open' | 'pageTurning' | 'panorama' | 'interactive', CameraPose>,
): CameraPose {
  switch (phase) {
    case 'CATEGORY':
    case 'BOOK_SELECTED':
      return READING_POSES.category
    case 'BOOK_READY':
    case 'BOOK_OPENING':
    case 'READING':
    case 'POPUP_FOLDING':
    case 'BOOK_CLOSING':
      return reading.open
    case 'PAGE_TURNING':
    case 'PAGE_SETTLING':
      return reading.pageTurning
    case 'POPUP_UNFOLDING':
      return reading.panorama
    case 'INTERACTIVE':
      return reading.interactive
    case 'LIBRARY':
    default:
      return overview
  }
}

/**
 * 全流程唯一的相机控制器：所有状态只做位姿插值，
 * 不从页面或场景层直接 setPosition，避免硬切与抖动。
 *
 * v6：阅读四态（BOOK_OPEN / PAGE_TURNING / POPUP_EXPANDING / INTERACTIVE）
 * 的机位由 solveReadingFraming 按当前视口纵横比反解，保证书本占宽 80%–88%、
 * 机位在书脊正前方俯视 45°、纸艺与纸张厚度完整入画。
 */
export function CameraRig({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const size = useThree((state) => state.size)
  const navigator = useMemo(() => new CameraNavigator(INTRO_POSE), [])
  const introStarted = useRef(false)
  const introFrames = useRef(0)

  const portrait = size.width < size.height
  const stageScale = portrait ? PORTRAIT_BOOK_SCALE : 1
  const aspect = size.width / Math.max(1, size.height)
  const reading = useMemo(
    () => ({
      open: getReadingPose('open', aspect, stageScale),
      pageTurning: getReadingPose('pageTurning', aspect, stageScale),
      panorama: getReadingPose('panorama', aspect, stageScale),
      interactive: getReadingPose('interactive', aspect, stageScale),
    }),
    [aspect, stageScale],
  )
  // 竖屏只改全景机位，其余仍旧由同一套位姿表插值。
  const overview = useMemo<CameraPose>(
    () =>
      portrait
        ? { position: [0, 3.6, 10.8], target: [0, 3.0, -6.7], fov: 56 }
        : OVERVIEW_POSE,
    [portrait],
  )

  useEffect(() => {
    if (!introStarted.current) return
    const base = poseFor(phase, overview, reading)
    navigator.transitionTo(base, DURATIONS[phase], { easing: 'inOut' })
  }, [phase, navigator, overview, reading])

  useFrame(() => {
    if (!introStarted.current) {
      introFrames.current += 1
      if (introFrames.current >= 2) {
        introStarted.current = true
        navigator.transitionTo(overview, 2600, { easing: 'inOut' })
      }
    }
    const pose = navigator.update()
    // QA 机位探针：只读覆盖相机，用于同机位/侧视截图；正常流程下永远为空
    const override = (window as unknown as { __cameraOverride?: CameraPose }).__cameraOverride
    if (override) {
      camera.position.set(...override.position)
      camera.lookAt(override.target[0], override.target[1], override.target[2])
      if (Math.abs(camera.fov - override.fov) > 0.001) {
        camera.fov = override.fov
        camera.updateProjectionMatrix()
      }
      return
    }
    camera.position.set(...pose.position)
    camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
    if (Math.abs(camera.fov - pose.fov) > 0.001) {
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
    }
    debugState.camera = {
      position: pose.position.map((value) => Math.round(value * 1000) / 1000) as [
        number,
        number,
        number,
      ],
      target: [...pose.target] as [number, number, number],
      fov: Math.round(pose.fov * 10) / 10,
      transitioning: navigator.isTransitioning(),
    }
  })

  return null
}
