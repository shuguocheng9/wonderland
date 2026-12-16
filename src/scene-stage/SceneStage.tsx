import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useFlowStore } from '../flow/flow-store'
import {
  SIGN_LOCALES,
  ZONES,
  zoneLabel,
  type LocaleCode,
  type ZoneId,
} from './locales'
import {
  isMuted,
  playChime,
  playDoor,
  setMuted,
  startAmbience,
  subscribeMuted,
} from './ambience'
import { useLocaleStore } from './locale-store'
import { t } from './ui-strings'
import './scene-stage.css'

// 场景底图与分层剪影由 Vite 打包（离线单文件构建会内联成 data URI）；
// 运行期 URL 与 v5 的 /assets/scene/* 一一对应，画面不变。
import exteriorUrl from '../assets/scene/exterior.webp'
import interiorUrl from '../assets/scene/interior-blank.webp'
import fgGroundUrl from '../assets/scene/exterior-fg-ground-crop.webp'
import fgLeftUrl from '../assets/scene/exterior-fg-left-crop.webp'
import fgRightUrl from '../assets/scene/exterior-fg-right-crop.webp'
import midLeftUrl from '../assets/scene/exterior-mid-left-crop.webp'
import midRightUrl from '../assets/scene/exterior-mid-right-crop.webp'
import canopyLeftUrl from '../assets/scene/exterior-canopy-tl-crop.webp'
import canopyRightUrl from '../assets/scene/exterior-canopy-tr-crop.webp'
import vineLeftUrl from '../assets/scene/interior-vine-left-crop.webp'
import vineMidUrl from '../assets/scene/interior-vine-mid-crop.webp'
import vineRightUrl from '../assets/scene/interior-vine-right-crop.webp'
import fogCoolUrl from '../assets/scene/fog-cool.webp'
import fogWarmUrl from '../assets/scene/fog-warm.webp'
import { COVER_ART, DESK_ART, SHELF_ART } from '../content/art-assets'

const ASSETS = [
  exteriorUrl,
  interiorUrl,
  fgGroundUrl,
  fgLeftUrl,
  fgRightUrl,
  midLeftUrl,
  midRightUrl,
  canopyLeftUrl,
  canopyRightUrl,
  vineLeftUrl,
  vineMidUrl,
  vineRightUrl,
  fogCoolUrl,
  fogWarmUrl,
  // 官方美术底图：进分类页/阅读页之前就下载完，避免底图晚到造成跳变
  SHELF_ART.src,
  DESK_ART.src,
  COVER_ART.src,
]

let assetsPromise: Promise<void> | null = null
let assetsReady = false

function preloadAssets(): Promise<void> {
  if (assetsReady) return Promise.resolve()
  if (assetsPromise) return assetsPromise
  assetsPromise = Promise.all(
    ASSETS.map(
      (src) =>
        new Promise<void>((resolve) => {
          const image = new Image()
          image.decoding = 'async'
          image.onload = () => resolve()
          image.onerror = () => resolve()
          image.src = src
        }),
    ),
  ).then(() => {
    assetsReady = true
  })
  return assetsPromise
}


type Point = { x: number; y: number }

/** 沿灯串生成小灯珠坐标（含轻微下垂）。 */
function stringLights(from: Point, to: Point, count: number, sag: number): Point[] {
  return Array.from({ length: count }, (_, index) => {
    const t = count === 1 ? 0 : index / (count - 1)
    return {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t + Math.sin(t * Math.PI) * sag,
    }
  })
}

const EXTERIOR_STRING_LIGHTS: Point[] = [
  ...stringLights({ x: 28.5, y: 37.8 }, { x: 66.5, y: 33.4 }, 18, 2.1),
  ...stringLights({ x: 21.2, y: 48.2 }, { x: 51.4, y: 45.5 }, 9, 1.2),
  ...stringLights({ x: 50.8, y: 36.8 }, { x: 74.2, y: 41.2 }, 9, 1.3),
  ...stringLights({ x: 74.8, y: 46.2 }, { x: 91.5, y: 44.4 }, 6, 0.8),
]

const EXTERIOR_FLAMES: Point[] = [
  { x: 58.4, y: 60.5 },
  { x: 59.5, y: 64.5 },
  { x: 61.8, y: 67.2 },
  { x: 66.0, y: 69.8 },
  { x: 67.1, y: 72.5 },
  { x: 70.6, y: 74.5 },
  { x: 75.1, y: 77.3 },
  { x: 77.0, y: 80.6 },
  { x: 78.9, y: 87.4 },
  { x: 78.1, y: 52.8 },
  { x: 90.3, y: 53.6 },
  { x: 91.6, y: 67.4 },
]

const EXTERIOR_GLOWS = [
  { x: 23.2, y: 60.0, w: 21, h: 34, o: 0.62, d: 11 },
  { x: 84.8, y: 56.0, w: 17, h: 27, o: 0.58, d: 9 },
  { x: 86.6, y: 46.0, w: 14, h: 17, o: 0.42, d: 13 },
  { x: 29.0, y: 30.0, w: 12, h: 14, o: 0.34, d: 15 },
  { x: 92.0, y: 68.0, w: 7, h: 12, o: 0.52, d: 7 },
  { x: 60.5, y: 58.0, w: 7, h: 10, o: 0.32, d: 12 },
]

const CUTOUTS = {
  fgGround: { src: fgGroundUrl, left: 0, top: 67.481, width: 100, height: 32.519 },
  fgLeft: { src: fgLeftUrl, left: 0, top: 55.048, width: 16.029, height: 44.952 },
  fgRight: { src: fgRightUrl, left: 75.179, top: 49.734, width: 24.821, height: 50.266 },
  midLeft: { src: midLeftUrl, left: 2.033, top: 11.158, width: 33.014, height: 67.694 },
  midRight: { src: midRightUrl, left: 66.029, top: 0, width: 33.971, height: 80.765 },
  canopyLeft: { src: canopyLeftUrl, left: 0, top: 0, width: 25.957, height: 33.262 },
  canopyRight: { src: canopyRightUrl, left: 78.469, top: 0, width: 21.531, height: 32.306 },
  vineLeft: { src: vineLeftUrl, left: 0, top: 0, width: 11.311, height: 34.325 },
  vineMid: { src: vineMidUrl, left: 64.153, top: 0, width: 8.797, height: 34.431 },
  vineRight: { src: vineRightUrl, left: 90.186, top: 0, width: 9.814, height: 30.393 },
} as const

function cutoutStyle(item: { left: number; top: number; width: number; height: number }): CSSProperties {
  return {
    left: `${item.left}%`,
    top: `${item.top}%`,
    width: `${item.width}%`,
    height: `${item.height}%`,
  }
}

const INTERIOR_FLAMES: Point[] = [
  { x: 32.5, y: 22.8 },
  { x: 33.5, y: 17.0 },
  { x: 41.3, y: 15.9 },
  { x: 41.3, y: 20.2 },
  { x: 43.7, y: 25.5 },
  { x: 47.9, y: 10.6 },
  { x: 47.6, y: 17.0 },
  { x: 52.1, y: 18.6 },
  { x: 55.7, y: 21.8 },
  { x: 58.3, y: 5.3 },
  { x: 61.6, y: 11.7 },
  { x: 63.7, y: 15.9 },
  { x: 67.9, y: 21.8 },
  { x: 73.3, y: 20.7 },
  { x: 64.6, y: 31.9 },
  { x: 56.9, y: 31.9 },
  { x: 53.9, y: 32.9 },
  { x: 49.7, y: 35.1 },
  { x: 46.1, y: 38.8 },
  { x: 41.9, y: 38.3 },
  { x: 38.9, y: 40.4 },
  { x: 12.0, y: 38.0 },
  { x: 15.2, y: 61.8 },
  { x: 22.5, y: 70.7 },
  { x: 61.0, y: 55.4 },
  { x: 75.3, y: 55.4 },
  { x: 88.0, y: 57.5 },
]

function seeded(index: number, salt: number): number {
  const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

function Motes({ count, seed, tone }: { count: number; seed: number; tone: 'warm' | 'pale' }) {
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => {
        const left = 4 + seeded(index, seed) * 92
        const top = 12 + seeded(index, seed + 1) * 78
        const dx = (seeded(index, seed + 2) - 0.5) * 9
        const dy = -4 - seeded(index, seed + 3) * 12
        const duration = 16 + seeded(index, seed + 4) * 26
        const delay = -seeded(index, seed + 5) * 40
        const size = 1.4 + seeded(index, seed + 6) * 2.6
        return { left, top, dx, dy, duration, delay, size }
      }),
    [count, seed],
  )
  return (
    <div className={`motes motes--${tone}`} aria-hidden="true">
      {items.map((item, index) => (
        <span
          key={index}
          className="mote"
          style={
            {
              left: `${item.left}%`,
              top: `${item.top}%`,
              width: `${item.size}px`,
              height: `${item.size}px`,
              '--dx': `${item.dx}vw`,
              '--dy': `${item.dy}vh`,
              '--dur': `${item.duration}s`,
              '--delay': `${item.delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

function Flames({ items, className }: { items: Point[]; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      {items.map((item, index) => (
        <span
          key={`${item.x}-${item.y}-${index}`}
          className="flame"
          style={
            {
              left: `${item.x}%`,
              top: `${item.y}%`,
              '--delay': `${-(index % 9) * 0.37}s`,
              '--dur': `${3.4 + (index % 5) * 0.55}s`,
              '--flick': `${1.1 + (index % 4) * 0.22}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

function Backdrops() {
  return (
    <div className="stage-backdrops" aria-hidden="true">
      <img className="stage-backdrop stage-backdrop--ext" src={exteriorUrl} alt="" />
      <img className="stage-backdrop stage-backdrop--int" src={interiorUrl} alt="" />
    </div>
  )
}

/**
 * 仅给验收截图用的定格参数：?freezeStage=1.6 会把 3 秒进门镜头暂停在 1.6s。
 * 正常访问不带该参数，不会出现任何调试 UI。
 */
function readFreeze(): number | null {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('freezeStage')
  if (raw === null) return null
  const value = Number(raw)
  if (!Number.isFinite(value)) return null
  return Math.max(0, Math.min(3, value))
}

export function SceneStage({ sceneReady }: { sceneReady: boolean }) {
  const phase = useFlowStore((state) => state.phase)
  const freeze = readFreeze()
  const [ready, setReady] = useState(assetsReady)
  const [mode, setMode] = useState<'exterior' | 'interior'>(
    freeze !== null && freeze >= 3 ? 'interior' : 'exterior',
  )
  const [entering, setEntering] = useState(freeze !== null && freeze < 3)
  const [exit, setExit] = useState<{ zone: ZoneId; at: number } | null>(null)
  const [returning, setReturning] = useState(false)
  const [hovered, setHovered] = useState<ZoneId | null>(null)
  const locale = useLocaleStore((state) => state.locale)
  const setLocale = useLocaleStore((state) => state.setLocale)
  const [muted, setMutedState] = useState(isMuted)
  const [localeOpen, setLocaleOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const previousPhase = useRef(phase)
  const timers = useRef<number[]>([])
  const frame = useRef<number | null>(null)

  const active = phase === 'LIBRARY' || (phase === 'CATEGORY' && exit !== null)

  useEffect(() => {
    let alive = true
    void preloadAssets().then(() => {
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => subscribeMuted(setMutedState), [])

  useEffect(() => {
    return () => {
      for (const id of timers.current) window.clearTimeout(id)
      timers.current = []
    }
  }, [])

  useLayoutEffect(() => {
    if (previousPhase.current !== 'LIBRARY' && phase === 'LIBRARY' && mode === 'interior') {
      setReturning(true)
      const id = window.setTimeout(() => setReturning(false), 900)
      timers.current.push(id)
    }
    previousPhase.current = phase
  }, [phase, mode])

  // 鼠标轻微视差：只移动分层，不扭曲底图；触屏设备保持静止。
  useEffect(() => {
    if (!active || entering) return
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) return
    const root = rootRef.current
    if (!root) return
    let lastEvent: PointerEvent | null = null
    const apply = () => {
      frame.current = null
      const event = lastEvent
      if (!event || !root) return
      const x = (event.clientX / window.innerWidth - 0.5) * 2
      const y = (event.clientY / window.innerHeight - 0.5) * 2
      root.style.setProperty('--mx', `${x.toFixed(3)}`)
      root.style.setProperty('--my', `${y.toFixed(3)}`)
    }
    const onMove = (event: PointerEvent) => {
      lastEvent = event
      if (frame.current === null) frame.current = window.requestAnimationFrame(apply)
    }
    const onLeave = () => {
      root.style.setProperty('--mx', '0')
      root.style.setProperty('--my', '0')
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('mouseleave', onLeave)
      if (frame.current !== null) window.cancelAnimationFrame(frame.current)
      frame.current = null
      onLeave()
    }
  }, [active, entering])

  const canEnter = ready && sceneReady

  const finishEntry = useCallback(() => {
    setMode('interior')
    setEntering(false)
  }, [])

  const beginEntry = useCallback(() => {
    if (!canEnter || entering || mode !== 'exterior') return
    startAmbience()
    playDoor()
    setEntering(true)
    // 以门洞动画真正结束为准，避免主线程繁忙时 CSS 动画被截断成硬切。
    const id = window.setTimeout(finishEntry, 12000)
    timers.current.push(id)
  }, [canEnter, entering, mode, finishEntry])

  const chooseLocale = useCallback(
    (code: LocaleCode) => {
      setLocale(code)
      setLocaleOpen(false)
      playChime()
    },
    [setLocale],
  )

  const toggleMute = useCallback(() => {
    if (!isMuted()) {
      setMuted(true)
    } else {
      startAmbience()
      setMuted(false)
    }
  }, [])

  const handleZone = useCallback(
    (zone: ZoneId) => {
      if (phase !== 'LIBRARY' || entering) return
      startAmbience()
      playChime()
      setHovered(null)
      setExit({ zone, at: performance.now() })
      useFlowStore.getState().focusCategory(zone)
      const id = window.setTimeout(() => setExit(null), 980)
      timers.current.push(id)
    },
    [entering, phase],
  )

  if (!active) return null

  const exiting = exit !== null
  const focus = exit ? ZONES[exit.zone].focus : ZONES.poetry.focus
  const showExterior = mode === 'exterior' || entering
  const showInterior = mode === 'interior' || entering

  return (
    <section
      ref={rootRef}
      className={[
        'scene-stage',
        `is-${mode}`,
        entering ? 'is-entering' : '',
        freeze !== null && freeze < 3 ? 'is-frozen' : '',
        exiting ? 'is-exiting' : '',
        returning ? 'is-returning' : '',
        ready ? 'is-ready' : 'is-loading',
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid="scene-stage"
      data-mode={mode}
      data-entering={entering ? 'true' : 'false'}
      data-ready={ready ? 'true' : 'false'}
      style={
        {
          '--exit-x': `${focus.x}%`,
          '--exit-y': `${focus.y}%`,
          '--freeze': `${freeze ?? 0}`,
        } as CSSProperties
      }
    >
      <Backdrops />

      {!ready ? (
        <div className="stage-loading">
          <span className="stage-loading__star" />
          <p>正在点亮森林…</p>
        </div>
      ) : null}

      <div className="stage-vignette" aria-hidden="true" />

      <div className="stage-frame">
        {showExterior ? (
          <div className="stage-ext-camera">
            <div className="stage-ext">
              <img className="stage-img stage-img--base" src={exteriorUrl} alt="" draggable={false} />
              <div className="stage-layer stage-layer--mid-left">
                <img className="cutout" src={CUTOUTS.midLeft.src} style={cutoutStyle(CUTOUTS.midLeft)} alt="" draggable={false} />
              </div>
              <div className="stage-layer stage-layer--mid-right">
                <img className="cutout" src={CUTOUTS.midRight.src} style={cutoutStyle(CUTOUTS.midRight)} alt="" draggable={false} />
              </div>
              <div className="stage-layer stage-layer--canopy-left">
                <img className="cutout" src={CUTOUTS.canopyLeft.src} style={cutoutStyle(CUTOUTS.canopyLeft)} alt="" draggable={false} />
              </div>
              <div className="stage-layer stage-layer--canopy-right">
                <img className="cutout" src={CUTOUTS.canopyRight.src} style={cutoutStyle(CUTOUTS.canopyRight)} alt="" draggable={false} />
              </div>
              <div className="stage-layer stage-layer--fg-left">
                <img className="cutout" src={CUTOUTS.fgLeft.src} style={cutoutStyle(CUTOUTS.fgLeft)} alt="" draggable={false} />
              </div>
              <div className="stage-layer stage-layer--fg-right">
                <img className="cutout" src={CUTOUTS.fgRight.src} style={cutoutStyle(CUTOUTS.fgRight)} alt="" draggable={false} />
              </div>
              <div className="stage-layer stage-layer--fg-ground">
                <img className="cutout" src={CUTOUTS.fgGround.src} style={cutoutStyle(CUTOUTS.fgGround)} alt="" draggable={false} />
              </div>

              <img className="fog fog--cool" src={fogCoolUrl} alt="" draggable={false} />
              <img className="fog fog--warm" src={fogWarmUrl} alt="" draggable={false} />

              <div className="glow-layer" aria-hidden="true">
                {EXTERIOR_GLOWS.map((glow, index) => (
                  <span
                    key={index}
                    className="light-glow"
                    style={
                      {
                        left: `${glow.x}%`,
                        top: `${glow.y}%`,
                        width: `${glow.w}%`,
                        height: `${glow.h}%`,
                        '--o': glow.o,
                        '--dur': `${glow.d}s`,
                        '--delay': `${-index * 1.7}s`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>

              <div className="bulb-layer" aria-hidden="true">
                {EXTERIOR_STRING_LIGHTS.map((bulb, index) => (
                  <span
                    key={index}
                    className="bulb"
                    style={
                      {
                        left: `${bulb.x}%`,
                        top: `${bulb.y}%`,
                        '--delay': `${-((index * 0.73) % 7)}s`,
                        '--dur': `${3.6 + (index % 6) * 0.8}s`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>

              <Flames items={EXTERIOR_FLAMES} className="flame-layer flame-layer--ext" />
              <Motes count={22} seed={11} tone="warm" />
            </div>
          </div>
        ) : null}

        {showInterior ? (
          <div className="stage-int-camera">
            <div className="stage-int">
              <img className="stage-img stage-img--interior" src={interiorUrl} alt="" draggable={false} />

              <div className="window-shimmer" aria-hidden="true" />
              <div className="rays" aria-hidden="true">
                <span className="ray ray--a" />
                <span className="ray ray--b" />
                <span className="ray ray--c" />
              </div>

              <div className="glow-layer" aria-hidden="true">
                {[
                  { x: 86.8, y: 80.3, w: 20, h: 26, o: 0.55, d: 9 },
                  { x: 16.0, y: 54.3, w: 9, h: 15, o: 0.4, d: 11 },
                  { x: 22.5, y: 70.7, w: 11, h: 18, o: 0.36, d: 13 },
                  { x: 61.0, y: 55.4, w: 8, h: 13, o: 0.32, d: 10 },
                  { x: 75.3, y: 55.4, w: 8, h: 13, o: 0.32, d: 12 },
                  { x: 88.0, y: 57.5, w: 14, h: 18, o: 0.36, d: 14 },
                ].map((glow, index) => (
                  <span
                    key={index}
                    className="light-glow"
                    style={
                      {
                        left: `${glow.x}%`,
                        top: `${glow.y}%`,
                        width: `${glow.w}%`,
                        height: `${glow.h}%`,
                        '--o': glow.o,
                        '--dur': `${glow.d}s`,
                        '--delay': `${-index * 2.1}s`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>

              <div className="layer-vine layer-vine--left">
                <img className="cutout" src={CUTOUTS.vineLeft.src} style={cutoutStyle(CUTOUTS.vineLeft)} alt="" draggable={false} />
              </div>
              <div className="layer-vine layer-vine--mid">
                <img className="cutout" src={CUTOUTS.vineMid.src} style={cutoutStyle(CUTOUTS.vineMid)} alt="" draggable={false} />
              </div>
              <div className="layer-vine layer-vine--right">
                <img className="cutout" src={CUTOUTS.vineRight.src} style={cutoutStyle(CUTOUTS.vineRight)} alt="" draggable={false} />
              </div>

              <div className="clock-aura" aria-hidden="true">
                <span className="clock-ring clock-ring--outer" />
                <span className="clock-ring clock-ring--inner" />
                <span className="clock-hand clock-hand--minute" />
                <span className="clock-hand clock-hand--hour" />
                <span className="clock-pin" />
                <span className="clock-glow" />
              </div>

              <Flames items={INTERIOR_FLAMES} className="flame-layer flame-layer--int" />
              <Motes count={18} seed={37} tone="pale" />

              <div className="zone-layer">
                {(Object.keys(ZONES) as ZoneId[]).map((zone) => {
                  const geometry = ZONES[zone]
                  const label = zoneLabel(zone, locale)
                  const aspect =
                    (geometry.sign.width * 1671) / (geometry.sign.height * 941)
                  const viewH = 100 / aspect
                  const cjk = /[\u3000-\u9fff\uac00-\ud7af]/.test(label)
                  const fontSize = viewH * (cjk ? (zone === 'safety' ? 0.72 : 0.82) : 0.70)
                  const natural = label.length * fontSize * (cjk ? 0.98 : 0.55)
                  const tight = natural > 90
                  return (
                    <div key={zone}>
                      <button
                        type="button"
                        className={`zone-hotspot${hovered === zone ? ' is-hot' : ''}`}
                        style={{
                          left: `${geometry.hotspot.left}%`,
                          top: `${geometry.hotspot.top}%`,
                          width: `${geometry.hotspot.width}%`,
                          height: `${geometry.hotspot.height}%`,
                        }}
                        aria-label={`${label} · ${geometry.focus.x < 50 ? '左侧' : '右侧'}书架`}
                        data-testid={`zone-${zone}`}
                        data-zone={zone}
                        onPointerEnter={() => setHovered(zone)}
                        onPointerLeave={() => setHovered((current) => (current === zone ? null : current))}
                        onFocus={() => setHovered(zone)}
                        onBlur={() => setHovered((current) => (current === zone ? null : current))}
                        onClick={() => handleZone(zone)}
                      >
                        <span className="zone-spot" aria-hidden="true" />
                      </button>
                      <div
                        className={`zone-sign${hovered === zone ? ' is-hot' : ''}`}
                        style={{
                          left: `${geometry.sign.left}%`,
                          top: `${geometry.sign.top}%`,
                          width: `${geometry.sign.width}%`,
                          height: `${geometry.sign.height}%`,
                          transform: `translate(-50%, -50%) rotate(${geometry.sign.rotate}deg)`,
                          transformOrigin: 'center center',
                          ['--sign-accent' as string]: geometry.accent,
                        }}
                        aria-hidden="true"
                      >
                        <span className="zone-sign__glow" />
                        <svg viewBox={`0 0 100 ${viewH}`} preserveAspectRatio="none">
                          <text
                            x="50"
                            y={viewH * 0.53}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize={fontSize}
                            fill="#e9cd92"
                            stroke="#211609"
                            strokeWidth={Math.min(1.2, fontSize * 0.07)}
                            paintOrder="stroke"
                            letterSpacing={tight ? undefined : fontSize * (cjk ? 0.06 : 0.02)}
                            textLength={tight ? 90 : undefined}
                            lengthAdjust={tight ? 'spacingAndGlyphs' : undefined}
                          >
                            {label}
                          </text>
                        </svg>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        ) : null}

        {entering ? (
          <>
            <div
              className="door-shade"
              aria-hidden="true"
              onAnimationEnd={(event) => {
                if (event.animationName === 'door-shade') finishEntry()
              }}
            />
            <div className="door-frame" aria-hidden="true">
              <svg viewBox="0 0 100 160" preserveAspectRatio="none">
                <path
                  d="M50 7 C 31 29, 15 51, 15 91 V153 H85 V91 C85 51, 69 29, 50 7 Z"
                  fill="none"
                  stroke="rgba(224, 188, 126, 0.34)"
                  strokeWidth="0.9"
                />
              </svg>
            </div>
            <div className="exposure" aria-hidden="true" />
          </>
        ) : null}
      </div>

      {mode === 'interior' && !entering && !exit ? (
        <nav className="mobile-zones" aria-label={t('chooseBook', locale)}>
          {(Object.keys(ZONES) as ZoneId[]).map((zone) => (
            <button
              key={zone}
              type="button"
              className="mobile-zone"
              data-testid={`mobile-zone-${zone}`}
              onClick={() => handleZone(zone)}
            >
              {zoneLabel(zone, locale)}
            </button>
          ))}
        </nav>
      ) : null}

      {mode === 'exterior' && !entering ? (
        <div className={`home-ui${ready ? ' is-ready' : ''}`}>
          <div className="home-brand">
            <span className="home-brand__mark">W</span>
            <div className="home-brand__word">
              <strong>WONDERLAND</strong>
              <span>森林魔法学院</span>
            </div>
          </div>
          <div className="home-entry">
            <p className="home-entry__kicker">THE FOREST ACADEMY</p>
            <button
              type="button"
              className="entry-button"
              data-testid="enter-library"
              onClick={beginEntry}
              disabled={!canEnter}
            >
              <span className="entry-button__main">
                {canEnter ? t('enterLibrary', locale) : t('loadingForest', locale)}
              </span>
              <span className="entry-button__sub">ENTER THE LIBRARY</span>
            </button>
            <p className="home-entry__hint">
              {canEnter ? t('enterSub', locale) : t('loadingForest', locale)}
            </p>
          </div>
        </div>
      ) : null}

      {mode === 'interior' && !entering && !exit ? (
        <>
          <div className="interior-brand">
            <span className="interior-brand__mark">W</span>
            <div>
              <strong>WONDERLAND</strong>
              <span>{t('library', locale)}</span>
            </div>
          </div>

          <div className="top-controls">
            <div className="locale-control">
              <button
                type="button"
                className="control-pill"
                data-testid="language-switch"
                aria-haspopup="listbox"
                aria-expanded={localeOpen}
                onClick={() => setLocaleOpen((open) => !open)}
              >
                文字 · {SIGN_LOCALES.find((item) => item.code === locale)?.short ?? '中'}
              </button>
              {localeOpen ? (
                <div className="locale-menu" role="listbox" aria-label="招牌语言">
                  {SIGN_LOCALES.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={item.code === locale}
                      className={`locale-option${item.code === locale ? ' is-active' : ''}`}
                      onClick={() => chooseLocale(item.code)}
                    >
                      <span>{item.native}</span>
                      <small>{item.code}</small>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="control-pill"
              data-testid="sound-toggle"
              aria-pressed={!muted}
              onClick={toggleMute}
            >
              {muted ? '声音 · 关' : '声音 · 开'}
            </button>
          </div>

          <p className="interior-hint">{t('shelfHint', locale)}</p>
        </>
      ) : null}
    </section>
  )
}
