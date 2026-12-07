// 列表从低到高排序（仅渲染处排序，不动各数据表的录入顺序）。
// 刷怪列表已在 ArenaHunt.tsx 按 recommendedTier → cultivationReward → hp 排；
// 其余列表的排序键集中在这里，避免各处手写比较函数跑偏。
import { ARTIFACT_TIER_ORDER } from "../types/game";
import type {
  AlchemyRecipe,
  ArtifactTier,
  GameItem,
  ItemCategory,
  SpiritPetDef,
  SpiritTreasureDef,
} from "../types/game";
import { rarityGrade } from "./pillGrade";
import { pillGradeOf } from "./pillGrade";

/** 行囊/坊市分组顺序：丹药 → 灵草 → 矿石 → 内丹 → 杂物。 */
export const ITEM_CATEGORY_ORDER: Record<ItemCategory, number> = {
  pill: 0,
  herb: 1,
  ore: 2,
  core: 3,
  gift: 4,
};

/** 物品通用：先按分类分组，组内按丹药品阶（1–9 品；非丹药按品级凡=1…仙=6），再按价格，最后按名字兜底。 */
export function compareItems(a: GameItem, b: GameItem): number {
  const gradeA = a.category === "pill" ? pillGradeOf(a) : rarityGrade(a.rarity);
  const gradeB = b.category === "pill" ? pillGradeOf(b) : rarityGrade(b.rarity);
  return (
    ITEM_CATEGORY_ORDER[a.category] - ITEM_CATEGORY_ORDER[b.category] ||
    gradeA - gradeB ||
    a.price - b.price ||
    a.name.localeCompare(b.name, "zh")
  );
}

/** 丹方：按丹药品阶（1–9 品；显式 grade 优先），再按炼制灵石花费，再按需丹道阶。 */
export function compareRecipes(a: AlchemyRecipe, b: AlchemyRecipe): number {
  return (
    pillGradeOf(a) - pillGradeOf(b) ||
    a.spiritStoneCost - b.spiritStoneCost ||
    a.minAlchemyLevel - b.minAlchemyLevel ||
    a.name.localeCompare(b.name, "zh")
  );
}

/** 法装/法宝：按器阶顺序（法器→道器），再按价格。 */
export function compareGearByTier(
  a: { tier: ArtifactTier; price: number; name: string },
  b: { tier: ArtifactTier; price: number; name: string }
): number {
  return (
    ARTIFACT_TIER_ORDER.indexOf(a.tier) - ARTIFACT_TIER_ORDER.indexOf(b.tier) ||
    a.price - b.price ||
    a.name.localeCompare(b.name, "zh")
  );
}

/** 灵宝图鉴：按器阶顺序，再按品级，再按基础攻击。 */
export function compareTreasures(a: SpiritTreasureDef, b: SpiritTreasureDef): number {
  return (
    ARTIFACT_TIER_ORDER.indexOf(a.tier) - ARTIFACT_TIER_ORDER.indexOf(b.tier) ||
    rarityGrade(a.rarity) - rarityGrade(b.rarity) ||
    a.baseAttack - b.baseAttack ||
    a.name.localeCompare(b.name, "zh")
  );
}

/** 灵宠：按品级（灵品→天品），再按基础攻击。 */
export function comparePets(a: SpiritPetDef, b: SpiritPetDef): number {
  return (
    rarityGrade(a.rarity) - rarityGrade(b.rarity) ||
    a.baseAttack - b.baseAttack ||
    a.name.localeCompare(b.name, "zh")
  );
}

/** 功法：按贡献价格从低到高。 */
export function compareTechniques(
  a: { costContribution: number; name: string },
  b: { costContribution: number; name: string }
): number {
  return a.costContribution - b.costContribution || a.name.localeCompare(b.name, "zh");
}
