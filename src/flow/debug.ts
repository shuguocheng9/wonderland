export interface DebugCamera {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
  transitioning: boolean
}

export const debugState: Record<string, unknown> & {
  camera?: DebugCamera
  phase?: string
} = {}

export function publishDebug() {
  ;(window as unknown as { __wonderlandDebug?: Record<string, unknown> }).__wonderlandDebug =
    debugState
}
