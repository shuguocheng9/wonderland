/**
 * 软件渲染基线采集：只读 renderer.info 与帧间隔，不做自动降档。
 * 该数字不代表真机性能，见 docs/ 交付说明。
 *
 * 统计口径（P-08）：FPS 与 frameMs 来自同一个滚动窗口的同一批帧间隔样本，
 * 恒有 `fps = 1000 / frameMs`，面板上的两个数字可以相互校验。
 */

export interface PerfSnapshot {
  /** 滚动窗口内 `1000 / 平均帧时间`，与 frameMs 同源。 */
  fps: number
  /** 滚动窗口内的平均帧时间（ms）。 */
  frameMs: number
  /** 窗口内帧时间中位数。 */
  p50Ms: number
  /** 窗口内帧时间 p95。 */
  p95Ms: number
  /** 窗口内最长单帧。 */
  maxMs: number
  /** 窗口内 > 100ms 的长帧数量。 */
  longFrames: number
  /** 参与统计的窗口样本数。 */
  samples: number
  drawCalls: number
  triangles: number
  points: number
  textures: number
  geometries: number
  programs: number
  shadows: string
  quality: string
}

export const perfState: PerfSnapshot = {
  fps: 0,
  frameMs: 0,
  p50Ms: 0,
  p95Ms: 0,
  maxMs: 0,
  longFrames: 0,
  samples: 0,
  drawCalls: 0,
  triangles: 0,
  points: 0,
  textures: 0,
  geometries: 0,
  programs: 0,
  shadows: 'off',
  quality: 'medium',
}

export interface LongFrameRecord {
  at: number
  ms: number
  phase: string
  programs: number
  programDelta: number
  geometries: number
  textures: number
}

/** 长帧日志：用于解释翻页/纸艺展开时的单帧尖峰（P-03）。 */
export const longFrameLog: LongFrameRecord[] = []

export const LONG_FRAME_MS = 100
export const PERF_WINDOW_MS = 4000

export function resetPerfSample() {
  perfState.fps = 0
  perfState.frameMs = 0
  perfState.p50Ms = 0
  perfState.p95Ms = 0
  perfState.maxMs = 0
  perfState.longFrames = 0
  perfState.samples = 0
  longFrameLog.length = 0
}
