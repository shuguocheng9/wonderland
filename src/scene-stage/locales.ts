export type LocaleCode =
  | 'zh-CN'
  | 'en-US'
  | 'ja-JP'
  | 'ko-KR'
  | 'it-IT'
  | 'ru-RU'
  | 'es-ES'

export interface LocaleMeta {
  code: LocaleCode
  short: string
  native: string
}

/** v7 七语：zh-CN / en-US / ja-JP / ko-KR / it-IT / ru-RU / es-ES */
export const SIGN_LOCALES: LocaleMeta[] = [
  { code: 'zh-CN', short: '中', native: '中文' },
  { code: 'en-US', short: 'EN', native: 'English' },
  { code: 'ja-JP', short: '日', native: '日本語' },
  { code: 'ko-KR', short: '한', native: '한국어' },
  { code: 'it-IT', short: 'IT', native: 'Italiano' },
  { code: 'ru-RU', short: 'RU', native: 'Русский' },
  { code: 'es-ES', short: 'ES', native: 'Español' },
]

export type ZoneId = 'poetry' | 'math' | 'language' | 'safety'

type LabelMap = Record<ZoneId, Record<LocaleCode, string>>

/**
 * 实体招牌上的七语文字。只负责室内四块招牌，不触碰绘本内容与现有目录语言字段。
 */
const LABELS: LabelMap = {
  poetry: {
    'zh-CN': '古诗区',
    'en-US': 'Poetry',
    'ja-JP': '漢詩',
    'ko-KR': '시가',
    'it-IT': 'Poesia',
    'ru-RU': 'Поэзия',
    'es-ES': 'Poesía',
  },
  math: {
    'zh-CN': '数学区',
    'en-US': 'Math',
    'ja-JP': '数学',
    'ko-KR': '수학',
    'it-IT': 'Matematica',
    'ru-RU': 'Математика',
    'es-ES': 'Matemáticas',
  },
  language: {
    'zh-CN': '语言区',
    'en-US': 'Language',
    'ja-JP': 'ことば',
    'ko-KR': '언어',
    'it-IT': 'Lingue',
    'ru-RU': 'Языки',
    'es-ES': 'Idiomas',
  },
  safety: {
    'zh-CN': '身体与安全教育区',
    'en-US': 'Body & Safety',
    'ja-JP': 'からだと安全',
    'ko-KR': '몸과 안전',
    'it-IT': 'Corpo e sicurezza',
    'ru-RU': 'Тело и безопасность',
    'es-ES': 'Cuerpo y seguridad',
  },
}

export function zoneLabel(zone: ZoneId, locale: LocaleCode): string {
  return LABELS[zone][locale] ?? LABELS[zone]['zh-CN']
}

export interface ZoneSignGeometry {
  /** 招牌文字层（相对 16:9 画面的百分比）。 */
  sign: { left: number; top: number; width: number; height: number; rotate: number }
  /** 点击热区：招牌 + 其下方书架。 */
  hotspot: { left: number; top: number; width: number; height: number }
  /** 镜头推进时的落点（招牌中心）。 */
  focus: { x: number; y: number }
  accent: string
}

export const ZONES: Record<ZoneId, ZoneSignGeometry> = {
  poetry: {
    sign: { left: 20.47, top: 42.88, width: 8.85, height: 3.45, rotate: 0.4 },
    hotspot: { left: 12.5, top: 35.5, width: 19, height: 33 },
    focus: { x: 20.2, y: 43.1 },
    accent: '#e8d4a6',
  },
  math: {
    sign: { left: 40.1, top: 49.98, width: 5.0, height: 2.85, rotate: -1.4 },
    hotspot: { left: 31.5, top: 44.5, width: 17, height: 28 },
    focus: { x: 39.8, y: 50.0 },
    accent: '#f0d9a6',
  },
  language: {
    sign: { left: 58.05, top: 48.05, width: 6.2, height: 3.05, rotate: 1.0 },
    hotspot: { left: 49, top: 43, width: 17, height: 28 },
    focus: { x: 58.1, y: 48.1 },
    accent: '#efd7a2',
  },
  safety: {
    sign: { left: 85.15, top: 34.4, width: 18.3, height: 6.8, rotate: -9.1 },
    hotspot: { left: 69.5, top: 26, width: 29, height: 38 },
    focus: { x: 85.1, y: 34.5 },
    accent: '#f2dba8',
  },
}
