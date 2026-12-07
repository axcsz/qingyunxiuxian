import React, { useState } from "react";
import { CULTIVATION_PATHS, ITEMS_CATALOG } from "../data/cultivationData";
import { CultivationPathId, PlayerState } from "../types/game";
import { RefreshCw, RotateCcw } from "lucide-react";

interface BagPanelProps {
  state: PlayerState;
  onUseItem: (itemId: string) => string;
  onRerollSpiritRoot: () => string;
  onSwitchPath: (pathId: CultivationPathId) => string;
  onResetGame: () => void;
}

export const BagPanel: React.FC<BagPanelProps> = ({
  state,
  onUseItem,
  onRerollSpiritRoot,
  onSwitchPath,
  onResetGame,
}) => {
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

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
                    {item.rarity} · 数量 <span className="font-num">{count}</span>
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

      {/* Spirit Root Wash & Path Switch */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
        <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">洗髓池 · 重抽灵根</h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              当前灵根：【{state.spiritRoot.rarity} · {state.spiritRoot.name}】。若觉资质平庸，可耗费{" "}
              <span className="font-num">260</span> 灵石入洗髓池重塑灵根命格；亦或兵解重修、重塑道体。
            </p>
            <button
              type="button"
              disabled={state.spiritStones < 260}
              onClick={() => setNotice(onRerollSpiritRoot())}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                耗费 <span className="font-num">260</span> 灵石洗髓重测
              </span>
            </button>
          </div>

          <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex flex-wrap items-center justify-between gap-2">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-medium text-[#A32C24] dark:text-[#E06C5E] border border-[#A32C24]/30 rounded-md hover:bg-[#A32C24]/10 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                兵解重修
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onResetGame}
                  className="px-3.5 py-2 min-h-[36px] text-xs font-medium bg-[#A32C24] text-stone-50 rounded-md whitespace-nowrap"
                >
                  确认重入轮回
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 text-xs text-stone-500"
                >
                  取消
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">道途转修 · 改换流派</h3>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              每次 <span className="font-num">280</span> 灵石
            </span>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            可随时在剑修、琴修、阵修、符修、丹修、体修间改弦易辙，并重塑本命法宝器型。
          </p>
          <div className="grid grid-cols-3 gap-2">
            {CULTIVATION_PATHS.map((p) => {
              const isCur = state.cultivationPath === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isCur || state.spiritStones < 280}
                  onClick={() => setNotice(onSwitchPath(p.id))}
                  className={`py-2 px-2 text-xs rounded-md border transition-colors ${
                    isCur
                      ? "bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 border-transparent"
                      : "border-stone-900/20 dark:border-stone-100/20 hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40"
                  }`}
                >
                  {p.name}
                  {isCur ? "·当前" : ""}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
