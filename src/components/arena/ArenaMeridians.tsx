import React from "react";
import {
  MERIDIANS_CATALOG,
} from "../../data/cultivationData";
import {
  PlayerState,
} from "../../types/game";
import type { DerivedStats } from "../../utils/gameCalculations";

interface ArenaMeridiansProps {
  state: PlayerState;
  derived: DerivedStats;
  onUpgradeMeridian: (meridianId: string) => string;
  onNotice: (notice: string | null) => void;
}

export const ArenaMeridians: React.FC<ArenaMeridiansProps> = ({
  state,
  derived,
  onUpgradeMeridian,
  onNotice,
}) => {

  return (
    <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
        <div>
          <h3 className="font-calligraphy text-2xl sm:text-3xl tracking-wide">
            奇经八脉 · 冲穴悟道
          </h3>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            以灵石贯通体内八大奇经，永久巩固根基；八脉皆至 5 重启「小周天」全属性 +10%，皆至 10 重成「大周天」吐纳 +35%、渡劫 +8%。
          </p>
        </div>
        <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3] shrink-0">
          总通脉：<span className="font-num">{derived.meridianTotalLevels} / 80</span> 重
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {MERIDIANS_CATALOG.map((m) => {
          const lvl = state.meridians?.[m.id] ?? 0;
          const isMax = lvl >= m.maxLevel;
          const cost = (lvl + 1) * 50;
          return (
            <div
              key={m.id}
              className="p-4 border border-stone-900/10 dark:border-stone-100/10 rounded-md flex flex-col justify-between space-y-3 bg-[#EFEAE0]/45 dark:bg-[#111214]/45"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-sm">
                    {m.name} · {m.acupoint}
                  </span>
                  <span className="font-num text-[#A32C24] dark:text-[#E06C5E]">
                    {lvl} / {m.maxLevel} 重
                  </span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {m.description}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-900/8 dark:border-stone-100/8">
                <div className="h-1.5 flex-1 bg-stone-900/10 dark:bg-stone-100/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#2D5A4C] dark:bg-[#6EC2A3] transition-all duration-300"
                    style={{ width: `${(lvl / m.maxLevel) * 100}%` }}
                  />
                </div>
                <button
                  type="button"
                  disabled={isMax || state.spiritStones < cost}
                  onClick={() => onNotice(onUpgradeMeridian(m.id))}
                  className="px-3 py-1.5 min-h-[34px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 whitespace-nowrap"
                >
                  {isMax ? (
                    "已圆满"
                  ) : (
                    <>
                      冲穴 (<span className="font-num">{cost}</span>灵石)
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
