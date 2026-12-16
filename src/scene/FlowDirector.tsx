import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useFlowStore, type Phase } from '../flow/flow-store'

/**
 * 只负责“落桌后短暂停顿再翻开封面”这一件事。
 *
 * 翻页、收纸艺、展开新场景全部由 Book 的真实动画完成事件驱动，
 * 这里不再用固定延时猜测纸艺是否展开完。
 */
export function FlowDirector() {
  const phase = useFlowStore((state) => state.phase)
  const lastPhase = useRef<Phase>(phase)
  const phaseStartedAt = useRef<number>(performance.now())
  const opened = useRef(false)

  useFrame(() => {
    const now = performance.now()
    if (phase !== lastPhase.current) {
      lastPhase.current = phase
      phaseStartedAt.current = now
      opened.current = false
    }
    if (phase === 'BOOK_READY' && !opened.current && now - phaseStartedAt.current > 420) {
      opened.current = true
      useFlowStore.getState().requestOpenCover()
    }
  })

  return null
}
