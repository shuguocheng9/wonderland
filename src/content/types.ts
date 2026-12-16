export type Lang = 'zh' | 'en'

export interface LocalizedText {
  zh: string
  en: string
  i18nKey?: string
  enReview?: string
  note?: string
  [key: string]: unknown
}

export interface Anchor {
  x: number
  y: number
  z?: number
}

export interface HitArea {
  shape: 'circle' | 'rect'
  radius?: number
  w?: number
  h?: number
}

export interface ElementBehavior {
  onTrigger: string
  animation?: string
  sfx?: string
  playsLocale?: string
  stateChange?: string
  revealsText?: boolean
}

export interface PageElement {
  elementId: string
  type: string
  label: LocalizedText
  anchor: Anchor
  hitArea: HitArea
  behavior: ElementBehavior
  bindKnowledgePoint?: string | null
  stage?: string | null
  task?: Record<string, unknown> | null
}

export interface AudioClip {
  text: string
  src: string
  review?: string
}

export interface LocalizedAudio {
  'zh-CN': AudioClip
  'en-US': AudioClip
  [key: string]: AudioClip
}

export interface AudioTrack extends AudioClip {
  key: string
  pageId: string
  locale: string
}

export interface AudioManifest {
  defaultLocale: string
  locales: string[]
  voiceStatus: string
  baseDir: string
  tracks: AudioTrack[]
}

export interface KnowledgePoint {
  id: string
  level: string
  name: LocalizedText
}

export interface QuizOption {
  optionId: string
  label: LocalizedText
  correct?: boolean
}

export interface QuizItem {
  itemId: string
  type: string
  question: LocalizedText
  feedback: {
    correct: LocalizedText
    retry?: LocalizedText
  }
  scoring?: string
  options?: QuizOption[]
}

export interface Quiz {
  quizId: string
  title: LocalizedText
  scope: 'book' | 'page'
  scoring: string
  allowRetry: boolean
  items: QuizItem[]
}

export interface InteractionTask {
  description?: LocalizedText
  mode?: string
  target?: number
  acceptAnyOrder?: boolean
  displayMode?: string
  numeral?: unknown
}

export interface PageInteraction {
  interactionId: string
  type: string
  stage: string
  autoPlay: boolean
  prompt: LocalizedText
  task: InteractionTask | null
  success: LocalizedText
  retry: LocalizedText | null
  records: string[]
}

export interface PageFeedback {
  type: string
  sticker: LocalizedText
}

export interface PoemLine {
  lineId: string
  text: string
  pinyin: string
  narrationZh: string
  explanationZh: string
  translationEn: string
  translationReview?: string
  sceneHint: string
}

export interface PoemExcerpt {
  focusLineIds: string[]
  lines: PoemLine[]
  note?: string
}

export interface TocEntry {
  targetPageId: string
  label: LocalizedText
}

export interface AuditInfo {
  status: string
  flags?: string[]
  items?: string[]
  note?: string
}

export interface Page {
  pageId: string
  pageNumber: number
  pageType: 'cover' | 'toc' | 'content' | 'back-cover'
  title: LocalizedText
  knowledgePoint: KnowledgePoint | null
  pageImage?: {
    src: string
    alt: LocalizedText
  }
  elements: PageElement[]
  audio: LocalizedAudio
  interaction: PageInteraction
  quiz: Quiz | null
  feedback: PageFeedback
  text?: LocalizedText
  pinyin?: string
  poemExcerpt?: PoemExcerpt
  explanation?: LocalizedText
  numerals?: Array<{ value: number; enabled: boolean; audit?: string }>
  toc?: { entries: TocEntry[] }
  audit?: AuditInfo
  notes?: string[]
}

export interface CategoryInfo {
  id: string
  slug: string
  order: number
  title: LocalizedText
  description?: LocalizedText
}

export interface Poem {
  poemId: string
  title: LocalizedText
  lines: PoemLine[]
  versionNote?: string
  narrations: LocalizedAudio
}

export interface Author {
  name: LocalizedText
  namePinyin?: string
  dynasty: LocalizedText
  identity: LocalizedText
  intro: LocalizedText
  coverDisplay?: boolean
}

export interface LexiconAnimal {
  id: string
  zh: string
  en: string
  ipa: string
  pronunciationAudio: string
  sound: string
  soundReview?: string
}

export interface LexiconColor {
  id: string
  zh: string
  en: string
  hex: string
}

export interface Lexicon {
  animals: LexiconAnimal[]
  colors: LexiconColor[]
  note?: string
}

export interface ReviewGate {
  requiredApprovals: string[]
  status: string
  productionDisplay: string
  placeholderText: LocalizedText
}

export interface Book {
  schemaVersion: string
  bookId: string
  title: LocalizedText
  category: CategoryInfo
  ageRange: {
    primary: string
    variants: string[]
    note?: string
  }
  cover: {
    image: string
    titleText: LocalizedText
    authorLine?: LocalizedText
    audio: LocalizedAudio
    elements: PageElement[]
    interaction: PageInteraction
  }
  pageImage: Record<string, unknown>
  elements: Array<Record<string, unknown>>
  audio: AudioManifest
  interaction: Record<string, unknown>
  quiz: Quiz
  translations: Record<string, unknown>
  pages: Page[]
  author?: Author
  poem?: Poem
  numberScope?: Record<string, unknown>
  lexicon?: Lexicon
  reviewGate?: ReviewGate
  extensions?: {
    languageSwitch?: Record<string, unknown>
    lexiconAudio?: {
      mechanism?: string
      clips: Record<string, Record<string, string>>
    }
    arithmeticPreview?: unknown
  }
  audit?: AuditInfo
  sources?: string[]
  notes?: string[]
}
