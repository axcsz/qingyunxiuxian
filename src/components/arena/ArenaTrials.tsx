import React, { useState } from "react";
import { getClearedFloor } from "./utils";
import {
  getTrialFloorDef,
  ITEMS_CATALOG,
  TRIAL_GROUNDS_CATALOG,
} from "../../data/cultivationData";
import {
  BattleReport,
  PlayerState,
  TrialGroundId,
} from "../../types/game";
import {
  Lock,
  Swords,
} from "lucide-react";

interface ArenaTrialsProps {
  state: PlayerState;
  onChallengeTrialFloor: (groundId: TrialGroundId) => { report: BattleReport; summary: string };
  onSweepTrial: (groundId: TrialGroundId) => string;
  onNotice: (notice: string | null) => void;
}

export const ArenaTrials: React.FC<ArenaTrialsProps> = ({
  state,
  onChallengeTrialFloor,
  onSweepTrial,
  onNotice,
}) => {
  const [selectedTrialId, setSelectedTrialId] = useState<TrialGroundId>("demon_tower");
  const [trialReport, setTrialReport] = useState<BattleReport | null>(null);

  const activeTrialDef =
    TRIAL_GROUNDS_CATALOG.find((t) => t.id === selectedTrialId) ?? TRIAL_GROUNDS_CATALOG[0];
  const activeClearedFloor = getClearedFloor(state, selectedTrialId);
  const nextFloorNum = activeClearedFloor + 1;
  const nextFloorDef =
    activeTrialDef.status === "open" ? getTrialFloorDef(selectedTrialId, nextFloorNum) : null;
  const trialUnlocked = state.realmIndex >= activeTrialDef.minRealmIndex;

  return (
    <div className="space-y-5">
      {/* Multi-Trial Arena Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {TRIAL_GROUNDS_CATALOG.map((ground) => {
          const selected = ground.id === selectedTrialId;
          const cleared = getClearedFloor(state, ground.id);
          const unlocked = state.realmIndex >= ground.minRealmIndex;
          return (
            <button
              key={ground.id}
              type="button"
              onClick={() => {
                setSelectedTrialId(ground.id);
                setTrialReport(null);
                onNotice(null);
              }}
              className={`text-left p-4 rounded-lg border transition-colors space-y-1.5 ${
                selected
                  ? "bg-[#FAF7F0] dark:bg-[#191B1E] border-[#A32C24] dark:border-[#C84B3C]"
                  : "bg-[#FAF7F0]/60 dark:bg-[#191B1E]/60 border-stone-900/10 dark:border-stone-100/10 hover:bg-[#FAF7F0] dark:hover:bg-[#191B1E]"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                <span>
                  {ground.status === "reserved"
                    ? "预留高阶"
                    : unlocked
                      ? "已开放"
                      : ground.unlockRequirementText}
                </span>
                {ground.status === "open" && (
                  <span className="font-num text-[#2D5A4C] dark:text-[#6EC2A3]">
                    {cleared}层
                  </span>
                )}
              </div>
              <div className="font-semibold text-sm">{ground.name}</div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                {ground.subtitle}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Trial Ground Workspace */}
      <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
          <div className="space-y-1">
            <div className="text-xs text-stone-500 dark:text-stone-400">
              {activeTrialDef.status === "reserved" ? (
                <span>{activeTrialDef.unlockRequirementText}</span>
              ) : (
                <>
                  最高通关：第 <span className="font-num">{activeClearedFloor}</span> 层 ·{" "}
                  {activeTrialDef.rewardHighlight}
                </>
              )}
            </div>
            <h3 className="font-calligraphy text-2xl sm:text-3xl tracking-wide">
              {activeTrialDef.name}
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              {activeTrialDef.description}
            </p>
          </div>

          {activeTrialDef.status === "open" && (
            <button
              type="button"
              disabled={activeClearedFloor <= 0 || !trialUnlocked}
              onClick={() => onNotice(onSweepTrial(selectedTrialId))}
              className="px-4 py-2.5 min-h-[40px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              一键扫荡前 <span className="font-num">{activeClearedFloor}</span> 层
            </button>
          )}
        </div>

        {activeTrialDef.status === "reserved" ? (
          <div className="py-8 text-center space-y-2 border border-dashed border-stone-900/15 dark:border-stone-100/15 rounded-md">
            <Lock className="w-5 h-5 mx-auto text-stone-400" />
            <div className="text-sm font-semibold">域外古战场封印未解</div>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              此高阶试炼已预留给炼虚圆满及以上境界道友，后续版本将开放跨界魔尊讨伐与仙品道器残卷争夺；当前可先挑战【九霄雷渊】与【太虚幻境】磨砺战力。
            </p>
          </div>
        ) : !trialUnlocked ? (
          <div className="py-8 text-center space-y-2 border border-dashed border-stone-900/15 dark:border-stone-100/15 rounded-md">
            <Lock className="w-5 h-5 mx-auto text-[#A32C24] dark:text-[#E06C5E]" />
            <div className="text-sm font-semibold">{activeTrialDef.unlockRequirementText}</div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              当前境界火候尚浅，破境后再来迎战此等试炼圣地。
            </p>
          </div>
        ) : (
          nextFloorDef && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs text-[#A32C24] dark:text-[#E06C5E] font-medium">
                    待挑战第 <span className="font-num">{nextFloorNum}</span> 层 ·{" "}
                    {nextFloorDef.realmLabel}
                  </div>
                  <h4 className="text-lg font-semibold mt-0.5">
                    {nextFloorDef.name} — 守关：{nextFloorDef.guardianName}
                  </h4>
                </div>
                <div className="text-xs font-num text-stone-600 dark:text-stone-400">
                  血 {nextFloorDef.hp} · 攻 {nextFloorDef.attack} · 防 {nextFloorDef.defense}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                {nextFloorDef.description}
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-stone-900/10 dark:border-stone-100/10">
                <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3]">
                  首通赏赐：灵石 <span className="font-num">+{nextFloorDef.firstClearStones}</span>{" "}
                  · 修为 <span className="font-num">+{nextFloorDef.firstClearCultivation}</span>
                  {nextFloorDef.firstClearItemId && ITEMS_CATALOG[nextFloorDef.firstClearItemId]
                    ? ` · ${ITEMS_CATALOG[nextFloorDef.firstClearItemId].name}`
                    : ""}
                  {nextFloorDef.firstClearTreasure ? " · 先天灵宝残韵 x1" : ""}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = onChallengeTrialFloor(selectedTrialId);
                    setTrialReport(res.report);
                    onNotice(res.summary);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>
                    迎战第 <span className="font-num">{nextFloorNum}</span> 层
                  </span>
                </button>
              </div>
            </div>
          )
        )}

        {trialReport && (
          <div className="pt-4 border-t border-stone-900/10 dark:border-stone-100/10 space-y-2">
            <div className="text-xs font-semibold">
              {trialReport.victory
                ? `破关胜出 · 击溃【${trialReport.monsterName}】`
                : `挑战受阻 · 不敌【${trialReport.monsterName}】`}
            </div>
            <div className="max-h-40 overflow-y-auto ink-scroll space-y-1 text-xs text-stone-600 dark:text-stone-400">
              {trialReport.rounds.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
