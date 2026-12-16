import type { LocaleCode } from './locales'

/**
 * 知识卡片的七语文案（v7：zh / en / ja / ko / it / ru / es）。
 *
 * 只服务“点物件 → 卡片 + 朗读”这一层，不修改绘本内容 JSON：
 * 诗句本身取自《静夜思》，译文与解释按 7 种界面语言各写一份；
 * 中文原文永远保留，切换语言不改变原诗。
 */

export interface PoemLine {
  zh: string
  pinyin: string
  translations: Record<LocaleCode, string>
}

const T = (
  zh: string,
  en: string,
  ja: string,
  ko: string,
  it: string,
  ru: string,
  es: string,
) => ({
  'zh-CN': zh,
  'en-US': en,
  'ja-JP': ja,
  'ko-KR': ko,
  'it-IT': it,
  'ru-RU': ru,
  'es-ES': es,
})

export const POEM_TITLE = T(
  '静夜思',
  'Quiet Night Thoughts',
  '静夜思',
  '정야사',
  'Pensieri di una notte quieta',
  'Думы тихой ночью',
  'Pensamientos en la noche tranquila',
)

export const POEM_LINES: PoemLine[] = [
  {
    zh: '床前明月光',
    pinyin: 'chuáng qián míng yuè guāng',
    translations: T(
      '床前明月光',
      'Moonlight before my bed',
      '牀前 明月の光',
      '침상 앞 밝은 달빛',
      'Luce di luna davanti al mio letto',
      'Лунный свет перед моей постелью',
      'Luz de luna ante mi lecho',
    ),
  },
  {
    zh: '疑是地上霜',
    pinyin: 'yí shì dì shàng shuāng',
    translations: T(
      '疑是地上霜',
      'I wonder if it is frost on the ground',
      '疑うらくは是れ地上の霜かと',
      '땅 위의 서리인가 의심하네',
      'Sembra brina sul terreno',
      'Кажется, это иней на земле',
      '¿Será escarcha en el suelo?',
    ),
  },
  {
    zh: '举头望明月',
    pinyin: 'jǔ tóu wàng míng yuè',
    translations: T(
      '举头望明月',
      'I raise my head to the bright moon',
      '頭を挙げて明月を望み',
      '머리 들어 밝은 달 바라보고',
      'Alzo la testa verso la luna',
      'Поднимаю голову к светлой луне',
      'Alzo la cabeza hacia la luna',
    ),
  },
  {
    zh: '低头思故乡',
    pinyin: 'dī tóu sī gù xiāng',
    translations: T(
      '低头思故乡',
      'I lower my head and think of home',
      '頭を低れて故郷を思う',
      '머리 숙여 고향을 생각하네',
      'Chino il capo e penso a casa',
      'Опускаю голову и думаю о доме',
      'Bajo la cabeza y pienso en mi hogar',
    ),
  },
]

export type ObjectKind = 'moon' | 'poet' | 'window' | 'other'

export function objectKind(objectId: string): ObjectKind {
  const id = objectId.toLowerCase()
  if (id.includes('moon')) return 'moon'
  if (id.includes('poet')) return 'poet'
  if (id.includes('window')) return 'window'
  return 'other'
}

const OBJECT_LABELS: Array<[RegExp, Record<LocaleCode, string>]> = [
  [/moon/, T('月亮', 'Moon', '月', '달', 'Luna', 'Луна', 'Luna')],
  [/poet/, T('诗人', 'Poet', '詩人', '시인', 'Poeta', 'Поэт', 'Poeta')],
  [/window/, T('木窗', 'Wooden window', '木の窓', '나무 창', 'Finestra', 'Окно', 'Ventana')],
  [/lantern/, T('灯笼', 'Lantern', '灯籠', '등롱', 'Lanterna', 'Фонарь', 'Farolillo')],
  [/frost/, T('霜地', 'Frost', '霜', '서리', 'Brina', 'Иней', 'Escarcha')],
  [/tree|pine/, T('松树', 'Pine tree', '松', '소나무', 'Pino', 'Сосна', 'Pino')],
  [/mountain/, T('远山', 'Far mountains', '遠い山', '먼 산', 'Montagne', 'Горы', 'Montañas')],
  [/star/, T('星光', 'Starlight', '星光', '별빛', 'Stelle', 'Звёзды', 'Estrellas')],
  [/bed|couch/, T('床榻', 'Bed', '寝台', '침상', 'Letto', 'Ложе', 'Lecho')],
  [/pavilion|tower/, T('亭台', 'Pavilion', 'あずまや', '정자', 'Padiglione', 'Беседка', 'Pabellón')],
  [/roof|eave/, T('屋檐', 'Rooftop', '軒', '지붕', 'Tetto', 'Крыша', 'Tejado')],
  [/hug/, T('抱一抱', 'A warm hug', 'だきしめる', '안아 주기', 'Un abbraccio', 'Обнимашки', 'Un abrazo')],
  [/scroll/, T('挂轴', 'Hanging scroll', '掛け軸', '족자', 'Pergamena', 'Свиток', 'Pergamino')],
  [/sky|backdrop/, T('夜空', 'Night sky', '夜空', '밤하늘', 'Cielo notturno', 'Ночное небо', 'Cielo nocturno')],
  [
    /rug|floor|ground|step|stair|railing|plant|cloud/,
    T('纸艺小景', 'Paper scenery', '紙の小物', '종이 소품', 'Scenario di carta', 'Бумажный декор', 'Papel decorativo'),
  ],
]

export function objectLabel(objectId: string, locale: LocaleCode): string {
  const id = objectId.toLowerCase()
  for (const [pattern, labels] of OBJECT_LABELS) {
    if (pattern.test(id)) return labels[locale] ?? labels['zh-CN']
  }
  return locale === 'zh-CN' ? '物件' : 'Object'
}

const OBJECT_NOTES: Record<ObjectKind, Record<LocaleCode, string>> = {
  moon: T(
    '月亮是一张有厚度的纸圆盘，边缘有一圈纸环光晕。点它，月光会亮起来。',
    'The moon is a thick paper disc with a paper halo. Tap it and the moonlight glows.',
    '月は厚みのある紙の円盤で、まわりに紙の光の輪があります。押すと月明かりが明るくなります。',
    '달은 두께가 있는 종이 원판이고 둘레에 종이 빛무리가 있어요. 누르면 달빛이 밝아져요.',
    'La luna è un disco di carta con un alone di carta. Toccala e la luce si accende.',
    'Луна — толстый бумажный диск с бумажным ореолом. Нажмите — и свет загорится.',
    'La luna es un disco de papel con un halo de papel. Tócala y la luz de la luna brilla.',
  ),
  poet: T(
    '诗人是分层纸板剪影：两层袍身、宽袖、纸板脸与幞头。点他会抬头看月亮。',
    'The poet is a layered paper cut-out: two robe layers, wide sleeves, a paper face and cap. Tap him and he looks up.',
    '詩人は重ねた紙の切り絵です。袍は二層、袖は広く、顔と頭巾も紙です。押すと月を見上げます。',
    '시인은 겹친 종이 인형이에요. 옷은 두 겹, 소매는 넓고, 얼굴과 관도 종이예요. 누르면 달을 올려다봐요.',
    'Il poeta è un ritaglio di carta a strati: due vesti, maniche larghe, viso e copricapo di carta. Toccalo e alza lo sguardo.',
    'Поэт — многослойная бумажная фигурка: два халата, широкие рукава, бумажное лицо и шапка. Нажмите — он поднимет голову.',
    'El poeta es un recorte de papel por capas: dos túnicas, mangas anchas, rostro y gorro de papel. Tócalo y levanta la cabeza.',
  ),
  window: T(
    '木窗有窗棂和两扇窗扇，铰链在两侧立梃上。点一下，窗扇会向外打开。',
    'The wooden window has a lattice and two shutters hinged on the side posts. Tap it and the shutters swing open.',
    '木の窓には格子と二枚の窓戸があり、蝶番は左右の柱にあります。押すと窓戸が開きます。',
    '나무 창에는 격자와 두 짝의 창문이 있고 경첩은 양쪽 기둥에 있어요. 누르면 창문이 열려요.',
    'La finestra ha un reticolo e due ante incernierate sui montanti. Toccala e le ante si aprono.',
    'У окна есть решётка и две створки на петлях. Нажмите — створки распахнутся.',
    'La ventana tiene una celosía y dos hojas con bisagras en los montantes. Tócala y las hojas se abren.',
  ),
  other: T(
    '这是可以点的小纸艺：纸板剪影、折页与底座折片都是独立几何。',
    'This is a tappable paper prop: cut-out, fold and base tab are separate geometry.',
    '押せる紙の小道具です。切り絵・折り目・台座はそれぞれ別の形です。',
    '누를 수 있는 종이 소품이에요. 종이 인형, 접힌 선, 받침은 모두 따로 된 입체예요.',
    'Un décor di carta cliccabile: ritaglio, piega e base sono geometrie separate.',
    'Это бумажный предмет: вырезка, сгиб и основание — отдельные детали.',
    'Un adorno de papel que se puede tocar: recorte, pliegue y base son geometrías separadas.',
  ),
}

/** 当前跨页对应的诗句行（0..3）。跨页 1..4 依次对应四句，末跨页回到最后一句。 */
export function lineIndexForSpread(bookPage: number): number {
  if (bookPage <= 1) return 0
  if (bookPage >= 5) return 3
  return Math.min(3, bookPage - 1)
}

export interface KnowledgeCard {
  objectId: string
  title: string
  line: string
  zh: string
  pinyin: string
  note: string
  speakText: string
  locale: LocaleCode
}

export function buildKnowledge(
  objectId: string,
  bookPage: number,
  locale: LocaleCode,
): KnowledgeCard {
  const kind = objectKind(objectId)
  const line = POEM_LINES[lineIndexForSpread(bookPage)]
  const title = objectLabel(objectId, locale)
  const lineText = line.translations[locale] ?? line.zh
  return {
    objectId,
    title,
    line: lineText,
    zh: line.zh,
    pinyin: line.pinyin,
    note: OBJECT_NOTES[kind][locale] ?? OBJECT_NOTES.other[locale],
    speakText: `${POEM_TITLE[locale] ?? POEM_TITLE['zh-CN']}。${lineText}`,
    locale,
  }
}
