import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

/**
 * 阅读桌环境（v7）。
 *
 * 书打开后，背后不再是巨型低模书架，而是一间“烛光书房”：
 *   墨绿护墙板 + 左侧拱窗冷月光 + 右侧暖色壁灯 + 远处虚化书架剪影。
 * 背景是一张程序化 CanvasTexture（不是拿拦截页/占位图冒充美术），
 * 光位与 02-desk.png 的目标方向一致：主光从左上窗来，右侧补暖光，
 * 阴影落在书右下方，与桌面接触阴影同向。
 */

function createStudyBackdrop() {
  const W = 1536
  const H = 768
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.CanvasTexture(canvas)

  // 深墨绿墙面
  const wall = ctx.createLinearGradient(0, 0, 0, H)
  wall.addColorStop(0, '#1d3027')
  wall.addColorStop(0.45, '#2a4436')
  wall.addColorStop(1, '#16251d')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, W, H)

  // 护墙板木框
  ctx.strokeStyle = 'rgba(150,118,74,0.22)'
  ctx.lineWidth = 6
  for (let i = 0; i < 5; i += 1) {
    const x = 70 + i * 300
    ctx.strokeRect(x, 90, 236, H - 260)
    ctx.strokeStyle = 'rgba(150,118,74,0.12)'
    ctx.strokeRect(x + 16, 106, 204, H - 292)
    ctx.strokeStyle = 'rgba(150,118,74,0.22)'
  }

  // 左侧拱窗：冷月光
  const winX = 210
  const winY = 300
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(winX - 150, winY + 250)
  ctx.lineTo(winX - 150, winY - 40)
  ctx.quadraticCurveTo(winX, winY - 260, winX + 150, winY - 40)
  ctx.lineTo(winX + 150, winY + 250)
  ctx.closePath()
  const winGrad = ctx.createLinearGradient(winX, winY - 220, winX, winY + 250)
  winGrad.addColorStop(0, '#eef6ff')
  winGrad.addColorStop(0.55, '#a9c8ea')
  winGrad.addColorStop(1, '#54748c')
  ctx.fillStyle = winGrad
  ctx.fill()
  ctx.clip()
  // 窗棂
  ctx.strokeStyle = 'rgba(18,26,30,0.85)'
  ctx.lineWidth = 10
  for (let i = 1; i < 4; i += 1) {
    ctx.beginPath()
    ctx.moveTo(winX - 150 + i * 75, winY + 250)
    ctx.lineTo(winX - 150 + i * 75, winY - 120)
    ctx.stroke()
  }
  for (let i = 1; i < 3; i += 1) {
    ctx.beginPath()
    ctx.moveTo(winX - 150, winY + 250 - i * 150)
    ctx.lineTo(winX + 150, winY + 250 - i * 150)
    ctx.stroke()
  }
  ctx.restore()
  // 窗框
  ctx.strokeStyle = 'rgba(196,164,110,0.5)'
  ctx.lineWidth = 12
  ctx.beginPath()
  ctx.moveTo(winX - 156, winY + 258)
  ctx.lineTo(winX - 156, winY - 40)
  ctx.quadraticCurveTo(winX, winY - 272, winX + 156, winY - 40)
  ctx.lineTo(winX + 156, winY + 258)
  ctx.stroke()

  // 右侧虚化书架剪影 + 暖灯
  ctx.fillStyle = 'rgba(40,28,18,0.72)'
  ctx.fillRect(W - 560, 150, 470, H - 260)
  for (let i = 0; i < 4; i += 1) {
    const y = 210 + i * 120
    ctx.fillStyle = 'rgba(96,72,46,0.5)'
    ctx.fillRect(W - 560, y, 470, 10)
    for (let b = 0; b < 14; b += 1) {
      const bw = 14 + ((b * 7 + i * 13) % 18)
      const bh = 54 + ((b * 11 + i * 5) % 40)
      const hue = ['#3c5a48', '#7d3f34', '#b08a45', '#2f4256'][(b + i) % 4]
      ctx.fillStyle = hue
      ctx.globalAlpha = 0.5
      ctx.fillRect(W - 548 + b * 32, y - bh, bw, bh)
      ctx.globalAlpha = 1
    }
  }
  // 暖灯晕
  const lamp = ctx.createRadialGradient(W - 470, 250, 10, W - 470, 250, 260)
  lamp.addColorStop(0, 'rgba(255,206,140,0.55)')
  lamp.addColorStop(0.4, 'rgba(255,178,104,0.22)')
  lamp.addColorStop(1, 'rgba(255,178,104,0)')
  ctx.fillStyle = lamp
  ctx.fillRect(W - 760, 20, 640, 640)
  // 窗口冷光晕
  const moon = ctx.createRadialGradient(winX, winY + 40, 20, winX, winY + 40, 380)
  moon.addColorStop(0, 'rgba(198,224,255,0.34)')
  moon.addColorStop(1, 'rgba(198,224,255,0)')
  ctx.fillStyle = moon
  ctx.fillRect(0, 0, 760, 700)

  // 地面
  const floor = ctx.createLinearGradient(0, H - 150, 0, H)
  floor.addColorStop(0, '#221a12')
  floor.addColorStop(1, '#0c0907')
  ctx.fillStyle = floor
  ctx.fillRect(0, H - 150, W, 150)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export function ReadingRoom({ visible }: { visible: boolean }) {
  const backdrop = useMemo(() => createStudyBackdrop(), [])
  useEffect(() => () => backdrop.dispose(), [backdrop])

  if (!visible) return null

  return (
    <group name="reading-room">
      {/* 背景墙：位于书与桌面之后 */}
      <mesh position={[0, 3.1, -8.4]}>
        <planeGeometry args={[20, 10.5]} />
        <meshBasicMaterial map={backdrop} toneMapped={false} />
      </mesh>

      {/* 地面：把书桌与背景连成一体，避免悬浮 */}
      <mesh position={[0, -0.02, -4.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[22, 12]} />
        <meshStandardMaterial color="#3a2b1d" roughness={0.94} metalness={0} />
      </mesh>

      {/* 阅读区地毯：让桌面与地面之间有过渡，不出现大片纯黑 */}
      <mesh position={[0, 0.004, -4.8]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6.4, 4.2]} />
        <meshStandardMaterial color="#2b4236" roughness={0.98} metalness={0} />
      </mesh>

      {/* 左窗冷光：主光，方向与阴影一致 */}
      <directionalLight
        position={[-6.4, 7.2, -1.6]}
        intensity={1.35}
        color="#cfe0ff"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={0.5}
        shadow-camera-far={24}
      />
      {/* 右侧暖灯补光 */}
      <pointLight position={[4.6, 3.4, -5.2]} intensity={9} distance={9} decay={2} color="#ffcf95" />
      {/* 顶部环境补光 */}
      <hemisphereLight args={['#cfe4ff', '#2a1c10', 0.42]} />
      <ambientLight intensity={0.24} color="#ffe8c8" />
      {/* 桌面暖光：让书页有柔和的受光面 */}
      <pointLight position={[0, 2.6, -3.4]} intensity={4.2} distance={4.4} decay={2} color="#ffe6c0" />
    </group>
  )
}
