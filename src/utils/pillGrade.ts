// 丹药品阶显示：丹药以“品阶 + 品质”标示，如“3品·极品”“1品·下品”。
// 品阶 1–9 品对应境界档（显式 grade 字段优先；无 grade 时由 rarity 映射：凡品=1 … 仙品=6）。
// 品质分下/中/上/极品，效果/价格/丹毒倍率见 PILL_QUALITY_MULTIPLIERS。
// 未炼制的丹药（配方卡）只显示品阶（如“3品”）；已炼成的丹（行囊）显示“X品·品质”。
// 品质在炼成时掷出（见 pillQuality.ts rollPillQuality）。
// 丹纹（2026-12-08 恢复，仅成品极品丹）：纹数 = 品数（1品一纹 … 9品九纹），
// 由品阶直接推导，不存档；成品极品丹显示“9品·极品·九纹”，下/中/上品不显示，配方卡不显示。
import type { HerbYears, PillQuality, SpiritRootRarity } from "../types/game";
import { herbGradeLabel } from "./herbGrade";

export type { PillQuality };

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

/** 丹药品阶：显式 grade 优先（7–9 品丹），否则由 rarity 映射。 */
export function pillGradeOf(item: { grade?: number; rarity: SpiritRootRarity }): number {
  return item.grade ?? GRADE_BY_RARITY[item.rarity];
}

/** 仅品阶（如“3品”）：配方卡用——未炼制的丹药不显示品质。 */
export function pillGradeOnlyLabel(item: { grade?: number; rarity: SpiritRootRarity }): string {
  return `${pillGradeOf(item)}品`;
}

/** 品阶 + 品质（如“3品·极品”）：已炼成的丹用（行囊、渡劫备服）。
 * 极品丹追加丹纹：纹数 = 品数，如“9品·极品·九纹”；下/中/上品不显示丹纹。 */
export function pillGradeLabel(
  item: { grade?: number; rarity: SpiritRootRarity },
  quality: PillQuality = "中品"
): string {
  const grade = pillGradeOf(item);
  return quality === "极品"
    ? `${grade}品·${quality}·${pillDanwenLabel(grade)}`
    : `${grade}品·${quality}`;
}

const DANWEN_LABELS = [
  "一纹",
  "二纹",
  "三纹",
  "四纹",
  "五纹",
  "六纹",
  "七纹",
  "八纹",
  "九纹",
] as const;

/** 丹纹：品数 1–9 →“一纹”……“九纹”；越界返回空串，不静默错标。 */
export function pillDanwenLabel(grade: number): string {
  if (!Number.isInteger(grade) || grade < 1 || grade > 9) return "";
  return DANWEN_LABELS[grade - 1];
}

/** 物品行通用：丹药显示“X品·品质”，灵草显示“年份·等级”（如“十年·1级”），矿石等其余物品仍显示原品级。 */
export function itemGradeLabel(
  item: { category: string; grade?: number; rarity: SpiritRootRarity; herbYears?: HerbYears; herbLevel?: number },
  quality?: PillQuality
): string {
  if (item.category === "pill") return pillGradeLabel(item, quality);
  if (item.category === "herb") return herbGradeLabel(item);
  return item.rarity;
}
