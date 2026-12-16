import { create } from 'zustand'
import { getSheetPopupScene, getSheetCount } from './bookData'
import { canOpenBook, getBook } from '../content/catalog'

/**
 * v7 阅读状态机（统一入口，不允许旁路直接改 bookPage）：
 *
 *   LIBRARY → CATEGORY → BOOK_SELECTED（2.5s 抽书/贴桌转场）
 *     → BOOK_READY（书本已平放桌面、封面合拢）
 *     → BOOK_OPENING（封面翻开）
 *     → READING（可读，但没有展开的纸艺）
 *     → POPUP_FOLDING（先收纸艺、停语音）
 *     → PAGE_TURNING（纸张弯曲、过脊、落下）
 *     → PAGE_SETTLING（纸张稳定）
 *     → POPUP_UNFOLDING（新场景逐层展开）
 *     → INTERACTIVE（允许射线互动）
 *     → BOOK_CLOSING（封面合拢 → 书本落回原分类书架）
 *
 * 翻页必须是“先收后翻”：POPUP_FOLDING 由纸艺的真实收回完成事件驱动，
 * 不允许和 PAGE_TURNING 同帧并行。
 */
export type Phase =
  | 'LIBRARY'
  | 'CATEGORY'
  | 'BOOK_SELECTED'
  | 'BOOK_READY'
  | 'BOOK_OPENING'
  | 'READING'
  | 'POPUP_FOLDING'
  | 'PAGE_TURNING'
  | 'PAGE_SETTLING'
  | 'POPUP_UNFOLDING'
  | 'INTERACTIVE'
  | 'BOOK_CLOSING'

export interface RejectInfo {
  action: string
  phase: Phase
  reason: string
  at: number
}

interface FlowState {
  phase: Phase
  categoryId: string | null
  bookId: string | null
  /** 翻页目标 / 当前纸叶索引，0..sheetCount；右页 = sheets[bookPage]。 */
  bookPage: number
  /** 纸张落定后才提交的页码：HUD 诗句/目录/场景标签都用它，保证“纸停稳再换字”。 */
  committedPage: number
  turnDir: 'next' | 'prev' | null
  pendingPage: number | null
  coverOpen: boolean
  closingSettled: boolean
  pulse: { objectId: string; nonce: number } | null
  toast: { id: number; text: string } | null
  lastReject: RejectInfo | null
  lastInteraction: { objectId: string; label: string; at: number } | null
  /** 选书转场的封面近景时刻切到阅读桌环境；合书/复位时切回图书馆。 */
  readingEnv: boolean
  setReadingEnv: (value: boolean) => void

  focusCategory: (categoryId: string) => boolean
  resetView: () => boolean
  selectBook: (bookId: string) => boolean
  /** 2.5s 抽书 → 贴桌转场完成，书本可打开。 */
  transitionSettled: () => void
  requestOpenCover: () => boolean
  coverSettled: (open: boolean) => void
  requestTurn: (direction: 'next' | 'prev') => boolean
  /** 纸艺完全折回（真实动画结束事件）。 */
  popupFolded: () => void
  /** 纸张落下并稳定（真实动画结束事件）。 */
  turnSettled: () => void
  /** 落定后短暂停顿结束，准备展开新场景。 */
  pageSettled: () => void
  /** 新纸艺逐层展开完成（真实动画结束事件）。 */
  popupUnfolded: () => void
  closeBook: () => boolean
  finishClose: () => void
  activateHotspot: (objectId: string, label: string) => boolean
  showToast: (text: string) => void
  clearToast: () => void
  jumpToPage: (page: number) => boolean
}

const FLIPPING: Phase[] = ['POPUP_FOLDING', 'PAGE_TURNING', 'PAGE_SETTLING', 'POPUP_UNFOLDING']

export const busy = (phase: Phase) =>
  phase === 'BOOK_SELECTED' ||
  phase === 'BOOK_OPENING' ||
  phase === 'BOOK_CLOSING' ||
  FLIPPING.includes(phase)

/** 可以发起翻页的状态。 */
export const canTurn = (phase: Phase) => phase === 'READING' || phase === 'INTERACTIVE'

export const useFlowStore = create<FlowState>((set, get) => {
  const reject = (action: string, reason: string) => {
    set({
      lastReject: { action, phase: get().phase, reason, at: performance.now() },
    })
    return false
  }

  const hasPopup = (sheetIndex: number) =>
    Boolean(getSheetPopupScene(get().bookId, sheetIndex))

  const beginTurn = (target: number, direction: 'next' | 'prev') => {
    set({ pendingPage: target, turnDir: direction, pulse: null })
    if (hasPopup(get().bookPage)) {
      // 先收纸艺；真正翻纸要等 popupFolded()
      set({ phase: 'POPUP_FOLDING' })
    } else {
      set({ bookPage: target, phase: 'PAGE_TURNING' })
    }
  }

  return {
    phase: 'LIBRARY',
    categoryId: null,
    bookId: null,
    bookPage: 0,
    committedPage: 0,
    turnDir: null,
    pendingPage: null,
    coverOpen: false,
    closingSettled: false,
    pulse: null,
    toast: null,
    lastReject: null,
    lastInteraction: null,
    readingEnv: false,
    setReadingEnv: (value) => set({ readingEnv: value }),

    focusCategory: (categoryId) => {
      const { phase } = get()
      if (phase !== 'LIBRARY' && phase !== 'CATEGORY') {
        return reject('focusCategory', '仅 LIBRARY / CATEGORY 可切换机位')
      }
      set({
        categoryId,
        phase: 'CATEGORY',
        toast: null,
        bookId: null,
        bookPage: 0,
        committedPage: 0,
        turnDir: null,
        pendingPage: null,
        coverOpen: false,
      })
      return true
    },

    resetView: () => {
      const { phase } = get()
      if (phase !== 'CATEGORY' && phase !== 'LIBRARY') {
        return reject('resetView', '阅读中禁止直接复位到全景')
      }
      set({ categoryId: null, phase: 'LIBRARY', bookId: null })
      return true
    },

    selectBook: (bookId) => {
      const { phase, categoryId } = get()
      if (phase !== 'CATEGORY') {
        return reject('selectBook', '需先进入分类书架机位')
      }
      const book = getBook(bookId)
      if (!book) return reject('selectBook', '书架上没有这本书')
      if (book.categoryId !== categoryId) {
        return reject('selectBook', '这本书不属于当前分类书架')
      }
      if (!canOpenBook(book)) {
        return reject(
          'selectBook',
          book.reviewLocked ? '安全教育绘本需人工审核通过后开放' : '这本绘本的内容还在制作中',
        )
      }
      set({
        bookId,
        bookPage: 0,
        committedPage: 0,
        turnDir: null,
        pendingPage: null,
        coverOpen: false,
        closingSettled: false,
        pulse: null,
        phase: 'BOOK_SELECTED',
      })
      return true
    },

    transitionSettled: () => {
      if (get().phase !== 'BOOK_SELECTED') return
      set({ phase: 'BOOK_READY' })
    },

    requestOpenCover: () => {
      const { phase } = get()
      if (phase !== 'BOOK_READY') {
        return reject('requestOpenCover', '书本尚未平放到阅读桌')
      }
      set({ phase: 'BOOK_OPENING', coverOpen: true })
      return true
    },

    coverSettled: (open) => {
      const { phase } = get()
      if (open && phase === 'BOOK_OPENING') {
        set({ phase: hasPopup(get().bookPage) ? 'POPUP_UNFOLDING' : 'READING' })
      } else if (!open && phase === 'BOOK_CLOSING') {
        set({ closingSettled: true })
      }
    },

    requestTurn: (direction) => {
      const { phase, bookPage } = get()
      if (!canTurn(phase)) {
        return reject(
          'requestTurn',
          FLIPPING.includes(phase) ? '上一轮翻页还没结束，拒绝重复触发' : '当前状态不可翻页',
        )
      }
      const total = getSheetCount(get().bookId)
      const target = bookPage + (direction === 'next' ? 1 : -1)
      if (target < 0 || target > total) {
        return reject('requestTurn', '已到纸张边界')
      }
      beginTurn(target, direction)
      return true
    },

    popupFolded: () => {
      const { phase, pendingPage, turnDir } = get()
      if (phase !== 'POPUP_FOLDING' || pendingPage === null) return
      if (hasPopup(pendingPage)) {
        // 目标跨页仍有纸艺：先翻纸，翻完再展开
        set({ phase: 'PAGE_TURNING', bookPage: pendingPage, turnDir })
      } else {
        set({ phase: 'PAGE_TURNING', bookPage: pendingPage, turnDir })
      }
    },

    turnSettled: () => {
      if (get().phase !== 'PAGE_TURNING') return
      set({ phase: 'PAGE_SETTLING', committedPage: get().bookPage, turnDir: null })
    },

    pageSettled: () => {
      if (get().phase !== 'PAGE_SETTLING') return
      set({
        phase: hasPopup(get().bookPage) ? 'POPUP_UNFOLDING' : 'READING',
        pendingPage: null,
      })
    },

    popupUnfolded: () => {
      if (get().phase !== 'POPUP_UNFOLDING') return
      set({ phase: 'INTERACTIVE' })
    },

    closeBook: () => {
      const { phase } = get()
      if (phase === 'BOOK_OPENING') {
        return reject('closeBook', '封面正在打开，拒绝关闭')
      }
      if (FLIPPING.includes(phase)) {
        return reject('closeBook', '翻页流程未完成，拒绝关闭')
      }
      if (phase === 'BOOK_READY') {
        // 封面还没翻开：直接让书本回到书架
        set({ phase: 'BOOK_CLOSING', coverOpen: false, closingSettled: true, pulse: null })
        return true
      }
      if (phase !== 'READING' && phase !== 'INTERACTIVE') {
        return reject('closeBook', '当前状态不可合书')
      }
      set({
        phase: 'BOOK_CLOSING',
        coverOpen: false,
        closingSettled: false,
        pulse: null,
      })
      return true
    },

    finishClose: () => {
      if (get().phase !== 'BOOK_CLOSING' || !get().closingSettled) return
      // 回到“原分类”书架，而不是固定回古诗区
      set({
        phase: 'CATEGORY',
        bookId: null,
        bookPage: 0,
        committedPage: 0,
        turnDir: null,
        pendingPage: null,
        coverOpen: false,
        closingSettled: false,
        readingEnv: false,
      })
    },

    activateHotspot: (objectId, label) => {
      const { phase } = get()
      if (phase !== 'INTERACTIVE') {
        return reject('activateHotspot', '场景尚未完全展开或正在转场')
      }
      set({
        pulse: { objectId, nonce: performance.now() },
        lastInteraction: { objectId, label, at: Math.round(performance.now()) },
      })
      return true
    },

    showToast: (text) => set({ toast: { id: performance.now(), text } }),
    clearToast: () => set({ toast: null }),

    jumpToPage: (page) => {
      const { phase, bookPage } = get()
      if (!canTurn(phase)) return reject('jumpToPage', '当前状态不可跳转')
      const total = getSheetCount(get().bookId)
      const target = Math.max(0, Math.min(total, Math.round(page)))
      if (target === bookPage) return false
      if (Math.abs(target - bookPage) !== 1) {
        // 远距离跳转：不做假动画，直接落页并保持“先收后展”的顺序
        set({ bookPage: target, committedPage: target, turnDir: null, phase: 'PAGE_SETTLING' })
        return true
      }
      beginTurn(target, target > bookPage ? 'next' : 'prev')
      return true
    },
  }
})

// 调试口：同步记录状态迁移，便于验收时证明每个状态都真实进入过。
if (typeof window !== 'undefined') {
  const target = window as unknown as {
    __phaseLog?: Array<{ phase: Phase; at: number }>
    __lastUiAction?: { action: string; at: number }
  }
  target.__phaseLog = [{ phase: useFlowStore.getState().phase, at: performance.now() }]
  useFlowStore.subscribe((state, previous) => {
    if (state.phase !== previous.phase) {
      target.__phaseLog?.push({ phase: state.phase, at: Math.round(performance.now()) })
    }
  })
  ;(target as unknown as { __wonderlandStore?: typeof useFlowStore }).__wonderlandStore =
    useFlowStore
}
