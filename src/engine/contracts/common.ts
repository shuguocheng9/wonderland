/** 三模块共享的纯类型；此文件不得 import three / R3F。 */

export type CategoryId = string
export type BookId = string
export type PageId = string
export type Locale =
  | 'zh-CN'
  | 'en-US'
  | 'ja-JP'
  | 'ko-KR'
  | 'it-IT'
  | 'ru-RU'
  | 'es-ES'
export type QualityTier = 'low' | 'medium' | 'high'
export type Vec3 = readonly [number, number, number]

export const CONTRACT_VERSION = '1.0.0' as const
export type ContractVersion = typeof CONTRACT_VERSION

export interface LocalizedText {
  zh: string
  en: string
  ja?: string
  ko?: string
  it?: string
  ru?: string
  es?: string
  i18nKey?: string
}

export interface WorldTransform {
  position: Vec3
  rotation: Vec3
  scale: Vec3
}

export interface SceneError {
  code:
    | 'ASSET_LOAD_FAILED'
    | 'WEBGL_UNAVAILABLE'
    | 'CONTEXT_LOST'
    | 'INVALID_CONTENT'
    | 'GEOMETRY_BUILD_FAILED'
    | 'UNKNOWN'
  message: string
  retryable: boolean
  detail?: Record<string, unknown>
}
