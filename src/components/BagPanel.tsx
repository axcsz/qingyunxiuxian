import React, { useState } from "react";
import { ITEMS_CATALOG } from "../data/cultivationData";
import { PlayerState } from "../types/game";
import { itemGradeLabel } from "../utils/pillGrade";

interface BagPanelProps {
  state: PlayerState;
  onUseItem: (itemId: string) => string;
}

export const BagPanel: React.FC<BagPanelProps> = ({
  state,
  onUseItem,
}) => {
  const [notice, setNotice] = useState<string | null>(null);

  const ownedItems = Object.entries(state.inventory)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => ({ item: ITEMS_CATALOG[id], count }))
    .filter((entry) => Boolean(entry.item));

  return (
    <div className="space-y-6">
      {notice && (
        <div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md">
          {notice}
        </div>
      )}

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
            {ownedItems.map(({ item, count }) => (
              <div
                key={item.id}
                className="p-4 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {itemGradeLabel(item)} · 数量 <span className="font-num">{count}</span>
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
                    onClick={() => setNotice(onUseItem(item.id))}
                    className="px-3.5 py-2 min-h-[38px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    {item.id === "herb_lingzhi" ? "服食延寿" : "服下炼化"}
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
