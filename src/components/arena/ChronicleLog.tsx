import React from "react";
import { PlayerState } from "../../types/game";

interface ChronicleLogProps {
  state: PlayerState;
}

export const ChronicleLog: React.FC<ChronicleLogProps> = ({ state }) => {
  return (
  <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 space-y-4">
    <div className="flex items-center justify-between border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
      <h3 className="text-sm font-semibold">仙途纪事录</h3>
      <span className="text-xs text-stone-500 dark:text-stone-400">
        共 <span className="font-num">{state.chronicles.length}</span> 卷
      </span>
    </div>

    <div className="max-h-72 overflow-y-auto ink-scroll divide-y divide-stone-900/8 dark:divide-stone-100/8 pr-1">
      {state.chronicles.map((entry) => (
        <div key={entry.id} className="py-3 first:pt-1 last:pb-1 space-y-1">
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <span className="font-num">{entry.yearText}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                entry.category === "渡劫" || entry.category === "占卜"
                  ? "text-[#A32C24] dark:text-[#E06C5E] font-medium"
                  : entry.category === "奇遇" ||
                      entry.category === "灵宝" ||
                      entry.category === "闯塔" ||
                      entry.category === "秘境" ||
                      entry.category === "试炼" ||
                      entry.category === "采药" ||
                      entry.category === "遗址"
                    ? "text-[#2D5A4C] dark:text-[#6EC2A3] font-medium"
                    : ""
              }
            >
              {entry.category}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200">
            {entry.text}
          </p>
        </div>
      ))}
    </div>
  </div>
  );
};
