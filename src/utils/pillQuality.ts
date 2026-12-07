// 丹药品质系统（2026-12-07 炼丹改动）：炼成时掷品质、炼丹炉品级、丹雷劫、行囊品质分存。
// 设计口径：
// - 品质只在炼成那一刻决定（丹道等级 + 炼丹炉品级）；未炼制的丹药（配方卡）只显示品阶。
// - 品质倍率沿用表格 PILL_QUALITY_MULTIPLIERS：效果 ×0.8/1.0/1.3/1.8，价格 ×0.6/1.0/1.8/3.0，
//   丹毒 ×1.5/1.0/0.5/0（极品无毒）。
// - 掷骰期望效果倍率按典型余量 M≈0–5 约为 0.99–1.04（中品基准 1.0），不拉动 2000h 平衡曲线；
//   模拟（simulate-balance.mjs）本身不建模服丹，故以该期望值为准，见 rollPillQuality 注释。
import { PILL_QUALITY_MULTIPLIERS } from "../data/cultivationData";
import type { PillQuality } from "../types/game";

/** 品质从低到高（行囊排序、出售先卖低品质、渡劫先用高品质共用此序）。 */
export const QUALITY_ORDER: PillQuality[] = ["下品", "中品", "上品", "极品"];

export const QUALITY_INDEX: Record<PillQuality, number> = {
  "下品": 0,
  "中品": 1,
  "上品": 2,
  "极品": 3,
};

function qualityRow(quality: PillQuality) {
  const row = PILL_QUALITY_MULTIPLIERS.find((r) => r.quality === quality);
  if (!row) throw new Error(`未知丹药品质: ${quality}`);
  return row;
}

export function qualityEffectMultiplier(quality: PillQuality): number {
  return qualityRow(quality).effectMultiplier;
}

export function qualityPriceMultiplier(quality: PillQuality): number {
  return qualityRow(quality).priceMultiplier;
}

export function qualityToxicityMultiplier(quality: PillQuality): number {
  return qualityRow(quality).toxicityMultiplier;
}

// ---------- 炼丹炉 ----------
// 炉子沿用法宝器阶 ladder 的前五档（法器→仙器，与 ARTIFACT_TIER_ORDER 同一套叫法，
// 神器以上是法宝传说阶、不是丹炉的档位）。初始青铜古鼎（法器），灵石升级、一次一档。
export interface FurnaceTierDef {
  tier: string;
  name: string;
  /** 升到本档需付的灵石（法器档为初始炉，费用 0）。 */
  upgradeCost: number;
  /** 掷品质余量加成（每档 +2）。 */
  rollBonus: number;
}

export const FURNACE_TIERS: FurnaceTierDef[] = [
  { tier: "法器", name: "青铜古鼎", upgradeCost: 0, rollBonus: 0 },
  { tier: "灵器", name: "紫金丹鼎", upgradeCost: 500, rollBonus: 2 },
  { tier: "法宝", name: "九转玄鼎", upgradeCost: 2000, rollBonus: 4 },
  { tier: "灵宝", name: "太清仙鼎", upgradeCost: 8000, rollBonus: 6 },
  { tier: "仙器", name: "混元造化鼎", upgradeCost: 30000, rollBonus: 8 },
];

export const FURNACE_MAX_TIER_INDEX = FURNACE_TIERS.length - 1;

export function furnaceTierOf(index: number | undefined): FurnaceTierDef {
  const i = Math.min(FURNACE_MAX_TIER_INDEX, Math.max(0, index ?? 0));
  return FURNACE_TIERS[i];
}

// ---------- 炼成掷品质 ----------
// 余量 M =（丹道等级 − 丹方需丹道阶）+ 炉子加成。M 越大越容易出高品质。
// 概率（分段线性，各档均有上下限）：
//   极品 = clamp(2% + M×0.8%, 2%, 30%)，永不保证；
//   上品 = clamp(10% + M×0.8%, 10%, 40%)；
//   下品 = clamp(30% − M×0.8%, 5%, 30%)；
//   中品 = 余量。
// 期望效果倍率 E(M)：M=0 → 0.986；M=5 → 1.038；M=10 → 1.09；M=20 → 1.194；M=35 → 1.344；M≥37.5 → 1.35（封顶）。
// 正常按品阶炼丹时 M 在 0–5 之间（丹方需阶随品阶递增、炉子升级要花大价钱），期望约等于中品基准 1.0；
// 只有拿高阶丹道/仙器炉回头炼低品丹时才会明显高于 1.0，而低品丹的绝对收益很小。
export interface QualityChances {
  low: number;
  mid: number;
  high: number;
  extreme: number;
}

export function qualityRollChances(
  alchemyLevel: number,
  minAlchemyLevel: number,
  furnaceTierIndex: number | undefined
): QualityChances {
  const margin = Math.max(
    0,
    alchemyLevel - minAlchemyLevel + furnaceTierOf(furnaceTierIndex).rollBonus
  );
  const extreme = Math.min(0.3, Math.max(0.02, 0.02 + margin * 0.008));
  const high = Math.min(0.4, Math.max(0.1, 0.1 + margin * 0.008));
  const low = Math.min(0.3, Math.max(0.05, 0.3 - margin * 0.008));
  return { low, mid: 1 - extreme - high - low, high, extreme };
}

/** 炼成掷品质：rand 由调用方传入（默认 Math.random，便于测试注入确定性随机数）。 */
export function rollPillQuality(
  alchemyLevel: number,
  minAlchemyLevel: number,
  furnaceTierIndex: number | undefined,
  rand: () => number = Math.random
): PillQuality {
  const { low, mid, high } = qualityRollChances(alchemyLevel, minAlchemyLevel, furnaceTierIndex);
  const r = rand();
  if (r < low) return "下品";
  if (r < low + mid) return "中品";
  if (r < low + mid + high) return "上品";
  return "极品";
}

/** 掷骰期望效果倍率（用于校验平衡：典型余量下应约等于 1.0）。 */
export function expectedQualityEffectMultiplier(
  alchemyLevel: number,
  minAlchemyLevel: number,
  furnaceTierIndex: number | undefined
): number {
  const { low, mid, high, extreme } = qualityRollChances(
    alchemyLevel,
    minAlchemyLevel,
    furnaceTierIndex
  );
  return low * 0.8 + mid * 1.0 + high * 1.3 + extreme * 1.8;
}

// ---------- 丹雷劫 ----------
// 7 品及以上丹药成丹时引动丹雷劫：成功率 = clamp(60% +（境界档 − 品阶）×10%, 20%, 90%)。
// 境界档 = 玩家当前境界 tier（1–10）；品阶 = 丹药 grade（7–9）。
export function pillTribulationRate(realmTier: number, pillGrade: number): number {
  return Math.min(90, Math.max(20, 60 + (realmTier - pillGrade) * 10));
}

/** 丹雷劫判定：成功则丹药到手，失败则丹药损毁（另扣气血，见 handleBrewPill）。 */
export function rollPillTribulation(
  realmTier: number,
  pillGrade: number,
  rand: () => number = Math.random
): boolean {
  return rand() * 100 < pillTribulationRate(realmTier, pillGrade);
}

// ---------- 行囊品质分存 ----------
// inventory 仍是 Record<itemId, 总数>（其余系统照常读）；品质分存是平行账本
// pillQualityCounts: pillId → {品质: 颗数}。两者关系：
// - 炼成的新丹按掷出的品质记账；
// - 旧档、奖励、掉落所得的丹没有品质账本，读数时一律按中品计（表格口径）；
// - 账本总数与行囊总数不一致时（旧档/奖励导致），读数时自动补齐为中品、截掉多余部分。
export type PillQualityCounts = Record<string, Partial<Record<PillQuality, number>>>;

export function emptyQualityCounts(): Record<PillQuality, number> {
  return { "下品": 0, "中品": 0, "上品": 0, "极品": 0 };
}

/** 有效品质分存：账本 + 行囊总数对齐后的结果（不改原账本）。 */
export function effectivePillQualityCounts(
  inventory: Record<string, number>,
  qualityCounts: PillQualityCounts | undefined,
  pillId: string
): Record<PillQuality, number> {
  const total = inventory[pillId] ?? 0;
  const counts = emptyQualityCounts();
  const stored = qualityCounts?.[pillId];
  if (stored) {
    for (const q of QUALITY_ORDER) counts[q] = Math.max(0, stored[q] ?? 0);
  }
  let sum = QUALITY_ORDER.reduce((s, q) => s + counts[q], 0);
  if (sum < total) counts["中品"] += total - sum; // 无账本的丹（旧档/奖励/掉落）按中品计
  if (sum > total) {
    // 账本多于行囊（异常旧档）：从低品质起截掉多余部分
    let excess = sum - total;
    for (const q of QUALITY_ORDER) {
      const cut = Math.min(counts[q], excess);
      counts[q] -= cut;
      excess -= cut;
      if (excess <= 0) break;
    }
  }
  return counts;
}

/** 炼成记账：某品质加 qty 颗（返回新账本，不改原对象）。 */
export function addPillQualityCounts(
  qualityCounts: PillQualityCounts | undefined,
  pillId: string,
  quality: PillQuality,
  qty: number
): PillQualityCounts {
  const next: PillQualityCounts = { ...(qualityCounts ?? {}) };
  const cur = { ...(next[pillId] ?? {}) };
  cur[quality] = (cur[quality] ?? 0) + qty;
  next[pillId] = cur;
  return next;
}

export interface TakenQuality {
  quality: PillQuality;
  qty: number;
}

/**
 * 按品质取丹：按 preference 顺序依次取满 qty（返回新账本与实际取出的品质明细）。
 * preference 为 [指定品质] 时只取该品质；出售传 QUALITY_ORDER（先卖低品质），
 * 渡劫备服用传逆序（先用高品质）。取数不足时按实际有的取（调用方须保证行囊总数足够）。
 */
export function takePillQuality(
  qualityCounts: PillQualityCounts | undefined,
  inventory: Record<string, number>,
  pillId: string,
  qty: number,
  preference: PillQuality[]
): { counts: PillQualityCounts; taken: TakenQuality[] } {
  const effective = effectivePillQualityCounts(inventory, qualityCounts, pillId);
  const taken: TakenQuality[] = [];
  let remaining = qty;
  for (const q of preference) {
    if (remaining <= 0) break;
    const take = Math.min(effective[q], remaining);
    if (take > 0) {
      effective[q] -= take;
      taken.push({ quality: q, qty: take });
      remaining -= take;
    }
  }
  // 账本中只保留有数的品质（无账本的丹取后账本即为有效分存）
  const next: PillQualityCounts = { ...(qualityCounts ?? {}) };
  const entry: Partial<Record<PillQuality, number>> = {};
  for (const q of QUALITY_ORDER) if (effective[q] > 0) entry[q] = effective[q];
  if (Object.keys(entry).length > 0) next[pillId] = entry;
  else delete next[pillId];
  return { counts: next, taken };
}

/** 某品质在行囊里的颗数（读数用，含无账本按中品的口径）。 */
export function pillQualityCount(
  inventory: Record<string, number>,
  qualityCounts: PillQualityCounts | undefined,
  pillId: string,
  quality: PillQuality
): number {
  return effectivePillQualityCounts(inventory, qualityCounts, pillId)[quality];
}
