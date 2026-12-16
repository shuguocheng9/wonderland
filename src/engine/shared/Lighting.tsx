import type { QualitySettings } from './quality'

/**
 * 温暖童话图书馆光照：暖金窗光为主，奶油白环境补光，墨绿墙面的低反弹。
 * 蓝色/粉色的“科技展厅”面光已全部移除，仅保留一处极弱的冷色补光防止暗部发死。
 */
export function LibraryLighting({ quality }: { quality: QualitySettings }) {
  const lite = quality.tier === 'low'
  return (
    <>
      <ambientLight intensity={lite ? 0.78 : 0.56} color="#ffe9c8" />
      <hemisphereLight args={['#ffe3b8', '#3a2c1e', lite ? 0.8 : 0.7]} />
      <directionalLight
        position={[6.2, 10.4, 8.2]}
        intensity={lite ? 2.6 : 2.4}
        color="#ffdca6"
        castShadow={quality.shadows}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={12}
        shadow-camera-bottom={-6}
        shadow-camera-near={0.5}
        shadow-camera-far={36}
        shadow-bias={-0.00015}
        shadow-normalBias={0.025}
      />
      {/* 窗光方向的暖色平行光（不投影），把右侧拱窗的入射感带进室内 */}
      <directionalLight position={[9.5, 6.2, -1.5]} intensity={0.75} color="#ffcf8e" />
      {/* 软件渲染下逐像素光源很贵：只保留一盏暖色主灯 */}
      <pointLight
        position={[-2.4, 5.4, 2.2]}
        intensity={lite ? 28 : 26}
        distance={20}
        decay={2}
        color="#ffcb90"
      />
    </>
  )
}
