// 丹药品阶显示（最初设计口径）：丹药以“品阶 + 品质”标示，如“3品·极品”“1品·下品”。
// 品阶 1–9 品对应境界档；品质分下/中/上/极品，效果/价格/丹毒倍率见 PILL_QUALITY_MULTIPLIERS。
// 表格丹药只有 1–6 品且全部为中品；品阶由 rarity 映射（凡品=1 … 仙品=6），品质默认中品。
// 仅作显示，不动任何数值；日后炼丹出品质时，给 GameItem 加 quality 字段、此处取该字段即可。
import type { SpiritRootRarity } from "../types/game";

export type PillQuality = "下品" | "中品" | "上品" | "极品";

const GRADE_BY_RARITY: Record<SpiritRootRarity, number> = {
  "凡品": 1,
  "灵品": 2,
  "宝品": 3,
  "地品": 4,
  "天品": 5,
  "仙品": 6,
};

export function pillGradeLabel(rarity: SpiritRootRarity, quality: PillQuality = "中品"): string {
  return `${GRADE_BY_RARITY[rarity]}品·${quality}`;
}

/** 物品行通用：丹药显示“X品·品质”，灵草/矿石等其余物品仍显示原品级。 */
export function itemGradeLabel(item: { category: string; rarity: SpiritRootRarity }): string {
  return item.category === "pill" ? pillGradeLabel(item.rarity) : item.rarity;
}
