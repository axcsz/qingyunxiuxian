import React from "react";
import { MONSTERS_CATALOG, regionUnlocked } from "../../data/cultivationData";
import { BattleReport, PlayerState } from "../../types/game";
import type { DerivedStats } from "../../utils/gameCalculations";
import { tierLabel } from "../../utils/tierLabel";
import { Pause, Play, Swords } from "lucide-react";

interface ArenaHuntProps {
  state: PlayerState;
  derived: DerivedStats;
  lastBattle: BattleReport | null;
  onSelectMonster: (monsterId: string) => void;
  onFightMonster: (monsterId: string) => void;
  onToggleAutoHunt: () => void;
}

// 山野刷怪 · 斩妖夺宝：原属 ArenaExplore 的刷怪区，独立为历练子页（山野历练之后）。
export const ArenaHunt: React.FC<ArenaHuntProps> = ({
  state,
  derived,
  lastBattle,
  onSelectMonster,
  onFightMonster,
  onToggleAutoHunt,
}) => {
  // 地界与难度同调：只列出已开放地界的妖兽（妖兽按推荐境界归属地界）。
  // 列表按境界档从低到高、同档按修为奖励从低到高排（原先是数据表录入顺序，档内乱序）。
  const visibleMonsters = MONSTERS_CATALOG.filter((m) =>
    regionUnlocked(m.region, derived.currentRealm.tier)
  ).sort(
    (a, b) =>
      a.recommendedTier - b.recommendedTier ||
      a.cultivationReward - b.cultivationReward ||
      a.hp - b.hp
  );
  const selectedMonster =
    visibleMonsters.find((m) => m.id === state.selectedMonsterId) ?? visibleMonsters[0];

  return (
  <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 space-y-5">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-900/10 dark:border-stone-100/10 pb-4">
      <div>
        <h3 className="text-base font-semibold">山野刷怪 · 斩妖夺宝</h3>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
          讨伐各境妖兽可稳定获取修为、灵石、妖兽内丹、稀有灵材与灵宠幼崽。
          开启自动刷怪后将暂停吐纳，打坐与挂机不可同时进行。
        </p>
      </div>

      <button
        type="button"
        onClick={onToggleAutoHunt}
        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
          state.autoHunt
            ? "bg-[#2D5A4C] dark:bg-[#4D8C75] text-stone-50"
            : "border border-stone-900/20 dark:border-stone-100/20 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
        }`}
      >
        {state.autoHunt ? (
          <>
            <Pause className="w-3.5 h-3.5" />
            <span>
              挂机刷怪中 (<span className="font-num">4</span>秒/轮)
            </span>
          </>
        ) : (
          <>
            <Play className="w-3.5 h-3.5" />
            开启自动刷怪
          </>
        )}
      </button>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {visibleMonsters.map((mon) => {
        const selected = mon.id === selectedMonster.id;
        const matchesTier = mon.recommendedTier === derived.currentRealm.tier;
        return (
          <button
            key={mon.id}
            type="button"
            onClick={() => onSelectMonster(mon.id)}
            className={`text-left p-3.5 rounded-md border transition-colors ${
              selected
                ? "bg-[#EFEAE0] dark:bg-[#111214] border-[#A32C24] dark:border-[#C84B3C]"
                : "border-stone-900/10 dark:border-stone-100/10 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
              <span>
                {tierLabel(mon.recommendedTier)} · {mon.realmLabel}
                {matchesTier ? " · 契合当前" : ""}
              </span>
              <span className="font-num">血 {mon.hp}</span>
            </div>
            <div className="text-sm font-semibold mt-0.5">{mon.name}</div>
            <div className="text-[11px] text-[#2D5A4C] dark:text-[#6EC2A3] mt-1">
              <span className="font-num">+{mon.cultivationReward}</span>修为 ·{" "}
              <span className="font-num">+{mon.stoneReward}</span>灵石
            </div>
          </button>
        );
      })}
    </div>

    <div className="pt-4 border-t border-stone-900/10 dark:border-stone-100/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="text-xs text-stone-500 dark:text-stone-400">
          出没地界：{selectedMonster.region} · {tierLabel(selectedMonster.recommendedTier)} · 攻{" "}
          <span className="font-num">{selectedMonster.attack}</span> · 防{" "}
          <span className="font-num">{selectedMonster.defense}</span>
        </div>
        <p className="text-xs text-stone-700 dark:text-stone-300">
          {selectedMonster.description}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onFightMonster(selectedMonster.id)}
        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-xs font-medium bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-md hover:opacity-90 whitespace-nowrap shrink-0"
      >
        <Swords className="w-3.5 h-3.5" />
        立即讨伐
      </button>
    </div>

    {lastBattle && (
      <div className="pt-4 border-t border-stone-900/10 dark:border-stone-100/10 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span
            className={`font-semibold ${
              lastBattle.victory
                ? "text-[#2D5A4C] dark:text-[#6EC2A3]"
                : "text-[#A32C24] dark:text-[#E06C5E]"
            }`}
          >
            {lastBattle.victory
              ? `斩杀【${lastBattle.monsterName}】大胜而归`
              : `不敌【${lastBattle.monsterName}】遁走调息`}
          </span>
          <span className="text-stone-600 dark:text-stone-400">
            修为 <span className="font-num">+{lastBattle.cultivationGained}</span> · 灵石{" "}
            <span className="font-num">+{lastBattle.stonesGained}</span>
            {lastBattle.drops.length > 0 ? ` · 掉落：${lastBattle.drops.join("、")}` : ""}
          </span>
        </div>
        <div className="max-h-32 overflow-y-auto ink-scroll space-y-1 text-xs text-stone-600 dark:text-stone-400">
          {lastBattle.rounds.map((line, idx) => (
            <p key={idx}>{line}</p>
          ))}
        </div>
      </div>
    )}
  </div>
  );
};
