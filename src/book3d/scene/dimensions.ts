/**
 * 书本几何的单一尺寸来源（单位与书本局部坐标：x 向右、y 向上、z 为书页高度方向）。
 *
 * 坐标约定（v5 未变）：
 *   - 书脊铰链在 x = 0，z 轴沿书脊方向；右页 x > 0，左页 x < 0。
 *   - 封底底面 y = 0，整本书坐在阅读桌面上。
 *   - 纸叶的 progress：0 = 停在右侧，1 = 翻到左侧。
 *
 * v5 的关键变化：
 *   - 封面/封底是独立硬壳，与书芯之间留 BLOCK_GAP 的空气缝（可见阴影）。
 *   - 书芯（纸页）比封面小一圈：三边留出封面包边，书口不再与封面齐平。
 *   - 纸叶加厚到 SHEET_T，使左右纸堆的厚度变化肉眼可见。
 */
export const PAGE_W = 1.28
export const PAGE_H = 0.92

/** 精装硬壳厚度（独立几何，带细微倒角）。 */
export const COVER_T = 0.06
/** 硬壳倒角半径：细微倒角，不做大圆角。 */
export const COVER_BEVEL = 0.009

/** 纸叶厚度：一张纸 = 正反两页；加厚后左右纸堆有可读的体量。 */
export const SHEET_T = 0.011
/** 书芯宽度：书口一侧内缩，露出封面包边。 */
export const SHEET_W = PAGE_W - 0.03
/** 书芯高度：天头/地脚各内缩 0.02。 */
export const SHEET_H = PAGE_H - 0.04

/** 硬壳与书芯之间的分离缝。 */
export const BLOCK_GAP = 0.006
/** 书芯底面（最下一张纸的下表面）。 */
export const PAGE_BASE_Y = COVER_T + BLOCK_GAP

/** 装订沟半宽（世界单位）。 */
export const GUTTER_HALF = 0.055
/** 装订处纸张下凹深度。 */
export const BIND_DIP = 0.0065
/** 装订处纸张轻微隆起（离书脊约 6% 页宽）。 */
export const BIND_HUMP = 0.0035

/** 书脊外壳在 x < 0 的厚度与圆角。 */
export const SPINE_DEPTH = 0.05
export const SPINE_RADIUS = 0.014
