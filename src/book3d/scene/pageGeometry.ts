import * as THREE from 'three'
import { BIND_DIP, BIND_HUMP } from './dimensions'

/**
 * 书页几何：把一张纸做成可逐帧弯曲的网格（v5 重构）。
 *
 * 1) 翻页主曲线：沿页宽方向对切线角积分
 *      ψ(u) = θ + lag(t) · u^1.55
 *      x(u) = ∫ cosψ du,  y(u) = ∫ sinψ du,  θ = t·π
 *    lag(t) 是一段分段平滑函数，表达真实纸张的三段受力：
 *      - 前 28%：纸角先抬起（lag > 0，自由边领先书脊）
 *      - 中段：自由边滞后（lag < 0），整页形成 C 形弧面，而不是硬直板
 *      - 末段：lag 回零，纸张落平并交给 Book 的落页回摆
 *
 * 2) 页高方向的鞍形：y += sag·(|2v-1|² - 1/3)·u^1.5
 *    中间略垂、两个自由角略抬，侧影不再是矩形白板。
 *
 * 3) 装订剖面：离书脊 2% 内下凹 BIND_DIP，6% 附近轻微隆起 BIND_HUMP，
 *    左右两页因此在装订处形成自然的装订沟与纸肩。
 *
 * 4) 正反面：背面网格反转三角形绕序并镜像 U；正/背面各自使用独立材质，
 *    不需要 DoubleSide，也就不会出现“看到纸背镜像”的错乱。
 */

export interface SheetGeometries {
  front: THREE.BufferGeometry
  back: THREE.BufferGeometry
  edge: THREE.BufferGeometry
  segX: number
  segY: number
}

export interface SheetPose {
  /** 0 = 停在右侧，1 = 停在左侧，中间为翻页过程 */
  progress: number
  width: number
  height: number
  thickness: number
  /** 纸面中截面的高度 */
  baseY: number
}

export function createSheetGeometries(segX = 56, segY = 20): SheetGeometries {
  const front = createGrid(segX, segY)
  // 纸背从上方观看时 u 方向相反，并反转绕序让法线朝外
  const back = createGrid(segX, segY, true, true)
  const edge = createEdgeGeometry(segX, segY)

  const pose: SheetPose = {
    progress: 0,
    width: 1,
    height: 1,
    thickness: 0.006,
    baseY: 0,
  }
  updateSheetGeometry({ front, back, edge, segX, segY }, pose)
  return { front, back, edge, segX, segY }
}

function createGrid(segX: number, segY: number, mirrorU = false, reverseWinding = false) {
  const cols = segX + 1
  const rows = segY + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const colors = new Float32Array(cols * rows * 3)
  colors.fill(1)
  const indices: number[] = []

  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const idx = j * cols + i
      uvs[idx * 2] = mirrorU ? 1 - i / segX : i / segX
      uvs[idx * 2 + 1] = j / segY
      if (i < segX && j < segY) {
        const a = idx
        const b = idx + 1
        const c = idx + cols
        const d = idx + cols + 1
        if (reverseWinding) indices.push(a, c, b, b, c, d)
        else indices.push(a, b, c, b, d, c)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(positions, 3)
  pos.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', pos)
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  const colorAttr = new THREE.BufferAttribute(colors, 3)
  colorAttr.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('color', colorAttr)
  geo.setIndex(indices)
  return geo
}

function createEdgeGeometry(segX: number, segY: number) {
  const vertexCount = (segX + 1) * 4 + (segY + 1) * 2
  const positions = new Float32Array(vertexCount * 3)
  const indices: number[] = []

  // 上下两条长边：每条边 (segX+1) 个截面，每个截面 2 个顶点
  for (let strip = 0; strip < 2; strip += 1) {
    const base = strip * (segX + 1) * 2
    for (let i = 0; i < segX; i += 1) {
      const a = base + i * 2
      const b = a + 2
      indices.push(a, b, b + 1, a, b + 1, a + 1)
    }
  }

  // 外侧（书口）竖边
  const base = (segX + 1) * 4
  for (let j = 0; j < segY; j += 1) {
    const a = base + j * 2
    const b = a + 2
    indices.push(a, b, b + 1, a, b + 1, a + 1)
  }

  const geo = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(positions, 3)
  pos.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', pos)
  geo.setIndex(indices)
  return geo
}

const curveCache = { xs: new Float32Array(0), ys: new Float32Array(0), angles: new Float32Array(0), n: 0 }

/** 自由边相对书脊的滞后角：抬角 → 滞后成弧 → 落平。 */
export function lagAngle(t: number) {
  if (t <= 0 || t >= 1) return 0
  if (t < 0.28) {
    return 0.42 * Math.sin((Math.PI * t) / 0.28)
  }
  const u = (t - 0.28) / 0.72
  return -0.62 * Math.sin(Math.PI * u) * (1 - 0.25 * u)
}

/** 装订剖面：书脊处下凹 + 6% 页宽处轻微隆起。 */
export function bindProfile(u: number) {
  const dip = -BIND_DIP * Math.exp(-((u / 0.022) ** 2))
  const hump = BIND_HUMP * Math.exp(-(((u - 0.06) / 0.038) ** 2))
  return dip + hump
}

function computeCurve(segX: number, progress: number, width: number) {
  if (curveCache.n !== segX + 1) {
    curveCache.xs = new Float32Array(segX + 1)
    curveCache.ys = new Float32Array(segX + 1)
    curveCache.angles = new Float32Array(segX + 1)
    curveCache.n = segX + 1
  }
  const { xs, ys, angles } = curveCache
  const theta = progress * Math.PI
  const lag = lagAngle(progress)

  const step = width / segX
  xs[0] = 0
  ys[0] = 0
  for (let i = 0; i <= segX; i += 1) {
    const u = i / segX
    angles[i] = theta + lag * Math.pow(u, 1.55)
    if (i > 0) {
      const uMid = (i - 0.5) / segX
      const aMid = theta + lag * Math.pow(uMid, 1.55)
      xs[i] = xs[i - 1] + Math.cos(aMid) * step
      ys[i] = ys[i - 1] + Math.sin(aMid) * step
    }
  }
}

export function updateSheetGeometry(geoms: SheetGeometries, pose: SheetPose) {
  const { front, back, edge, segX, segY } = geoms
  const { progress, width, height, thickness, baseY } = pose
  const halfT = thickness / 2
  const cols = segX + 1
  const rows = segY + 1
  const t = Math.max(0, Math.min(1, progress))

  computeCurve(segX, t, width)
  const { xs, ys, angles } = curveCache

  // 页高方向鞍形 + 起翻阶段纸角额外抬起
  const sagAmp = 0.018 * Math.sin(Math.PI * t)
  const peelAmp = 0.012 * Math.max(0, 1 - t / 0.32)
  const sagAt = (u: number, v: number) => {
    const s = Math.abs(2 * v - 1)
    return sagAmp * Math.pow(u, 1.5) * (s * s - 1 / 3) + peelAmp * Math.pow(u, 3) * Math.pow(s, 1.6)
  }
  const shadeAt = (angle: number, u: number, v: number) => {
    const spineAO = 0.84 + 0.16 * Math.min(1, u / 0.32)
    const edgeAO = 0.94 + 0.06 * (1 - Math.abs(2 * v - 1))
    return (0.72 + 0.28 * Math.abs(Math.cos(angle))) * spineAO * edgeAO
  }

  const writeGrid = (geo: THREE.BufferGeometry, sign: number) => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute
    const colorArr = colorAttr.array as Float32Array
    for (let j = 0; j < rows; j += 1) {
      const v = j / segY
      const z = (0.5 - v) * height
      for (let i = 0; i < cols; i += 1) {
        const u = i / segX
        const angle = angles[i]
        const nx = -Math.sin(angle) * halfT * sign
        const ny = Math.cos(angle) * halfT * sign
        const idx = (j * cols + i) * 3
        arr[idx] = xs[i] + nx
        arr[idx + 1] = baseY + ys[i] + ny + bindProfile(u) + sagAt(u, v)
        arr[idx + 2] = z
        const shade = shadeAt(angle, u, v)
        colorArr[idx] = shade
        colorArr[idx + 1] = shade
        colorArr[idx + 2] = shade
      }
    }
    attr.needsUpdate = true
    colorAttr.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }

  writeGrid(front, 1)
  writeGrid(back, -1)

  const edgeAttr = edge.getAttribute('position') as THREE.BufferAttribute
  const edgeArr = edgeAttr.array as Float32Array

  const writeEdgeVertex = (
    ptr: number,
    x: number,
    y: number,
    z: number,
    angle: number,
    sign: number,
    u: number,
    v: number,
  ) => {
    const nx = -Math.sin(angle) * halfT * sign
    const ny = Math.cos(angle) * halfT * sign
    edgeArr[ptr] = x + nx
    edgeArr[ptr + 1] = y + ny + bindProfile(u) + sagAt(u, v)
    edgeArr[ptr + 2] = z
  }

  // 上下长边
  for (let strip = 0; strip < 2; strip += 1) {
    const v = strip === 0 ? 0 : 1
    const z = strip === 0 ? height / 2 : -height / 2
    const base = strip * cols * 2
    for (let i = 0; i < cols; i += 1) {
      const p = (base + i * 2) * 3
      const u = i / segX
      writeEdgeVertex(p, xs[i], baseY + ys[i], z, angles[i], 1, u, v)
      writeEdgeVertex(p + 3, xs[i], baseY + ys[i], z, angles[i], -1, u, v)
    }
  }

  // 外侧竖边
  const lastAngle = angles[segX]
  const outerBase = cols * 4
  for (let j = 0; j < rows; j += 1) {
    const v = j / segY
    const z = (0.5 - v) * height
    const p = (outerBase + j * 2) * 3
    writeEdgeVertex(p, xs[segX], baseY + ys[segX], z, lastAngle, 1, 1, v)
    writeEdgeVertex(p + 3, xs[segX], baseY + ys[segX], z, lastAngle, -1, 1, v)
  }

  edgeAttr.needsUpdate = true
  edge.computeVertexNormals()
  edge.computeBoundingSphere()
}
