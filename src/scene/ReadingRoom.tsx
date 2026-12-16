/**
 * 阅读环境（v8）：官方 02-desk 底图接管背景与桌面。
 *
 * 底图里能读到的事实（见 DELIVERY-V8 第 3 节的取色/几何记录）：
 *   - 主光：右上方黄铜台灯，暖色（约 #ffcf94），桌面右侧明显偏亮；
 *   - 冷源：左侧窗外透进来的微冷环境光，只做暗部补色，不形成第二主光；
 *   - 桌面：暖胡桃木，消失点在画面中上方偏左，桌沿由近及远收窄。
 * 因此这里把 v7 的“左上冷月光 + 右暖灯”改为“右上暖主光 + 左侧冷补光”，
 * 阴影因此落向书的前左方，和台灯位置一致；不再绘制任何背景板/地板/地毯，
 * 那些都由底图承担，WebGL 只负责书、纸艺与真实投影。
 */
export function ReadingRoom({ visible }: { visible: boolean }) {
  if (!visible) return null

  return (
    <group name="reading-room">
      {/* 右上暖主光（对应底图里的黄铜台灯）：投射方向朝左前，阴影落向读者左侧 */}
      <directionalLight
        position={[5.4, 6.6, -1.2]}
        intensity={1.75}
        color="#ffd39a"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={0.5}
        shadow-camera-far={24}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* 右侧台灯本体位置的近场暖光：让书右缘有一圈亮边 */}
      <pointLight position={[3.9, 3.1, -3.4]} intensity={7.5} distance={9} decay={2} color="#ffc182" />
      {/* 左后方冷补光：只抬暗部，不抢主光方向 */}
      <directionalLight position={[-6.2, 3.4, 1.4]} intensity={0.42} color="#b7cdf0" />
      <hemisphereLight args={['#ffe2bb', '#2a1c10', 0.5]} />
      <ambientLight intensity={0.26} color="#ffe8c8" />
      {/* 桌面暖反光：书页受光面的柔和提亮 */}
      <pointLight position={[0, 2.2, -3.2]} intensity={3.6} distance={4.6} decay={2} color="#ffe6c0" />
    </group>
  )
}
