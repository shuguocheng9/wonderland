import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { QualityTier } from './engine/contracts'
import {
  getCategory,
  getBook,
  getBooksByCategory,
  pickLocalized,
  type BookMeta,
} from './content/catalog'
import { SceneCanvas } from './engine/shared/SceneCanvas'
import { SceneErrorBoundary } from './engine/shared/SceneErrorBoundary'
import { probeWebGL2 } from './engine/shared/webgl'
import { getQualitySettings } from './engine/shared/quality'
import { INTRO_POSE } from './flow/config'
import { UnifiedScene } from './scene/UnifiedScene'
import { ArtBackdrop } from './scene/ArtBackdrop'
import { SceneStage } from './scene-stage/SceneStage'
import { isMuted, playPageTurn, setMuted, startAmbience, subscribeMuted } from './scene-stage/ambience'
import { canTurn, useFlowStore } from './flow/flow-store'
import {
  getHotspotChips,
  getSpreadMeta,
  getSheetCount,
  getTocEntries,
} from './flow/bookData'
import { buildKnowledge, objectLabel, POEM_LINES, lineIndexForSpread } from './scene-stage/knowledge'
import { speakText, speechAvailable, stopSpeech, type SpeechResult } from './scene-stage/speech'
import { useLocaleStore } from './scene-stage/locale-store'
import { SIGN_LOCALES, type LocaleCode } from './scene-stage/locales'
import { t } from './scene-stage/ui-strings'

const QUALITY_TIERS: QualityTier[] = ['low', 'medium', 'high']

function readInitialQuality(): QualityTier {
  if (typeof window === 'undefined') return 'medium'
  const requested = new URLSearchParams(window.location.search).get('quality')
  return QUALITY_TIERS.includes(requested as QualityTier) ? (requested as QualityTier) : 'medium'
}

function Fallback({ reason }: { reason: string }) {
  return (
    <div className="fallback-shell">
      <div className="fallback-content">
        <span className="brand-mark">W</span>
        <h1>森林的灯还没有亮起</h1>
        <p>{reason}</p>
        <p className="engine-hint">
          当前浏览器无法创建 WebGL 2.0 上下文，暂时看不到立体书架与绘本。请更换支持
          WebGL2 的浏览器，或开启硬件加速后再回来。
        </p>
      </div>
    </div>
  )
}

export default function App() {
  const [probe] = useState(() => probeWebGL2())
  const [contextLost, setContextLost] = useState(false)
  const [sceneReady, setSceneReady] = useState(false)
  const [qualityTier] = useState<QualityTier>(readInitialQuality)
  const quality = getQualitySettings(qualityTier)
  const [muted, setMutedState] = useState(isMuted)
  const [langOpen, setLangOpen] = useState(false)

  const phase = useFlowStore((state) => state.phase)
  const categoryId = useFlowStore((state) => state.categoryId)
  const bookId = useFlowStore((state) => state.bookId)
  const bookPage = useFlowStore((state) => state.bookPage)
  const committedPage = useFlowStore((state) => state.committedPage)
  const readingEnv = useFlowStore((state) => state.readingEnv)
  const toast = useFlowStore((state) => state.toast)
  const lastInteraction = useFlowStore((state) => state.lastInteraction)
  const locale = useLocaleStore((state) => state.locale)
  const setLocale = useLocaleStore((state) => state.setLocale)
  const resetView = useFlowStore((state) => state.resetView)
  const selectBook = useFlowStore((state) => state.selectBook)
  const requestOpenCover = useFlowStore((state) => state.requestOpenCover)
  const requestTurn = useFlowStore((state) => state.requestTurn)
  const closeBook = useFlowStore((state) => state.closeBook)
  const jumpToPage = useFlowStore((state) => state.jumpToPage)
  const activateHotspot = useFlowStore((state) => state.activateHotspot)
  const clearToast = useFlowStore((state) => state.clearToast)

  // 知识卡片：3D 点选与可访问按钮共用 lastInteraction 作为唯一入口。
  const [card, setCard] = useState<{ objectId: string; at: number } | null>(null)
  const [speech, setSpeech] = useState<SpeechResult | null>(null)

  useEffect(() => {
    if (!lastInteraction) return
    setCard((current) =>
      current && current.objectId === lastInteraction.objectId
        ? null
        : { objectId: lastInteraction.objectId, at: lastInteraction.at },
    )
  }, [lastInteraction])

  useEffect(() => {
    if (!card) {
      stopSpeech()
      setSpeech(null)
      return
    }
    const knowledge = buildKnowledge(card.objectId, committedPage, locale)
    setSpeech(speakText(knowledge.speakText, locale))
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.at])

  useEffect(() => {
    setCard(null)
  }, [bookPage])

  useEffect(() => {
    if (phase !== 'INTERACTIVE' && phase !== 'READING') setCard(null)
  }, [phase])

  const knowledge = card ? buildKnowledge(card.objectId, committedPage, locale) : null

  const showFallback = !probe.available || contextLost
  const inBook = phase !== 'LIBRARY' && phase !== 'CATEGORY'
  const category = getCategory(categoryId)
  const categoryTitle = category ? pickLocalized(category.title, locale) : ''
  const categoryBooks = getBooksByCategory(categoryId)
  const activeBook = getBook(bookId)
  const bookTitle = activeBook ? pickLocalized(activeBook.title, locale) : ''
  const sheetCount = getSheetCount(bookId)

  useEffect(() => subscribeMuted(setMutedState), [])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(clearToast, 2800)
    return () => window.clearTimeout(id)
  }, [toast, clearToast])

  const previousPhase = useRef(phase)
  useEffect(() => {
    if (phase === 'PAGE_TURNING' && previousPhase.current !== 'PAGE_TURNING') {
      playPageTurn()
    }
    previousPhase.current = phase
  }, [phase])

  const spreadMeta = inBook ? getSpreadMeta(bookId, committedPage) : null
  const tocEntries = useMemo(
    () => (inBook ? getTocEntries(bookId) : []),
    [inBook, bookId],
  )
  const hotspotChips = phase === 'INTERACTIVE' ? getHotspotChips(bookId, committedPage) : []
  const canPrev = canTurn(phase) && bookPage > 0
  const canNext = canTurn(phase) && bookPage < sheetCount
  const canClose =
    phase === 'READING' ||
    phase === 'INTERACTIVE' ||
    phase === 'BOOK_READY' ||
    phase === 'BOOK_OPENING'

  const toggleMute = useCallback(() => {
    if (isMuted()) {
      startAmbience()
      setMuted(false)
    } else {
      setMuted(true)
    }
  }, [])

  const readAloud = useCallback(() => {
    const line = POEM_LINES[Math.min(3, Math.max(0, committedPage - 1))]
    const text = line
      ? `${line.zh}`
      : ''
    if (!text) return
    setSpeech(speakText(text, locale))
  }, [committedPage, locale])

  const handleSelect = useCallback(
    (book: BookMeta) => {
      const accepted = selectBook(book.bookId)
      if (!accepted) {
        const store = useFlowStore.getState()
        store.showToast(store.lastReject?.reason ?? t('inProduction', locale))
      }
    },
    [selectBook, locale],
  )

  const handleKey = useCallback(
    (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      const store = useFlowStore.getState()
      if (event.key === 'Escape') {
        if (card) {
          setCard(null)
          return
        }
        if (store.phase === 'READING' || store.phase === 'INTERACTIVE') {
          store.closeBook()
        } else if (store.phase === 'CATEGORY') {
          store.resetView()
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        store.requestTurn('next')
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        store.requestTurn('prev')
      }
    },
    [card],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [handleKey])

  return (
    <div
      className="app-shell"
      data-phase={phase}
      data-book-page={bookPage}
      data-sheet-count={sheetCount}
      data-book-id={bookId ?? ''}
    >
      <div className="scene-layer">
        {!showFallback ? <ArtBackdrop phase={phase} readingEnv={readingEnv} /> : null}
        <div className="canvas-layer">
          {showFallback ? (
            <Fallback reason={contextLost ? 'WebGL 上下文丢失' : (probe.reason ?? 'WebGL 2.0 不可用')} />
          ) : (
            <SceneErrorBoundary fallback={<Fallback reason="场景初始化失败，已停止渲染" />}>
              <SceneCanvas
                key={qualityTier}
                quality={quality}
                initialCamera={{ position: [...INTRO_POSE.position], fov: INTRO_POSE.fov }}
                frameloop={phase === 'LIBRARY' ? 'demand' : 'always'}
                onContextLost={() => setContextLost(true)}
                onReady={() => setSceneReady(true)}
              >
                <UnifiedScene qualityTier={qualityTier} />
              </SceneCanvas>
            </SceneErrorBoundary>
          )}
        </div>
      </div>

      {!showFallback ? <SceneStage sceneReady={sceneReady} /> : null}

      {/* ---------------------- 分类书架：可访问书目 ---------------------- */}
      {!showFallback && phase === 'CATEGORY' ? (
        <section className="shelf-hud" aria-label={t('chooseBook', locale)} data-testid="category-hud">
          <p className="shelf-hud__eyebrow">
            {t('library', locale)} · {categoryTitle}
          </p>
          <h2 className="shelf-hud__title">{categoryTitle}</h2>
          <p className="shelf-hud__hint">
            {t('chooseBook', locale)} · {categoryBooks.length} {t('booksInShelf', locale)}
          </p>
          <div className="shelf-hud__books">
            {categoryBooks.map((book) => {
              const locked = book.status !== 'ready' || book.reviewLocked
              return (
                <button
                  key={book.bookId}
                  type="button"
                  className={`shelf-book-pill${locked ? ' is-locked' : ''}`}
                  data-testid={`shelf-book-${book.bookId}`}
                  onClick={() => handleSelect(book)}
                >
                  <span className="shelf-book-pill__title">{pickLocalized(book.title, locale)}</span>
                  {locked ? (
                    <small>
                      {book.reviewLocked ? t('reviewLocked', locale) : t('inProduction', locale)}
                    </small>
                  ) : null}
                </button>
              )
            })}
          </div>
          <div className="shelf-hud__actions">
            <button type="button" className="glass-btn" onClick={() => resetView()}>
              {t('backToLibrary', locale)}
            </button>
          </div>
        </section>
      ) : null}

      {/* ---------------------- 阅读界面：小图标栏 ---------------------- */}
      {inBook ? (
        <div className={`reading-ui${phase === 'BOOK_SELECTED' ? ' is-transitioning' : ''}`}>
          <header className="reading-topbar">
            <div className="reading-topbar__title">
              <span className="reading-topbar__book">{bookTitle}</span>
              <span className="reading-topbar__spread">
                {spreadMeta ? `${spreadMeta.spreadNo} / ${spreadMeta.spreadTotal}` : ''}
              </span>
            </div>
            <div className="reading-topbar__actions">
              <button
                type="button"
                className="glass-icon"
                aria-label={t('backToLibrary', locale)}
                title={t('backToLibrary', locale)}
                data-testid="return-library"
                onClick={() => resetView()}
              >
                ⌂
              </button>
              <div className="glass-lang">
                <button
                  type="button"
                  className="glass-icon"
                  aria-label={t('language', locale)}
                  title={t('language', locale)}
                  aria-expanded={langOpen}
                  data-testid="language-switch"
                  onClick={() => setLangOpen((open) => !open)}
                >
                  {SIGN_LOCALES.find((item) => item.code === locale)?.short ?? '中'}
                </button>
                {langOpen ? (
                  <div className="glass-lang__menu" role="listbox" aria-label={t('language', locale)}>
                    {SIGN_LOCALES.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        role="option"
                        aria-selected={item.code === locale}
                        className={item.code === locale ? 'is-active' : ''}
                        data-testid={`locale-${item.code}`}
                        onClick={() => {
                          setLocale(item.code)
                          setLangOpen(false)
                        }}
                      >
                        {item.native}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className="glass-icon"
                aria-label={t('readAloud', locale)}
                title={t('readAloud', locale)}
                data-testid="read-aloud"
                onClick={readAloud}
              >
                ♪
              </button>
              <button
                type="button"
                className="glass-icon glass-icon--close"
                aria-label={t('closeBook', locale)}
                title={t('closeBook', locale)}
                data-testid="close-book"
                disabled={!canClose}
                onClick={() => closeBook()}
              >
                ✕
              </button>
            </div>
          </header>

          {/* 左右书页边角翻页热区 */}
          <button
            type="button"
            className="page-corner page-corner--prev"
            aria-label={t('prevPage', locale)}
            data-testid="prev-page"
            disabled={!canPrev}
            onClick={() => requestTurn('prev')}
          >
            <span>‹</span>
          </button>
          <button
            type="button"
            className="page-corner page-corner--next"
            aria-label={t('nextPage', locale)}
            data-testid="next-page"
            disabled={!canNext}
            onClick={() => requestTurn('next')}
          >
            <span>›</span>
          </button>

          {phase === 'BOOK_READY' ? (
            <button
              type="button"
              className="cover-open-btn"
              data-testid="open-cover"
              onClick={() => requestOpenCover()}
            >
              {t('openBook', locale)}
            </button>
          ) : null}

          {phase === 'INTERACTIVE' && hotspotChips.length ? (
            <div className="hotspot-dock" aria-label={t('tapHint', locale)}>
              {hotspotChips.map((chip) => (
                <button
                  key={chip.objectId}
                  type="button"
                  className="hotspot-dot"
                  data-testid={`hotspot-${chip.objectId}`}
                  aria-label={objectLabel(chip.objectId, locale)}
                  title={objectLabel(chip.objectId, locale)}
                  onClick={() => activateHotspot(chip.objectId, chip.label)}
                >
                  <span />
                </button>
              ))}
            </div>
          ) : null}

          {phase === 'INTERACTIVE' ? (
            <p className="reading-caption">{t('tapHint', locale)}</p>
          ) : null}
        </div>
      ) : null}

      {/* 目录页：真实章节列表，可点击跳转 */}
      {inBook && canTurn(phase) && committedPage === 0 && tocEntries.length ? (
        <nav className="toc-sheet" aria-label={t('contents', locale)} data-testid="toc-sheet">
          <p className="toc-sheet__title">{t('contents', locale)}</p>
          <ol>
            {tocEntries.map((entry) => (
              <li key={`${entry.pageId}-${entry.sheetIndex}-${entry.side}`}>
                <button
                  type="button"
                  onClick={() => jumpToPage(entry.sheetIndex)}
                  data-testid={`toc-${entry.pageId}`}
                >
                  <span>{entry.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      {/* 竖屏补充阅读条：手机上跨页必然偏小，用大字号把当前诗句再排一遍 */}
      {inBook && bookId === 'jingyesi' && (phase === 'READING' || phase === 'INTERACTIVE') ? (
        <div className="portrait-poem" data-testid="portrait-poem" aria-hidden="true">
          <b>{POEM_LINES[lineIndexForSpread(committedPage)].zh}</b>
          <span>{POEM_LINES[lineIndexForSpread(committedPage)].pinyin}</span>
          {(POEM_LINES[lineIndexForSpread(committedPage)].translations[locale] ?? '') !== POEM_LINES[lineIndexForSpread(committedPage)].zh ? (
            <em>{POEM_LINES[lineIndexForSpread(committedPage)].translations[locale]}</em>
          ) : null}
        </div>
      ) : null}

      {knowledge ? (
        <aside
          className="knowledge-card"
          role="dialog"
          aria-label={knowledge.title}
          data-testid="knowledge-card"
          data-object={knowledge.objectId}
          data-locale={locale}
        >
          <div className="knowledge-card__head">
            <span className="knowledge-card__badge">{knowledge.title}</span>
            <button
              type="button"
              className="knowledge-card__close"
              data-testid="knowledge-close"
              aria-label="关闭"
              onClick={() => setCard(null)}
            >
              ×
            </button>
          </div>
          <h3 className="knowledge-card__title">{knowledge.line}</h3>
          <p className="knowledge-card__pinyin">{knowledge.zh} · {knowledge.pinyin}</p>
          <p className="knowledge-card__note">{knowledge.note}</p>
          <div className="knowledge-card__foot">
            <button
              type="button"
              className="knowledge-card__speak"
              data-testid="knowledge-speak"
              onClick={() => setSpeech(speakText(knowledge.speakText, locale))}
            >
              {t('readAloud', locale)}
            </button>
            <span className="knowledge-card__tts" data-testid="knowledge-tts">
              {speech?.detail ??
                (speechAvailable() ? t('speaking', locale) : t('speechUnsupported', locale))}
            </span>
          </div>
        </aside>
      ) : null}

      {toast ? (
        <div className="journey-toast" role="status" data-testid="toast">
          {toast.text}
        </div>
      ) : null}
    </div>
  )
}
