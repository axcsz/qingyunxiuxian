// 灵草年份与等级显示（小说标准，2026-12-08）。
// 年份：十年/百年/千年/万年/十万年，年份越久药力越强；等级：灵草 1–9 级，
// 1 级=炼气……9 级=渡劫。表格品阶 1–6 品对应 1–6 级；7–9 品丹主药按丹方品阶
// （如造化果 9 级）；游戏原创灵草按稀有度与名字/描述定档。
// 显示格式“十年·1级”，与丹药“9品·极品·九纹”同为品阶类标签；字段缺失时
// 回落到原品级（凡品/灵品……），不静默错标。
import type { HerbYears, SpiritRootRarity } from "../types/game";

export const HERB_YEARS_ORDER: HerbYears[] = ["十年", "百年", "千年", "万年", "十万年"];

/** 灵草等级是否合法：1–9 的整数。 */
export function isValidHerbLevel(level: unknown): level is number {
  return typeof level === "number" && Number.isInteger(level) && level >= 1 && level <= 9;
}

/** 灵草年份是否合法：五档之一。 */
export function isValidHerbYears(years: unknown): years is HerbYears {
  return typeof years === "string" && (HERB_YEARS_ORDER as string[]).includes(years);
}

export interface HerbLike {
  category: string;
  rarity: SpiritRootRarity;
  herbYears?: HerbYears;
  herbLevel?: number;
}

/** 灵草行标签：如“十年·1级”；非灵草或字段缺失时回落到原品级。 */
export function herbGradeLabel(item: HerbLike): string {
  if (item.category !== "herb") return item.rarity;
  if (item.herbYears !== undefined && item.herbLevel !== undefined) {
    return `${item.herbYears}·${item.herbLevel}级`;
  }
  return item.rarity;
}
