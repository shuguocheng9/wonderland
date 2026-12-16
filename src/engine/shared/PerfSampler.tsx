import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { perfState, longFrameLog, LONG_FRAME_MS, PERF_WINDOW_MS } from './perf'
import { useFlowStore } from '../../flow/flow-store'

interface Sample {
  at: number
  ms: number
}

function percentile(sorted: number[], ratio: number) {
  if (!sorted.length) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)))
  return sorted[index]
}

/**
 * 软件渲染基线采样（P-08 统一口径）。
 * 在独立 rAF 中收集最近 PERF_WINDOW_MS 毫秒的帧间隔样本：
 * - frameMs = 窗口平均帧时间
 * - fps = 1000 / frameMs（同一批样本推导，二者必然自洽）
 * - p50/p95/max/longFrames 都来自同一窗口，便于定位长帧
 * 长帧（> LONG_FRAME_MS）额外写入 longFrameLog，附带当时的状态与渲染资源数量。
 */
export function PerfSampler() {
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastPrograms = 0
    const samples: Sample[] = []

    const tick = (now: number) => {
      const elapsed = now - last
      last = now
      if (elapsed > 0 && elapsed < 10000) {
        samples.push({ at: now, ms: elapsed })
        while (samples.length && now - samples[0].at > PERF_WINDOW_MS) samples.shift()

        const values = samples.map((sample) => sample.ms).sort((a, b) => a - b)
        const total = values.reduce((sum, value) => sum + value, 0)
        const mean = total / values.length
        perfState.frameMs = Math.round(mean * 10) / 10
        perfState.fps = mean > 0 ? Math.round((1000 / mean) * 10) / 10 : 0
        perfState.p50Ms = Math.round(percentile(values, 0.5) * 10) / 10
        perfState.p95Ms = Math.round(percentile(values, 0.95) * 10) / 10
        perfState.maxMs = Math.round(values[values.length - 1] * 10) / 10
        perfState.longFrames = values.filter((value) => value > LONG_FRAME_MS).length
        perfState.samples = values.length

        if (elapsed > 500 && longFrameLog.length < 80) {
          const phase = useFlowStore.getState().phase
          const programs = gl.info.programs?.length ?? 0
          longFrameLog.push({
            at: Math.round(now),
            ms: Math.round(elapsed),
            phase,
            programs,
            programDelta: programs - lastPrograms,
            geometries: gl.info.memory.geometries,
            textures: gl.info.memory.textures,
          })
        }
      }

      perfState.drawCalls = gl.info.render.calls
      perfState.triangles = gl.info.render.triangles
      perfState.points = gl.info.render.points
      perfState.textures = gl.info.memory.textures
      perfState.geometries = gl.info.memory.geometries
      perfState.programs = gl.info.programs?.length ?? 0
      lastPrograms = perfState.programs
      perfState.shadows = gl.shadowMap.enabled
        ? gl.shadowMap.type === THREE.PCFSoftShadowMap
          ? 'PCFSoft'
          : 'on'
        : 'off'
      ;(window as unknown as { __perfDebug?: unknown }).__perfDebug = {
        snapshot: { ...perfState },
        longFrames: [...longFrameLog],
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [gl])

  return null
}
