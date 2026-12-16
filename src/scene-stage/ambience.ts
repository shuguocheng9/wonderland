/**
 * 极简环境声与交互音效：全部用 Web Audio 实时合成，不引入音频文件，
 * 不播放背景音乐；只有轻森林底噪、翻书声与点击回声。
 */

let ctx: AudioContext | null = null
let master: GainNode | null = null
let ambienceStarted = false
let muted = false
const listeners = new Set<(value: boolean) => void>()

const STORAGE_KEY = 'wonderland-sound-muted'

if (typeof window !== 'undefined') {
  try {
    muted = window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    muted = false
  }
}

export function isMuted(): boolean {
  return muted
}

export function subscribeMuted(listener: (value: boolean) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function emit() {
  for (const listener of listeners) listener(muted)
}

export function setMuted(next: boolean) {
  muted = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
  } catch {
    /* 本机存储不可用时只影响记忆，不影响声音 */
  }
  if (master && ctx) {
    master.gain.setTargetAtTime(next ? 0 : 0.9, ctx.currentTime, 0.12)
  }
  emit()
}

function noiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1
    last = last * 0.965 + white * 0.035
    data[i] = last * 6.2
  }
  return buffer
}

export function startAmbience() {
  if (typeof window === 'undefined') return
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume()
    return
  }
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtor) return
  try {
    ctx = new AudioCtor()
  } catch {
    return
  }
  master = ctx.createGain()
  master.gain.value = muted ? 0 : 0.9
  master.connect(ctx.destination)

  // 风穿过树叶：低通噪声 + 极慢增益起伏
  const wind = ctx.createBufferSource()
  wind.buffer = noiseBuffer(ctx, 4)
  wind.loop = true
  const windFilter = ctx.createBiquadFilter()
  windFilter.type = 'lowpass'
  windFilter.frequency.value = 460
  windFilter.Q.value = 0.6
  const windGain = ctx.createGain()
  windGain.gain.value = 0.055
  const windLfo = ctx.createOscillator()
  windLfo.frequency.value = 0.055
  const windDepth = ctx.createGain()
  windDepth.gain.value = 0.022
  windLfo.connect(windDepth)
  windDepth.connect(windGain.gain)
  wind.connect(windFilter)
  windFilter.connect(windGain)
  windGain.connect(master)
  wind.start()
  windLfo.start()

  // 细碎叶响：高通噪声，音量更低
  const leaves = ctx.createBufferSource()
  leaves.buffer = noiseBuffer(ctx, 3)
  leaves.loop = true
  const leafFilter = ctx.createBiquadFilter()
  leafFilter.type = 'highpass'
  leafFilter.frequency.value = 2100
  const leafGain = ctx.createGain()
  leafGain.gain.value = 0.012
  const leafLfo = ctx.createOscillator()
  leafLfo.frequency.value = 0.11
  const leafDepth = ctx.createGain()
  leafDepth.gain.value = 0.007
  leafLfo.connect(leafDepth)
  leafDepth.connect(leafGain.gain)
  leaves.connect(leafFilter)
  leafFilter.connect(leafGain)
  leafGain.connect(master)
  leaves.start()
  leafLfo.start()

  ambienceStarted = true

  // 偶发鸟鸣：每 11–24 秒一次，很轻
  const scheduleBird = () => {
    const delay = 11000 + Math.random() * 13000
    window.setTimeout(() => {
      if (ctx && !muted) playBird()
      scheduleBird()
    }, delay)
  }
  scheduleBird()
}

function playBird() {
  if (!ctx || !master) return
  const now = ctx.currentTime
  const base = 1480 + Math.random() * 620
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  const gain = ctx.createGain()
  osc.frequency.setValueAtTime(base, now)
  osc.frequency.exponentialRampToValueAtTime(base * 1.5, now + 0.09)
  osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.2)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.024, now + 0.03)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26)
  osc.connect(gain)
  gain.connect(master)
  osc.start(now)
  osc.stop(now + 0.3)
}

export function playChime() {
  if (!ctx || !master || muted) return
  const now = ctx.currentTime
  const notes = [523.25, 783.99]
  notes.forEach((freq, index) => {
    const osc = ctx!.createOscillator()
    const gain = ctx!.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const start = now + index * 0.06
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.035, start + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.75)
    osc.connect(gain)
    gain.connect(master!)
    osc.start(start)
    osc.stop(start + 0.8)
  })
}

export function playDoor() {
  if (!ctx || !master || muted) return
  const now = ctx.currentTime
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, 1.6)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(280, now)
  filter.frequency.linearRampToValueAtTime(900, now + 1.4)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.06, now + 0.35)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(master)
  src.start(now)
  src.stop(now + 1.9)
}

export function playPageTurn() {
  if (!ctx || !master || muted) return
  const now = ctx.currentTime
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, 0.5)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 0.8
  filter.frequency.setValueAtTime(620, now)
  filter.frequency.exponentialRampToValueAtTime(2100, now + 0.32)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.055, now + 0.05)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(master)
  src.start(now)
  src.stop(now + 0.5)
}

export function isAmbienceStarted(): boolean {
  return ambienceStarted
}
