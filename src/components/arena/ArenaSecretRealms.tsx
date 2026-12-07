import React, { useState } from "react";
import {
  ITEMS_CATALOG,
  SECRET_REALMS_CATALOG,
} from "../../data/cultivationData";
import {
  PlayerState,
  SecretRealmResult,
} from "../../types/game";
import {
  Lock,
  Mountain,
} from "lucide-react";

interface ArenaSecretRealmsProps {
  state: PlayerState;
  onExploreSecretRealm: (realmId: string) => { result: SecretRealmResult | null; summary: string };
  onNotice: (notice: string | null) => void;
}

export const ArenaSecretRealms: React.FC<ArenaSecretRealmsProps> = ({
  state,
  onExploreSecretRealm,
  onNotice,
}) => {
  const [secretResult, setSecretResult] = useState<SecretRealmResult | null>(null);

  return (
    <div className="space-y-5">
      <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-calligraphy text-2xl sm:text-3xl tracking-wide">
            太古秘境 · 破禁探宝
          </h3>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            五大上古秘境需消耗少量灵石破开禁制进入；击败守境强敌必得丰厚灵材、悟性与高几率先天灵宝感召！
          </p>
        </div>
        <div className="text-xs text-stone-500 dark:text-stone-400 shrink-0">
          当前灵石 <span className="font-num font-semibold">{state.spiritStones}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {SECRET_REALMS_CATALOG.map((realm) => {
          const unlocked = state.realmIndex >= realm.minRealmIndex;
          const clears = state.secretRealmClears?.[realm.id] ?? 0;
          const canEnter = unlocked && state.spiritStones >= realm.entryCostStones;
          const dropNames = realm.dropPool
            .map((d) => ITEMS_CATALOG[d.itemId]?.name)
            .filter(Boolean)
            .join("、");

          return (
            <div
              key={realm.id}
              className={`p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border rounded-lg flex flex-col justify-between space-y-4 ${
                unlocked
                  ? "border-stone-900/10 dark:border-stone-100/10"
                  : "border-stone-900/8 dark:border-stone-100/8 opacity-70"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={
                      unlocked
                        ? "text-[#2D5A4C] dark:text-[#6EC2A3] font-medium"
                        : "text-[#A32C24] dark:text-[#E06C5E] font-medium"
                    }
                  >
                    {realm.realmRequirementLabel}
                  </span>
                  <span className="text-stone-500 dark:text-stone-400">
                    已破境 <span className="font-num">{clears}</span> 次
                  </span>
                </div>

                <h4 className="font-calligraphy text-2xl">{realm.name}</h4>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {realm.description}
                </p>

                <div className="pt-1 space-y-1 text-xs">
                  <div className="text-stone-500 dark:text-stone-400">
                    守境者：{realm.guardianName}（血{" "}
                    <span className="font-num">{realm.guardianHp}</span> · 攻{" "}
                    <span className="font-num">{realm.guardianAttack}</span>）
                  </div>
                  <div className="text-[#2D5A4C] dark:text-[#6EC2A3]">
                    宝藏：{dropNames} · 先天灵宝{" "}
                    <span className="font-num">{Math.round(realm.treasureChance * 100)}%</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!canEnter}
                onClick={() => {
                  const res = onExploreSecretRealm(realm.id);
                  onNotice(res.summary);
                  if (res.result) setSecretResult(res.result);
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 min-h-[40px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {unlocked ? (
                  <>
                    <Mountain className="w-3.5 h-3.5" />
                    <span>
                      破禁探宝 (<span className="font-num">{realm.entryCostStones}</span>灵石)
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>{realm.realmRequirementLabel}</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {secretResult && (
        <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-900/10 dark:border-stone-100/10 text-xs">
            <span
              className={`font-semibold text-sm ${
                secretResult.victory
                  ? "text-[#2D5A4C] dark:text-[#6EC2A3]"
                  : "text-[#A32C24] dark:text-[#E06C5E]"
              }`}
            >
              {secretResult.realmName} · {secretResult.victory ? "探宝满载而归" : "受阻遁出"}
            </span>
            <span className="text-stone-600 dark:text-stone-400">
              修为 <span className="font-num">+{secretResult.cultivationGained}</span> · 灵石{" "}
              <span className="font-num">+{secretResult.stonesGained}</span> · 悟性{" "}
              <span className="font-num">+{secretResult.insightGained}</span>
              {secretResult.treasureFound ? ` · 灵宝【${secretResult.treasureFound}】` : ""}
              {secretResult.petCaptured ? ` · 契约【${secretResult.petCaptured}】` : ""}
            </span>
          </div>
          <div className="max-h-40 overflow-y-auto ink-scroll space-y-1 text-xs text-stone-600 dark:text-stone-400">
            {secretResult.events.map((line, idx) => (
              <p key={idx}>{line}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
