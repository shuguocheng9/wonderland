import { create } from 'zustand'
import { SIGN_LOCALES, type LocaleCode } from './locales'

const LOCALE_KEY = 'wonderland-sign-locale'

function readLocale(): LocaleCode {
  if (typeof window === 'undefined') return 'zh-CN'
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY) as LocaleCode | null
    if (saved && SIGN_LOCALES.some((item) => item.code === saved)) return saved
  } catch {
    /* 隐私模式下 localStorage 不可用 */
  }
  return 'zh-CN'
}

interface LocaleState {
  locale: LocaleCode
  setLocale: (code: LocaleCode) => void
}

/**
 * 七语状态：招牌、书架、知识卡片共用同一份语言设置。
 * v5 的语言只存在 SceneStage 内部，卡片无法同步；这里提升为独立 store，
 * 不改动任何内容数据，只提供“当前语言”。
 */
export const useLocaleStore = create<LocaleState>((set) => ({
  locale: readLocale(),
  setLocale: (code) => {
    set({ locale: code })
    try {
      window.localStorage.setItem(LOCALE_KEY, code)
    } catch {
      /* 忽略存储不可用 */
    }
  },
}))

export function readStoredLocale(): LocaleCode {
  return readLocale()
}

export { LOCALE_KEY }
