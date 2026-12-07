import React, { useState } from "react";
import {
  ANCIENT_RUINS_CATALOG,
  DHARMA_GEAR_CATALOG,
  ITEMS_CATALOG,
} from "../../data/cultivationData";
import {
  AncientRuinResult,
  PlayerState,
} from "../../types/game";
import {
  Lock,
} from "lucide-react";

interface ArenaRuinsProps {
  state: PlayerState;
  onExploreAncientRuin: (
    ruinId: string,
    actionType: "survey" | "excavate"
  ) => { result: AncientRuinResult | null; summary: string };
  onNotice: (notice: string | null) => void;
}

export const ArenaRuins: React.FC<ArenaRuinsProps> = ({
  state,
  onExploreAncientRuin,
  onNotice,
}) => {
  const [ruinResult, setRuinResult] = useState<AncientRuinResult | null>(null);

  return (
    <div className="space-y-5">
      <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-calligraphy text-2xl sm:text-3xl tracking-wide">
            上古遗址 · 考古破禁
          </h3>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            神识勘探可稳步采集古遗址灵草并推进探索度；破禁发掘须击溃守殿古傀，探索度达{" "}
            <span className="font-num">100%</span> 即洞开主殿宝库，必得护道法装（道袍、道履、玉佩、法冠）！
          </p>
        </div>
        <div className="text-xs text-stone-500 dark:text-stone-400 shrink-0">
          当前灵石 <span className="font-num font-semibold">{state.spiritStones}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ANCIENT_RUINS_CATALOG.map((ruin) => {
          const unlocked = state.realmIndex >= ruin.minRealmIndex;
          const prog = state.ancientRuins?.[ruin.id] ?? { progress: 0, clears: 0 };
          const surveyCost = Math.max(8, Math.round(ruin.exploreStoneCost * 0.5));
          const excavateCost = ruin.exploreStoneCost;
          const herbNames = ruin.herbPool
            .map((hid) => ITEMS_CATALOG[hid]?.name)
            .filter(Boolean)
            .join("、");
          const gearNames = ruin.gearPool
            .map((gid) => DHARMA_GEAR_CATALOG.find((g) => g.id === gid)?.name)
            .filter(Boolean)
            .slice(0, 3)
            .join("、");

          return (
            <div
              key={ruin.id}
              className={`p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border rounded-lg flex flex-col justify-between space-y-4 ${
                unlocked
                  ? "border-stone-900/10 dark:border-stone-100/10"
                  : "border-stone-900/8 dark:border-stone-100/8 opacity-70"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={
                      unlocked
                        ? "text-[#2D5A4C] dark:text-[#6EC2A3] font-medium"
                        : "text-[#A32C24] dark:text-[#E06C5E] font-medium"
                    }
                  >
                    {ruin.eraLabel} · {ruin.realmRequirementLabel}
                  </span>
                  <span className="text-stone-500 dark:text-stone-400">
                    已开主殿 <span className="font-num">{prog.clears}</span> 次
                  </span>
                </div>

                <h4 className="font-calligraphy text-2xl">{ruin.name}</h4>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {ruin.description}
                </p>

                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between font-num text-stone-600 dark:text-stone-400">
                    <span>禁制破译进度</span>
                    <span>{prog.progress}% / 100%</span>
                  </div>
                  <div className="h-1.5 w-full bg-stone-900/10 dark:bg-stone-100/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2D5A4C] dark:bg-[#6EC2A3] transition-all duration-300"
                      style={{ width: `${Math.min(100, prog.progress)}%` }}
                    />
                  </div>
                </div>

                <div className="text-xs space-y-1 pt-1">
                  <div className="text-stone-500 dark:text-stone-400">
                    守殿傀灵：{ruin.guardianName}（血{" "}
                    <span className="font-num">{ruin.guardianHp}</span> · 攻{" "}
                    <span className="font-num">{ruin.guardianAttack}</span>）
                  </div>
                  <div className="text-[#2D5A4C] dark:text-[#6EC2A3]">
                    灵草：{herbNames}
                  </div>
                  <div className="text-[#A32C24] dark:text-[#E06C5E]">
                    主殿法装：{gearNames} 等
                  </div>
                </div>
              </div>

              {unlocked ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={state.spiritStones < surveyCost}
                    onClick={() => {
                      const res = onExploreAncientRuin(ruin.id, "survey");
                      onNotice(res.summary);
                      if (res.result) setRuinResult(res.result);
                    }}
                    className="py-2 px-2.5 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 whitespace-nowrap"
                  >
                    神识勘探 (<span className="font-num">{surveyCost}</span>)
                  </button>
                  <button
                    type="button"
                    disabled={state.spiritStones < excavateCost}
                    onClick={() => {
                      const res = onExploreAncientRuin(ruin.id, "excavate");
                      onNotice(res.summary);
                      if (res.result) setRuinResult(res.result);
                    }}
                    className="py-2 px-2.5 min-h-[38px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                  >
                    破禁发掘 (<span className="font-num">{excavateCost}</span>)
                  </button>
                </div>
              ) : (
                <div className="py-2.5 text-center text-xs text-stone-500 border border-dashed border-stone-900/15 dark:border-stone-100/15 rounded-md inline-flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{ruin.realmRequirementLabel}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {ruinResult && (
        <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-900/10 dark:border-stone-100/10 text-xs">
            <span
              className={`font-semibold text-sm ${
                ruinResult.success
                  ? "text-[#2D5A4C] dark:text-[#6EC2A3]"
                  : "text-[#A32C24] dark:text-[#E06C5E]"
              }`}
            >
              {ruinResult.ruinName} · {ruinResult.actionLabel}
              {ruinResult.vaultOpened ? "（主殿开启！）" : `（进度 +${ruinResult.progressAdded}%）`}
            </span>
            <span className="text-stone-600 dark:text-stone-400">
              修为 <span className="font-num">+{ruinResult.cultivationGained}</span> · 灵石{" "}
              <span className="font-num">+{ruinResult.stonesGained}</span> · 悟性{" "}
              <span className="font-num">+{ruinResult.insightGained}</span>
              {ruinResult.gearFound ? ` · 护道法装【${ruinResult.gearFound}】` : ""}
            </span>
          </div>
          <div className="max-h-40 overflow-y-auto ink-scroll space-y-1 text-xs text-stone-600 dark:text-stone-400">
            {ruinResult.events.map((line, idx) => (
              <p key={idx}>{line}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
