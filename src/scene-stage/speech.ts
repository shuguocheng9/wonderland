import type { LocaleCode } from './locales'

/**
 * 朗读：v7 没有音频文件（114 条缺失路径已单独审计），全部走浏览器 SpeechSynthesis。
 *
 * 与 v6 的差别：不再“没有该语言音色就拿默认音色硬读”。
 * 真实检测设备音色列表，找不到对应语言就明确回报不可用（no-voice），
 * 界面必须显示“本机没有该语言的音色”，不允许只有开关没有声音。
 */
export interface SpeechResult {
  ok: boolean
  status: 'speaking' | 'unsupported' | 'no-voice'
  detail: string
  voice?: string
  lang: string
}

const LANG_NAME: Record<LocaleCode, string> = {
  'zh-CN': '中文',
  'en-US': 'English',
  'ja-JP': '日本語',
  'ko-KR': '한국어',
  'it-IT': 'Italiano',
  'ru-RU': 'Русский',
  'es-ES': 'Español',
}

export function speechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** 设备上是否有对应语言的音色（真的读 getVoices，不用开关冒充）。 */
export function hasVoiceFor(locale: LocaleCode): boolean {
  if (!speechAvailable()) return false
  const prefix = locale.slice(0, 2).toLowerCase()
  return window.speechSynthesis
    .getVoices()
    .some((voice) => voice.lang.toLowerCase().startsWith(prefix))
}

export function speakText(text: string, locale: LocaleCode): SpeechResult {
  if (!speechAvailable()) {
    return {
      ok: false,
      status: 'unsupported',
      detail: '当前浏览器不支持语音合成，朗读不可用',
      lang: locale,
    }
  }
  const synth = window.speechSynthesis
  synth.cancel()
  const voices = synth.getVoices()
  const prefix = locale.slice(0, 2).toLowerCase()
  const match = voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix))
  if (!match) {
    return {
      ok: false,
      status: 'no-voice',
      detail: `本机没有${LANG_NAME[locale]}音色，朗读不可用`,
      lang: locale,
    }
  }
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = match.lang
  utterance.voice = match
  utterance.rate = 0.84
  utterance.pitch = 1.05
  synth.speak(utterance)
  return {
    ok: true,
    status: 'speaking',
    detail: `浏览器 TTS · ${LANG_NAME[locale]} · ${match.name}`,
    voice: match.name,
    lang: match.lang,
  }
}

export function stopSpeech() {
  if (speechAvailable()) window.speechSynthesis.cancel()
}
