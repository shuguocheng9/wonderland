import type { CameraPose } from '../data/library-layout'

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3)
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

/**
 * 可中断的相机轨迹状态机。
 * 每次 transitionTo 都从“当前帧的实际位姿”重新出发，因此切换目标不跳帧。
 */
export class CameraNavigator {
  private current: CameraPose
  private from: CameraPose
  private to: CameraPose
  private startedAt = 0
  private duration = 0
  private easing: (t: number) => number = easeInOutCubic
  private transitioning = false
  private version = 0

  constructor(initial: CameraPose) {
    this.current = clonePose(initial)
    this.from = clonePose(initial)
    this.to = clonePose(initial)
  }

  setImmediate(pose: CameraPose, onComplete?: () => void) {
    this.current = clonePose(pose)
    this.from = clonePose(pose)
    this.to = clonePose(pose)
    this.startedAt = 0
    this.duration = 0
    this.transitioning = false
    this.version += 1
    onComplete?.()
  }

  transitionTo(
    pose: CameraPose,
    durationMs: number,
    options?: { easing?: 'inOut' | 'out'; onComplete?: () => void },
  ) {
    this.from = clonePose(this.current)
    this.to = clonePose(pose)
    this.startedAt = performance.now()
    this.duration = Math.max(0, durationMs)
    this.easing = options?.easing === 'out' ? easeOutCubic : easeInOutCubic
    this.transitioning = this.duration > 0
    this.version += 1
    if (!this.transitioning) {
      this.current = clonePose(pose)
      options?.onComplete?.()
    }
  }

  /** 使用墙钟时间推进，避免软件渲染掉帧时动画变成慢动作。 */
  update(): CameraPose {
    if (!this.transitioning) return this.current
    const elapsed = Math.min(this.duration, performance.now() - this.startedAt)
    const t = this.duration === 0 ? 1 : elapsed / this.duration
    const k = this.easing(Math.min(1, Math.max(0, t)))
    this.current = {
      position: [
        lerp(this.from.position[0], this.to.position[0], k),
        lerp(this.from.position[1], this.to.position[1], k),
        lerp(this.from.position[2], this.to.position[2], k),
      ],
      target: [
        lerp(this.from.target[0], this.to.target[0], k),
        lerp(this.from.target[1], this.to.target[1], k),
        lerp(this.from.target[2], this.to.target[2], k),
      ],
      fov: lerp(this.from.fov, this.to.fov, k),
    }
    if (t >= 1) {
      this.transitioning = false
      this.current = clonePose(this.to)
    }
    return this.current
  }

  snapshot(): CameraPose {
    return clonePose(this.current)
  }

  isTransitioning() {
    return this.transitioning
  }

  getVersion() {
    return this.version
  }
}

function clonePose(pose: CameraPose): CameraPose {
  return {
    position: [pose.position[0], pose.position[1], pose.position[2]],
    target: [pose.target[0], pose.target[1], pose.target[2]],
    fov: pose.fov,
  }
}
