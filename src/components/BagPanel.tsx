import React, { useState } from "react";
import { ITEMS_CATALOG } from "../data/cultivationData";
import { GameItem, PillQuality, PlayerState } from "../types/game";
import { itemGradeLabel, pillGradeLabel } from "../utils/pillGrade";
import {
  pillToxicityQiPenaltyPct,
  pillToxicityTribulationPenaltyPct,
} from "../utils/gameCalculations";
import { QUALITY_ORDER, effectivePillQualityCounts } from "../utils/pillQuality";
import { compareItems } from "../utils/listSort";

interface BagPanelProps {
  state: PlayerState;
  onUseItem: (itemId: string, quality?: PillQuality) => string;
}

interface BagRow {
  item: GameItem;
  count: number;
  quality?: PillQuality;
}

export const BagPanel: React.FC<BagPanelProps> = ({
  state,
  onUseItem,
}) => {
  const [notice, setNotice] = useState<string | null>(null);

  // 行囊按分类分组（丹药→灵草→矿石→内丹→杂物），组内按品级、价格从低到高；
  // 丹药按品质分行（下→中→上→极品），服下时按该行品质结算。
  const ownedItems: BagRow[] = Object.entries(state.inventory)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => ({ item: ITEMS_CATALOG[id], count }))
    .filter((entry) => Boolean(entry.item))
    .sort((a, b) => compareItems(a.item, b.item))
    .flatMap(({ item, count }) => {
      if (item.category !== "pill") return [{ item, count }];
      const eff = effectivePillQualityCounts(state.inventory, state.pillQualityCounts, item.id);
      const rows = QUALITY_ORDER.filter((q) => eff[q] > 0).map((q) => ({
        item,
        count: eff[q],
        quality: q,
      }));
      return rows.length > 0 ? rows : [{ item, count, quality: "中品" as PillQuality }];
    });

  const pillToxicity = state.pillToxicity ?? 0;
  // 丹毒渐进惩罚（每满 50 毒一档）：修炼速度 -10%/档、突破成功率 -2%/档。
  const toxicityQiPenalty = pillToxicityQiPenaltyPct(pillToxicity);
  const toxicityTribPenalty = pillToxicityTribulationPenaltyPct(pillToxicity);
  const buff = state.activeCombatBuff;
  const buffRemainingMs = buff ? buff.expiresAt - Date.now() : 0;
  const buffActive = Boolean(buff && buffRemainingMs > 0);
  const buffRemainingText = buffActive
    ? buffRemainingMs >= 3600000
      ? `约 ${Math.floor(buffRemainingMs / 3600000)} 小时 ${Math.floor((buffRemainingMs % 3600000) / 60000)} 分`
      : buffRemainingMs >= 60000
        ? `约 ${Math.floor(buffRemainingMs / 60000)} 分 ${Math.floor((buffRemainingMs % 60000) / 1000)} 秒`
        : `约 ${Math.ceil(buffRemainingMs / 1000)} 秒`
    : "";

  return (
    <div className="space-y-6">
      {notice && (
        <div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md">
          {notice}
        </div>
      )}

      {/* 丹毒与增益状态 */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-stone-600 dark:text-stone-400">
        <span className={pillToxicity >= 100 ? "text-[#A32C24] dark:text-[#E06C5E] font-medium" : ""}>
          丹毒：<span className="font-num">{pillToxicity}/200</span>
          {pillToxicity >= 200
            ? ` · 丹毒已满，暂不可服丹（解毒或待衰减）；修炼速度 -${toxicityQiPenalty}%、突破成功率 -${toxicityTribPenalty}%`
            : pillToxicity >= 50
              ? ` · 经脉渐滞，修炼速度 -${toxicityQiPenalty}%、突破成功率 -${toxicityTribPenalty}%`
              : ""}
        </span>
        {buffActive && (
          <span className="text-[#2D5A4C] dark:text-[#6EC2A3] font-medium">
            增益【{buff!.label}】 · 剩余 {buffRemainingText}
          </span>
        )}
      </div>

      {/* Inventory Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
          <h3 className="text-sm font-semibold">乾坤储物袋</h3>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            灵石 <span className="font-num">{state.spiritStones}</span> 枚
          </span>
        </div>

        {ownedItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-500 dark:text-stone-400">
            储物袋空空如也，不妨前往灵山采药、外出历练或往百宝坊市采买。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ownedItems.map(({ item, count, quality }) => (
              <div
                key={`${item.id}-${quality ?? "na"}`}
                className="p-4 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {item.category === "pill" ? pillGradeLabel(item, quality ?? "中品") : itemGradeLabel(item)} · 数量 <span className="font-num">{count}</span>
                  </div>
                  <div className="text-sm font-semibold">{item.name}</div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">{item.effectText}</p>
                  {item.sourceHint && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      来源：{item.sourceHint}
                    </p>
                  )}
                </div>

                {(item.category === "pill" || item.id === "herb_lingzhi") && (
                  <button
                    type="button"
                    onClick={() => setNotice(onUseItem(item.id, quality))}
                    className="px-3.5 py-2 min-h-[38px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    {item.id === "herb_lingzhi" ? "服食延寿" : item.poisonKind ? "涂毒备战" : "服下炼化"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
