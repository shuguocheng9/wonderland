import type {
  BookSummary,
  CategorySummary,
  Locale,
  LocalizedText,
} from '../engine/contracts'

/**
 * v7 目录：四个分区、共 12 本绘本。
 *
 * 状态标注（不得伪装成可读成品）：
 *   ready         已有完整内容 JSON，可以打开阅读；
 *   in-production 仅占位书目与封面，打开时明确提示“内容制作中”；
 *   locked        安全教育内容，必须通过人工审核后才允许开放（保留锁定）。
 *
 * 书籍的 categoryId 是唯一分类真相：书架展示、可点书目、封面、正文、
 * 相机落点都从这份数据读取，不再各自维护一份映射。
 */

export type BookStatus = 'ready' | 'in-production'

export interface BookCoverStyle {
  base: string
  deep: string
  ink: string
  glyph: string
}

export interface BookMeta extends BookSummary {
  slug: string
  status: BookStatus
  /** 安全教育人工审核锁：即使有内容也必须等审核通过。 */
  reviewLocked: boolean
  /** 同一分类内的展示顺序。 */
  sort: number
  accent: string
  cover: BookCoverStyle
}

const T = (
  zh: string,
  en: string,
  ja: string,
  ko: string,
  it: string,
  ru: string,
  es: string,
): LocalizedText => ({ zh, en, ja, ko, it, ru, es })

export const CATEGORIES: Array<CategorySummary & { motif: string }> = [
  {
    categoryId: 'poetry',
    order: 1,
    motif: 'moon',
    title: T('学古诗', 'Poetry', '漢詩', '시가', 'Poesia', 'Поэзия', 'Poesía'),
    theme: { accent: '#8fb8ff', glow: '#cfe0ff' },
  },
  {
    categoryId: 'math',
    order: 2,
    motif: 'fruit',
    title: T('学数学', 'Math', '数学', '수학', 'Matematica', 'Математика', 'Matemáticas'),
    theme: { accent: '#f2b866', glow: '#ffe1a8' },
  },
  {
    categoryId: 'language',
    order: 3,
    motif: 'paw',
    title: T('学语言', 'Language', 'ことば', '언어', 'Lingue', 'Языки', 'Idiomas'),
    theme: { accent: '#ef9fba', glow: '#ffd3e1' },
  },
  {
    categoryId: 'safety',
    order: 4,
    motif: 'shield',
    title: T(
      '身体与安全',
      'Body & Safety',
      'からだと安全',
      '몸과 안전',
      'Corpo e sicurezza',
      'Тело и безопасность',
      'Cuerpo y seguridad',
    ),
    theme: { accent: '#7fd6c2', glow: '#c7fff0' },
  },
]

export const BOOKS: BookMeta[] = [
  // ------------------------------- 古诗 -------------------------------
  {
    bookId: 'jingyesi',
    slug: 'jingyesi',
    categoryId: 'poetry',
    sort: 1,
    status: 'ready',
    reviewLocked: false,
    pageCount: 11,
    ageRange: '3-8',
    accent: '#d9b45c',
    cover: { base: '#123c34', deep: '#0a231e', ink: '#f1dfb6', glyph: '月' },
    title: T('静夜思', 'Quiet Night Thoughts', '静夜思', '정야사', 'Pensieri di una notte quieta', 'Думы тихой ночью', 'Pensamientos en la noche tranquila'),
  },
  {
    bookId: 'yonge',
    slug: 'yonge',
    categoryId: 'poetry',
    sort: 2,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 6,
    ageRange: '3-6',
    accent: '#8fb8ff',
    cover: { base: '#1d3b52', deep: '#0d2334', ink: '#e3f0ff', glyph: '鹅' },
    title: T('咏鹅', 'Ode to the Goose', '詠鵞', '영아', 'Ode all’oca', 'Ода гусю', 'Oda al ganso'),
  },
  {
    bookId: 'chunxiao',
    slug: 'chunxiao',
    categoryId: 'poetry',
    sort: 3,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 6,
    ageRange: '3-6',
    accent: '#ef9fba',
    cover: { base: '#4a2b3f', deep: '#2a1626', ink: '#ffe6f0', glyph: '晓' },
    title: T('春晓', 'Spring Dawn', '春暁', '춘효', 'Alba di primavera', 'Весенний рассвет', 'Amanecer de primavera'),
  },
  {
    bookId: 'minnong',
    slug: 'minnong',
    categoryId: 'poetry',
    sort: 4,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 6,
    ageRange: '3-6',
    accent: '#f2b866',
    cover: { base: '#3f4a2a', deep: '#232b16', ink: '#f3f0c8', glyph: '农' },
    title: T('悯农', 'Pity the Farmers', '憫農', '민농', 'Pietà per i contadini', 'Жалость к крестьянам', 'Compasión por el campesino'),
  },

  // ------------------------------- 数学 -------------------------------
  {
    bookId: 'fruit-number-adventure',
    slug: 'fruit-number-adventure',
    categoryId: 'math',
    sort: 1,
    status: 'ready',
    reviewLocked: false,
    pageCount: 11,
    ageRange: '3-5',
    accent: '#f2b866',
    cover: { base: '#6a4423', deep: '#2e1d0e', ink: '#ffe8bf', glyph: '3' },
    title: T(
      '水果王国的数字冒险',
      'The Fruit Kingdom Number Adventure',
      '果物王国のすうじ冒険',
      '과일 왕국 숫자 모험',
      'L’avventura dei numeri nel regno della frutta',
      'Приключение чисел в фруктовом королевстве',
      'La aventura de los números en el reino de las frutas',
    ),
  },
  {
    bookId: 'number-castle',
    slug: 'number-castle',
    categoryId: 'math',
    sort: 2,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 8,
    ageRange: '4-6',
    accent: '#ffe1a8',
    cover: { base: '#4a3a6a', deep: '#241a3a', ink: '#efe4ff', glyph: '数' },
    title: T('数字城堡', 'Number Castle', 'すうじ城', '숫자 성', 'Il castello dei numeri', 'Замок чисел', 'El castillo de los números'),
  },
  {
    bookId: 'shape-adventure',
    slug: 'shape-adventure',
    categoryId: 'math',
    sort: 3,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 8,
    ageRange: '3-5',
    accent: '#7fd6c2',
    cover: { base: '#1f4f52', deep: '#0d2b2d', ink: '#d9fff8', glyph: '形' },
    title: T('形状大冒险', 'Shape Adventure', 'かたち大冒険', '모양 대모험', 'La grande avventura delle forme', 'Большое приключение форм', 'La gran aventura de las formas'),
  },

  // ------------------------------- 语言 -------------------------------
  {
    bookId: 'animal-friends',
    slug: 'animal-friends',
    categoryId: 'language',
    sort: 1,
    status: 'ready',
    reviewLocked: false,
    pageCount: 11,
    ageRange: '3-5',
    accent: '#ef9fba',
    cover: { base: '#5b2c3f', deep: '#2a1220', ink: '#ffe1ea', glyph: '猫' },
    title: T('动物朋友', 'Animal Friends', '動物のなかまたち', '동물 친구들', 'Amici animali', 'Друзья-животные', 'Amigos animales'),
  },
  {
    bookId: 'fruit-world',
    slug: 'fruit-world',
    categoryId: 'language',
    sort: 2,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 8,
    ageRange: '3-5',
    accent: '#ffd3e1',
    cover: { base: '#7a3f2e', deep: '#3d1d14', ink: '#ffe9d9', glyph: '果' },
    title: T('水果世界', 'Fruit World', 'くだものの世界', '과일 세계', 'Il mondo della frutta', 'Мир фруктов', 'El mundo de las frutas'),
  },
  {
    bookId: 'color-adventure',
    slug: 'color-adventure',
    categoryId: 'language',
    sort: 3,
    status: 'in-production',
    reviewLocked: false,
    pageCount: 8,
    ageRange: '3-5',
    accent: '#c7fff0',
    cover: { base: '#2f4a6a', deep: '#16243a', ink: '#e6f2ff', glyph: '色' },
    title: T('颜色大冒险', 'Color Adventure', 'いろ大冒険', '색깔 대모험', 'La grande avventura dei colori', 'Большое приключение цветов', 'La gran aventura de los colores'),
  },

  // --------------------------- 身体与安全 -----------------------------
  {
    bookId: 'my-body-my-choice',
    slug: 'my-body-my-choice',
    categoryId: 'safety',
    sort: 1,
    status: 'ready',
    reviewLocked: true,
    pageCount: 11,
    ageRange: '3-5',
    accent: '#7fd6c2',
    cover: { base: '#1d4f46', deep: '#0b2925', ink: '#d6fff5', glyph: '护' },
    title: T('我的身体我做主', 'My Body, My Choice', 'わたしの体はわたしのもの', '내 몸은 내가 지켜요', 'Il mio corpo, la mia scelta', 'Моё тело — мой выбор', 'Mi cuerpo, mi elección'),
  },
  {
    bookId: 'safety-guard',
    slug: 'safety-guard',
    categoryId: 'safety',
    sort: 2,
    status: 'in-production',
    reviewLocked: true,
    pageCount: 8,
    ageRange: '4-6',
    accent: '#c7fff0',
    cover: { base: '#2b4a5e', deep: '#132733', ink: '#dcf6ff', glyph: '安' },
    title: T('安全小卫士', 'Little Safety Guardian', '小さな安全守り', '안전 지킴이', 'Piccolo guardiano della sicurezza', 'Маленький страж безопасности', 'Pequeño guardián de la seguridad'),
  },
]

export const BOOK_SUMMARIES: BookSummary[] = BOOKS

export function getCategory(categoryId: string | null | undefined) {
  return CATEGORIES.find((item) => item.categoryId === categoryId)
}

export function getBook(bookId: string | null | undefined): BookMeta | undefined {
  return BOOKS.find((book) => book.bookId === bookId)
}

export function getBookSummary(bookId: string | null | undefined): BookSummary | undefined {
  return BOOKS.find((book) => book.bookId === bookId)
}

export function getBooksByCategory(categoryId: string | null | undefined): BookMeta[] {
  return BOOKS.filter((book) => book.categoryId === categoryId).sort((a, b) => a.sort - b.sort)
}

/** 这本书当前是否允许真正打开阅读。 */
export function canOpenBook(book: BookMeta | undefined): boolean {
  return Boolean(book && book.status === 'ready' && !book.reviewLocked)
}

const LOCALE_FIELD: Record<Locale, keyof LocalizedText | undefined> = {
  'zh-CN': 'zh',
  'en-US': 'en',
  'ja-JP': 'ja',
  'ko-KR': 'ko',
  'it-IT': 'it',
  'ru-RU': 'ru',
  'es-ES': 'es',
}

export function pickLocalized(text: LocalizedText | undefined, locale: Locale): string {
  if (!text) return ''
  const field = LOCALE_FIELD[locale]
  const value = field ? (text[field] as string | undefined) : undefined
  return value || text.zh || text.en || ''
}

export const BOOK_COVER_PALETTE: Record<string, BookCoverStyle> = Object.fromEntries(
  BOOKS.map((book) => [book.bookId, book.cover]),
)
