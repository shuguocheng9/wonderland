export interface WebGLProbeResult {
  available: boolean
  version: string
  renderer: string
  reason?: string
}

/**
 * WebGL2 探针：创建一个临时 canvas，检查上下文与 SwiftShader 渲染器名。
 * 失败时返回 available=false，由调用方渲染静态降级页，不允许白屏。
 */
export function probeWebGL2(): WebGLProbeResult {
  if (typeof document === 'undefined') {
    return { available: false, version: 'none', renderer: 'none', reason: 'no-document' }
  }
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false })
    if (!gl) {
      return { available: false, version: 'none', renderer: 'none', reason: 'no-webgl2-context' }
    }
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = debug
      ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER))
    const version = String(gl.getParameter(gl.VERSION))
    const lose = gl.getExtension('WEBGL_lose_context')
    lose?.loseContext()
    return { available: true, version, renderer }
  } catch (error) {
    return {
      available: false,
      version: 'none',
      renderer: 'none',
      reason: error instanceof Error ? error.message : 'unknown-error',
    }
  }
}
