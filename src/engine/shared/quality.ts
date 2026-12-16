import type { QualityTier } from '../contracts'

export interface QualitySettings {
  tier: QualityTier
  dpr: [number, number]
  antialias: boolean
  shadows: boolean
  shadowMapSize: number
  reflector: boolean
  reflectorResolution: number
  floatingBooks: boolean
  dustCount: number
  sparkleCount: number
  starCount: number
}

export function getQualitySettings(tier: QualityTier): QualitySettings {
  switch (tier) {
    case 'low':
      return {
        tier,
        // 软件渲染（SwiftShader）基线：降低内部像素比，明显减少逐像素光照成本。
        dpr: [0.6, 0.6],
        antialias: false,
        shadows: false,
        shadowMapSize: 512,
        reflector: false,
        reflectorResolution: 256,
        floatingBooks: true,
        dustCount: 40,
        sparkleCount: 16,
        starCount: 16,
      }
    case 'high':
      return {
        tier,
        dpr: [1, 1.6],
        antialias: true,
        shadows: true,
        shadowMapSize: 2048,
        reflector: true,
        reflectorResolution: 256,
        floatingBooks: true,
        dustCount: 120,
        sparkleCount: 60,
        starCount: 26,
      }
    case 'medium':
    default:
      return {
        tier,
        dpr: [1, 1.25],
        antialias: true,
        shadows: true,
        shadowMapSize: 1024,
        // 软件渲染下计划反射成本过高，中档改为哑光木地板 + 手工木条纹理
        reflector: false,
        reflectorResolution: 256,
        floatingBooks: true,
        dustCount: 72,
        sparkleCount: 34,
        starCount: 26,
      }
  }
}
