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

export function rarityGrade(rarity: SpiritRootRarity): number {
  return GRADE_BY_RARITY[rarity];
}

export function pillGradeLabel(rarity: SpiritRootRarity, quality: PillQuality = "中品"): string {
  return `${GRADE_BY_RARITY[rarity]}品·${quality}`;
}

/** 数字→中文数字（丹纹展示用，1–9）。 */
const CHINESE_NUMERALS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
export function chineseNumeral(n: number): string {
  return CHINESE_NUMERALS[n] ?? String(n);
}

/** 丹纹展示：有 danwen 字段的丹药显示“X纹”（如二纹、九纹），无则为空。 */
export function pillDanwenLabel(item: { danwen?: number }): string {
  return item.danwen ? `${chineseNumeral(item.danwen)}纹` : "";
}

/** 丹药行完整品阶展示：“X品·中品·二纹”（品质目前恒为中品，见 pillGradeLabel 注释；丹纹仅展示）。 */
export function pillFullGradeLabel(item: {
  category: string;
  rarity: SpiritRootRarity;
  danwen?: number;
}): string {
  if (item.category !== "pill") return item.rarity;
  const danwen = pillDanwenLabel(item);
  return danwen ? `${pillGradeLabel(item.rarity)}·${danwen}` : pillGradeLabel(item.rarity);
}

/** 物品行通用：丹药显示“X品·品质”，灵草/矿石等其余物品仍显示原品级。 */
export function itemGradeLabel(item: { category: string; rarity: SpiritRootRarity }): string {
  return item.category === "pill" ? pillGradeLabel(item.rarity) : item.rarity;
}
