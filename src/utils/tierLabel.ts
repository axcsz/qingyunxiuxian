// 妖兽阶位中文标签（小说标准：1阶炼气、2阶筑基、3阶金丹、4阶元婴、5阶化神、
// 6阶炼虚、7阶合体、8阶大乘、9阶渡劫、10阶真仙）。只做展示：由 MonsterDef
// 的 recommendedTier（1–10）转出，不参与任何数值、排序与判定。
const TIER_LABELS = [
  "一阶",
  "二阶",
  "三阶",
  "四阶",
  "五阶",
  "六阶",
  "七阶",
  "八阶",
  "九阶",
  "十阶",
] as const;

/** recommendedTier（1–10）→“一阶”……“十阶”；越界/非整数返回“—”，不静默错标。 */
export function tierLabel(tier: number): string {
  if (!Number.isInteger(tier) || tier < 1 || tier > 10) return "—";
  return TIER_LABELS[tier - 1];
}
