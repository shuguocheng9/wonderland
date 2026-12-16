import jingyesi from '../content/books/poetry/jingyesi.json'
import fruitNumber from '../content/books/math/fruit-number-adventure.json'
import animalFriends from '../content/books/language/animal-friends.json'
import myBodyMyChoice from '../content/books/safety/my-body-my-choice.json'
import { getBook } from '../content/catalog'
import type {
  Book3DData,
  Book3DElement,
  Book3DPageSide,
  PageScene3D,
  Scene3DObject,
} from '../book3d/types'

interface RawElement {
  elementId: string
  label: { zh: string; en: string }
  anchor: { x: number; y: number }
  hitArea: { shape: string; radius?: number; w?: number; h?: number }
}

interface RawPage {
  pageId: string
  pageNumber: number
  title: { zh: string; en: string }
  text?: { zh: string; en: string }
  explanation?: { zh: string; en: string }
  pinyin?: string
  elements: RawElement[]
  audio?: Record<string, { text: string; src: string }>
  poemExcerpt?: { lines?: Array<{ pinyin?: string; translationEn?: string }> }
  scene3d?: PageScene3D
}

const ACCENT = '#d9b45c'
const COVER_COLOR = '#123c34'

const RAW_BY_BOOK: Record<string, RawPage[]> = {
  jingyesi: (jingyesi as unknown as { pages: RawPage[] }).pages,
  'fruit-number-adventure': (fruitNumber as unknown as { pages: RawPage[] }).pages,
  'animal-friends': (animalFriends as unknown as { pages: RawPage[] }).pages,
  'my-body-my-choice': (myBodyMyChoice as unknown as { pages: RawPage[] }).pages,
}

function elementSize(element: RawElement): { w: number; h: number } {
  if (element.hitArea.shape === 'circle') {
    const radius = element.hitArea.radius ?? 0.09
    return { w: radius * 2, h: radius * 2 }
  }
  return { w: element.hitArea.w ?? 0.22, h: element.hitArea.h ?? 0.11 }
}

function toSide(page: RawPage, overrides?: Partial<Book3DPageSide>): Book3DPageSide {
  const line = page.poemExcerpt?.lines?.[0]
  const elements: Book3DElement[] = page.elements.map((element) => {
    const { w, h } = elementSize(element)
    return {
      id: element.elementId,
      label: element.label.zh,
      x: element.anchor.x,
      y: element.anchor.y,
      w,
      h,
      color: ACCENT,
    }
  })
  return {
    title: page.title.zh,
    subtitle: line?.pinyin ?? 'WONDERLAND · 立体绘本',
    pinyin: page.pinyin ?? line?.pinyin,
    translation: line?.translationEn,
    explanation: page.explanation?.zh,
    body: page.text?.zh || page.explanation?.zh || '',
    pageNumber: page.pageNumber,
    accent: ACCENT,
    elements,
    scene3d: page.scene3d,
    pageId: page.pageId,
    ...overrides,
  }
}

/* --------------------------- 《静夜思》专用结构 --------------------------- */

const jingyesiPages = RAW_BY_BOOK.jingyesi
const jingyesiById = new Map(jingyesiPages.map((page) => [page.pageId, page]))
const toc = jingyesiById.get('toc') ?? jingyesiPages[1]
const p = (id: string): RawPage => jingyesiById.get(id) ?? toc

const poemLines =
  (jingyesi as unknown as { poem?: { lines?: Array<{ pinyin?: string; translationEn?: string }> } })
    .poem?.lines ?? []
const guidePinyin = poemLines
  .map((line) => line.pinyin ?? '')
  .filter(Boolean)
  .join(' / ')
const guideTranslation = poemLines
  .map((line) => line.translationEn ?? '')
  .filter(Boolean)
  .join(' ')

const JINGYESI_DATA: Book3DData = {
  title: '静夜思',
  subtitle: '复古绿皮立体绘本',
  author: '李白 · 唐',
  coverColor: COVER_COLOR,
  accentColor: ACCENT,
  insideFrontCover: {
    title: '静夜思',
    body: '唐 · 李白',
  },
  insideBackCover: {
    title: '合上书，梦里见。',
    body: 'WONDERLAND POP-UP EDITION',
  },
  sheets: [
    {
      id: 'sheet-title',
      front: toSide(toc, { elements: [] }),
      back: {
        title: '读一读',
        subtitle: 'chuáng qián míng yuè guāng',
        pinyin: guidePinyin,
        translation: guideTranslation,
        body: '床前明月光，疑是地上霜。举头望明月，低头思故乡。',
        pageNumber: toc.pageNumber,
        pageId: 'guide',
        accent: ACCENT,
        elements: [],
      },
    },
    { id: 'sheet-01', front: toSide(p('p01')), back: toSide(p('p02')) },
    { id: 'sheet-02', front: toSide(p('p03')), back: toSide(p('p04')) },
    { id: 'sheet-03', front: toSide(p('p05')), back: toSide(p('p06')) },
    { id: 'sheet-04', front: toSide(p('p07')), back: toSide(p('p08')) },
  ],
}

/* ----------------------- 其它可读绘本：通用纸叶结构 ----------------------- */

const EMPTY_BACK: Book3DPageSide = {
  title: '',
  subtitle: '',
  body: '',
  pageNumber: 0,
  accent: ACCENT,
  elements: [],
  pageId: 'blank',
}

/**
 * 通用书：去掉封面/封底，把正文页两两装订成纸叶。
 * 这些书没有 scene3d，所以不会出现纸艺场景，也不会出现《静夜思》的内容。
 */
function buildGenericData(bookId: string): Book3DData | null {
  const raw = RAW_BY_BOOK[bookId]
  const meta = getBook(bookId)
  if (!raw || !meta) return null
  const content = raw.filter((page) => page.pageId !== 'cover' && page.pageId !== 'back-cover')
  const sheets: Book3DData['sheets'] = []
  for (let i = 0; i < content.length; i += 2) {
    sheets.push({
      id: `sheet-${i / 2 + 1}`,
      front: toSide(content[i]),
      back: content[i + 1] ? toSide(content[i + 1]) : { ...EMPTY_BACK, pageId: `${content[i].pageId}-end` },
    })
  }
  if (!sheets.length) return null
  return {
    title: meta.title.zh,
    subtitle: meta.title.en,
    author: 'WONDERLAND',
    coverColor: meta.cover.base,
    accentColor: meta.accent,
    insideFrontCover: {
      title: meta.title.zh,
      body: meta.title.en,
    },
    insideBackCover: {
      title: meta.title.zh,
      body: 'WONDERLAND PICTURE BOOK',
    },
    sheets,
  }
}

const DATA_CACHE = new Map<string, Book3DData | null>()

/** 按 bookId 取 3D 书本数据；不可读的书返回 null。 */
export function getBook3DData(bookId: string | null | undefined): Book3DData | null {
  if (!bookId) return null
  if (DATA_CACHE.has(bookId)) return DATA_CACHE.get(bookId) ?? null
  const result = bookId === 'jingyesi' ? JINGYESI_DATA : buildGenericData(bookId)
  DATA_CACHE.set(bookId, result)
  return result
}

export const BOOK3D_DATA: Book3DData = JINGYESI_DATA
export const SHEET_COUNT = JINGYESI_DATA.sheets.length

export function getSheetCount(bookId: string | null | undefined): number {
  return getBook3DData(bookId)?.sheets.length ?? 0
}

/**
 * 跨页纸艺场景：优先取右页（当前纸张正面）；末尾跨页没有右页时，
 * 退回左页背面（p08）的场景，坐标仍是同一套跨页归一化坐标。
 */
export function getSheetPopupScene(
  bookId: string | null | undefined,
  sheetIndex: number,
): PageScene3D | undefined {
  const data = getBook3DData(bookId)
  if (!data) return undefined
  const sheet = data.sheets[sheetIndex]
  const candidates: Array<PageScene3D | undefined> = [
    sheet?.front.scene3d,
    sheetIndex > 0 ? data.sheets[sheetIndex - 1]?.back.scene3d : undefined,
  ]
  for (const scene of candidates) {
    if (scene && scene.status === 'ready' && !scene.locked) return scene
  }
  return undefined
}

/** 当前跨页纸艺所属页面的 pageId（用于取文字标签）。 */
export function getPopupPageId(
  bookId: string | null | undefined,
  sheetIndex: number,
): string | undefined {
  const data = getBook3DData(bookId)
  if (!data) return undefined
  const sheet = data.sheets[sheetIndex]
  if (sheet?.front.scene3d?.status === 'ready' && !sheet.front.scene3d.locked) {
    return sheet.front.pageId
  }
  return sheetIndex > 0 ? data.sheets[sheetIndex - 1]?.back.pageId : undefined
}

export function getSheetTitle(bookId: string | null | undefined, sheetIndex: number): string {
  return getBook3DData(bookId)?.sheets[sheetIndex]?.front.title ?? ''
}

export function getSheetPageId(bookId: string | null | undefined, sheetIndex: number): string {
  return getBook3DData(bookId)?.sheets[sheetIndex]?.front.pageId ?? ''
}

export interface SpreadMeta {
  title: string
  pages: string
  spreadNo: number
  spreadTotal: number
  sheetIndex: number
  sheetTotal: number
  isEnd: boolean
}

/**
 * 跨页标注：左页 = 上一张纸的背面，右页 = 当前纸张正面。
 * 《静夜思》第 6 个跨页是 p08 + 封底，不存在 p09。
 */
export function getSpreadMeta(
  bookId: string | null | undefined,
  sheetIndex: number,
): SpreadMeta {
  const data = getBook3DData(bookId)
  const total = data?.sheets.length ?? 0
  const index = Math.max(0, Math.min(total, Math.round(sheetIndex)))
  const right = data?.sheets[index]?.front
  const left = index > 0 ? data?.sheets[index - 1]?.back : undefined
  const rightLabel = right?.pageId?.startsWith('p') ? right.pageId : null
  const leftLabel = left?.pageId?.startsWith('p') ? left.pageId : null
  const base = {
    spreadNo: index + 1,
    spreadTotal: total + 1,
    sheetIndex: index,
    sheetTotal: total,
  }
  if (index === 0) {
    return { ...base, title: right?.title || '扉页', pages: '扉页 · 内封', isEnd: false }
  }
  if (!right) {
    return {
      ...base,
      title: left?.title ? `${left.title} · 封底` : '封底',
      pages: leftLabel ? `${leftLabel} · 封底` : '封底',
      isEnd: true,
    }
  }
  return {
    ...base,
    title: right.title || '',
    pages: leftLabel ? `${leftLabel} · ${rightLabel ?? '封底'}` : (rightLabel ?? '正文'),
    isEnd: false,
  }
}

const OBJECT_LABELS: Array<[RegExp, string]> = [
  [/moon/, '月亮'],
  [/poet/, '诗人'],
  [/window/, '窗户'],
  [/lantern/, '灯笼'],
  [/star/, '星光'],
  [/tree/, '树影'],
  [/mountain/, '远山'],
  [/bed/, '床'],
  [/floor|frost|ground|rug/, '地面'],
  [/sky|backdrop/, '夜空'],
  [/roof|eave|house/, '屋檐'],
  [/hug/, '抱一抱'],
  [/up/, '抬头'],
  [/down/, '低头'],
  [/desk/, '书桌'],
]

export function getObjectLabel(objectId: string): string {
  const id = objectId.toLowerCase()
  for (const [pattern, label] of OBJECT_LABELS) {
    if (pattern.test(id)) return label
  }
  return '物件'
}

export interface HotspotChip {
  objectId: string
  label: string
  kind: 'element' | 'ambient'
}

/** 当前右页可点击的热区，转成 HUD 上的可访问按钮。 */
export function getHotspotChips(
  bookId: string | null | undefined,
  sheetIndex: number,
): HotspotChip[] {
  const scene = getSheetPopupScene(bookId, sheetIndex)
  if (!scene) return []
  const pageId = getPopupPageId(bookId, sheetIndex)
  const raw = RAW_BY_BOOK[bookId ?? 'jingyesi'] ?? []
  const page = raw.find((item) => item.pageId === pageId)
  const elementLabels = new Map(page?.elements.map((item) => [item.elementId, item.label.zh]))
  const seen = new Set<string>()
  const chips: HotspotChip[] = []
  for (const hotspot of scene.hotspots) {
    if (hotspot.enabled === false || seen.has(hotspot.objectId)) continue
    seen.add(hotspot.objectId)
    const elementLabel = hotspot.elementId ? elementLabels.get(hotspot.elementId) : undefined
    chips.push({
      objectId: hotspot.objectId,
      label: elementLabel ?? getObjectLabel(hotspot.objectId),
      kind: hotspot.kind,
    })
  }
  return chips
}

export function getSceneObjects(
  bookId: string | null | undefined,
  sheetIndex: number,
): Scene3DObject[] {
  return getSheetPopupScene(bookId, sheetIndex)?.objects ?? []
}

export interface TocEntry {
  pageId: string
  title: string
  sheetIndex: number
  side: 'front' | 'back'
}

/** 目录页真正的章节列表：按纸叶顺序生成，可点击跳转。 */
export function getTocEntries(bookId: string | null | undefined): TocEntry[] {
  const data = getBook3DData(bookId)
  if (!data) return []
  const entries: TocEntry[] = []
  data.sheets.forEach((sheet, index) => {
    for (const side of ['front', 'back'] as const) {
      const page = sheet[side]
      if (!page || page.pageId === 'guide' || !page.title) continue
      if (page.pageId === 'toc') continue
      entries.push({
        pageId: page.pageId ?? '',
        title: page.title,
        sheetIndex: index,
        side,
      })
    }
  })
  return entries
}
