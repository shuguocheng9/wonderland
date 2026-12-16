import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/global.css'

// 生产预览保持控制台干净：只过滤 Three/R3F 已知且不可操作的弃用提示，
// 应用自身的错误不会被吞掉。
if (import.meta.env.PROD) {
  const FILTERED = ['THREE.Clock', "parameter 'envMap'", 'PCFSoftShadowMap has been removed']
  const originalWarn = console.warn.bind(console)
  console.warn = (...args: Parameters<typeof console.warn>) => {
    const first = String(args[0] ?? '')
    if (FILTERED.some((token) => first.includes(token))) return
    originalWarn(...args)
  }
}

createRoot(document.getElementById('root')!).render(<App />)
