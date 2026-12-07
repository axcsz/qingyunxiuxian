import React, { useEffect, useState } from "react";
import {
  LOCAL_ENCOUNTERS,
  MAIN_STORY_NODES,
  MONSTERS_CATALOG,
  REGION_REALM_GATES,
  REGIONS,
} from "../../data/cultivationData";
import {
  ActiveEncounter,
  BattleReport,
  EncounterChoice,
  MainStoryNode,
  PlayerState,
} from "../../types/game";
import type { DerivedStats } from "../../utils/gameCalculations";
import {
  Compass,
  Lock,
  Pause,
  Play,
  Sparkles,
  Swords,
} from "lucide-react";

interface ArenaExploreProps {
  state: PlayerState;
  derived: DerivedStats;
  lastBattle: BattleReport | null;
  onChangeRegion: (region: string) => void;
  onSelectMonster: (monsterId: string) => void;
  onFightMonster: (monsterId: string) => void;
  onToggleAutoHunt: () => void;
  onResolveEncounter: (encounter: ActiveEncounter, choice: EncounterChoice) => string;
  onClaimMainStory: (nodeId: string, choiceId?: string) => string;
  onManualMeditate: () => void;
  onUpgradeCaveArray: () => string;
  onDivineFortune: () => string;
  onNotice: (notice: string | null) => void;
  onOpenRealmAtlas: () => void;
}

export const ArenaExplore: React.FC<ArenaExploreProps> = ({
  state,
  derived,
  lastBattle,
  onChangeRegion,
  onSelectMonster,
  onFightMonster,
  onToggleAutoHunt,
  onResolveEncounter,
  onClaimMainStory,
  onManualMeditate,
  onUpgradeCaveArray,
  onDivineFortune,
  onNotice,
  onOpenRealmAtlas,
}) => {
  const [activeEncounter, setActiveEncounter] = useState<ActiveEncounter | null>(null);

  const selectedMonster =
    MONSTERS_CATALOG.find((m) => m.id === state.selectedMonsterId) ?? MONSTERS_CATALOG[0];

  // 第 5 步：奇遇 90 秒冷却（复用占卜 lastDivinationAt 的同款时间戳机制，
  // 结算时由 handleResolveEncounter 写入 state.lastEncounterAt）。
  const ENCOUNTER_COOLDOWN_MS = 90_000;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const encounterWaitMs =
    ENCOUNTER_COOLDOWN_MS - (nowMs - (state.lastEncounterAt ?? 0));
  useEffect(() => {
    if (encounterWaitMs <= 0) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [encounterWaitMs, state.lastEncounterAt]);

  // 第 5 步：奇遇按境界分池（minRealmIndex/maxRealmIndex）+ 排除已触发的一次性奇遇，
  // 再按原有 65% 概率优先当前地界；合格池为空时回退到全表（与原有回退逻辑一致）。
  const handleTriggerLocalEncounter = () => {
    onNotice(null);
    const seenOnce = new Set(state.seenEncounters ?? []);
    const eligible = LOCAL_ENCOUNTERS.filter(
      (e) =>
        (e.minRealmIndex ?? 0) <= state.realmIndex &&
        (e.maxRealmIndex ?? Number.MAX_SAFE_INTEGER) >= state.realmIndex &&
        !(e.once && seenOnce.has(e.title))
    );
    const pool = eligible.length > 0 ? eligible : LOCAL_ENCOUNTERS;
    const regionPool = pool.filter((e) => e.region === state.currentRegion);
    const finalPool =
      regionPool.length > 0 && Math.random() < 0.65 ? regionPool : pool;
    const picked = finalPool[Math.floor(Math.random() * finalPool.length)];
    setActiveEncounter({
      ...picked,
      region: state.currentRegion,
      id: `local-${Date.now()}`,
    });
  };

  const handlePickChoice = (choice: EncounterChoice) => {
    if (!activeEncounter) return;
    const summary = onResolveEncounter(activeEncounter, choice);
    onNotice(summary);
    setActiveEncounter(null);
  };

  // 第 5 步：仙途主线（MAIN_STORY_NODES，按 order 顺序串联）。
  const claimedMain = new Set(state.mainStoryClaimed ?? []);
  const currentMainNode =
    MAIN_STORY_NODES.find((n) => !claimedMain.has(n.id)) ?? null;
  const mainNodeStatus = (node: MainStoryNode): string => {
    if (claimedMain.has(node.id)) return "已领取";
    const prevUnclaimed = MAIN_STORY_NODES.find(
      (n) => n.order < node.order && !claimedMain.has(n.id)
    );
    if (prevUnclaimed) return "待开启";
    if (state.realmIndex < node.minRealmIndex) return "境界未至";
    if (node.requiresSect && !state.sectId) return "需先拜入宗门";
    return "可领取";
  };
  const mainRewardText = (node: MainStoryNode) =>
    `修为 +${Math.round(node.rewardCultivationPct * 100)}%目标境界所需 · 灵石 +${node.rewardStones} · 悟性 +${node.rewardInsight}` +
    (node.rewardName ? ` · ${node.rewardName}` : "");
  // 第 8 步：已选结局的称号（mainStoryEnding 存 choice id）。
  const endingChoice = MAIN_STORY_NODES.flatMap((n) => n.choices ?? []).find(
    (c) => c.id === state.mainStoryEnding
  );

  const caveArrayLevel = state.caveArrayLevel ?? 1;
  // 第 7 步：聚灵阵加成封顶 +300%（CAVE_ARRAY_BONUS_CAP）。
  const caveArrayBonusPct = Math.min(300, (caveArrayLevel - 1) * 15 * derived.pathDef.caveArrayMult);

  return (
    <div className="space-y-6">
      <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-stone-500 dark:text-stone-400">当前游历地界</div>
            <h2 className="font-calligraphy text-2xl tracking-wide mt-0.5">
              {state.currentRegion}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {REGIONS.map((region) => {
              const gate = REGION_REALM_GATES[region] ?? { minTier: 1, minRealm: "炼气期" };
              const unlocked = derived.currentRealm.tier >= gate.minTier;
              const isCurrent = state.currentRegion === region;
              return (
                <button
                  key={region}
                  type="button"
                  disabled={!unlocked}
                  title={unlocked ? undefined : `需达到${gate.minRealm}方可前往`}
                  onClick={() => onChangeRegion(region)}
                  className={`px-3 py-1.5 min-h-[34px] text-xs rounded-sm border transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    isCurrent
                      ? "bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 border-transparent font-medium"
                      : "border-stone-900/15 dark:border-stone-100/15 text-stone-700 dark:text-stone-300 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                  }`}
                >
                  {!unlocked && <Lock className="w-3 h-3 inline-block mr-1 -mt-0.5" />}
                  {region}
                  {!unlocked && <span> · 需{gate.minRealm}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTriggerLocalEncounter}
              disabled={Boolean(activeEncounter) || encounterWaitMs > 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5" />
              {encounterWaitMs > 0
                ? `奇遇调息中（${Math.ceil(encounterWaitMs / 1000)}秒）`
                : "山野奇遇探索"}
            </button>

            <button
              type="button"
              onClick={() => onNotice(onDivineFortune())}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>玄机问卜</span>
              <span className="text-stone-500 dark:text-stone-400">
                (<span className="font-num">25</span>灵石)
              </span>
            </button>
          </div>

          <div className="text-xs text-stone-500 dark:text-stone-400">
            {derived.activePetName ? `随行灵宠：${derived.activePetName}` : "暂无出战灵宠"}
          </div>
        </div>

        {derived.activeFortuneValid && (
          <div className="pt-2.5 border-t border-stone-900/8 dark:border-stone-100/8 text-xs text-stone-600 dark:text-stone-300">
            <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
              {derived.activeFortuneValid.hexagram}（{derived.activeFortuneValid.title}）：
            </span>
            {derived.activeFortuneValid.effectText}
          </div>
        )}

        <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold">
              洞府聚灵阵 · <span className="font-num">{caveArrayLevel}</span> 阶
            </span>
            <span aria-hidden="true" className="text-stone-400">
              ·
            </span>
            <span className="text-[#2D5A4C] dark:text-[#6EC2A3]">
              吐纳灵气倍率 <span className="font-num">+{caveArrayBonusPct}%</span>
              {derived.pathDef.caveArrayMult > 1 ? "（阵修效用翻倍）" : ""}
            </span>
          </div>
          <button
            type="button"
            disabled={state.spiritStones < derived.caveArrayUpgradeCost}
            onClick={() => onNotice(onUpgradeCaveArray())}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>升级聚灵阵</span>
            <span>
              (<span className="font-num">{derived.caveArrayUpgradeCost}</span>灵石)
            </span>
          </button>
        </div>
      </div>

      {activeEncounter && (
        <div className="p-5 sm:p-6 bg-[#FAF7F0] dark:bg-[#191B1E] border border-[#A32C24]/45 dark:border-[#C84B3C]/45 rounded-lg space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
              <span>{activeEncounter.region} · 山海奇遇</span>
              <span>请择一念而行</span>
            </div>
            <h3 className="font-calligraphy text-2xl text-[#A32C24] dark:text-[#E06C5E]">
              {activeEncounter.title}
            </h3>
            <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200 max-w-prose">
              {activeEncounter.narrative}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-stone-900/10 dark:border-stone-100/10">
            {activeEncounter.choices.map((choice, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handlePickChoice(choice)}
                className="w-full text-left px-4 py-3 min-h-[46px] bg-[#EFEAE0]/75 dark:bg-[#111214]/75 hover:bg-[#EFEAE0] dark:hover:bg-[#111214] border border-stone-900/12 dark:border-stone-100/12 hover:border-[#A32C24]/50 dark:hover:border-[#C84B3C]/50 rounded-md transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
              >
                <span className="text-sm font-semibold">{choice.label}</span>
                <span className="text-xs text-stone-500 dark:text-stone-400 shrink-0">
                  {choice.riskHint}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 第 5 步：仙途主线（极简主线：目标 + 奖励，按顺序串联领取） */}
      <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
          <h3 className="text-base font-semibold">仙途主线</h3>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            已完成 <span className="font-num">{claimedMain.size}</span>/
            <span className="font-num">{MAIN_STORY_NODES.length}</span> 章
          </span>
        </div>

        {currentMainNode ? (
          <div className="space-y-2">
            <div className="text-xs text-stone-500 dark:text-stone-400">
              {currentMainNode.chapter} · {currentMainNode.region}
            </div>
            <div className="font-calligraphy text-2xl text-[#A32C24] dark:text-[#E06C5E]">
              {currentMainNode.title}
            </div>
            <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200 max-w-prose">
              {currentMainNode.narrative}
            </p>
            <p className="text-xs text-stone-700 dark:text-stone-300">
              目标：{currentMainNode.objective}
            </p>
            <p className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3]">
              奖励：{mainRewardText(currentMainNode)}
            </p>
            {/* 第 8 步：最终节点三选一（飞升 / 留守 / 轮回），选定即锁定；普通节点沿用单按钮领取。 */}
            {currentMainNode.choices ? (
              <div className="pt-1 space-y-2">
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  此抉择不可更改，三者只能选其一：
                </p>
                {currentMainNode.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={mainNodeStatus(currentMainNode) !== "可领取"}
                    onClick={() => onNotice(onClaimMainStory(currentMainNode.id, choice.id))}
                    className="w-full text-left px-4 py-2.5 min-h-[40px] text-xs border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span className="font-semibold">{choice.label} · {choice.endingTitle}</span>
                    <span className="block text-stone-500 dark:text-stone-400 mt-0.5">{choice.text}</span>
                    <span className="block text-[#2D5A4C] dark:text-[#6EC2A3] mt-0.5">
                      另得：灵石 +{choice.rewardStones} · 悟性 +{choice.rewardInsight}
                      {choice.rewardName ? ` · ${choice.rewardName}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="pt-1">
                <button
                  type="button"
                  disabled={mainNodeStatus(currentMainNode) !== "可领取"}
                  onClick={() => onNotice(onClaimMainStory(currentMainNode.id))}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {mainNodeStatus(currentMainNode) === "可领取"
                    ? "领取主线奖励"
                    : `暂不可领（${mainNodeStatus(currentMainNode)}）`}
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-stone-700 dark:text-stone-300">
            主线已全部完成——
            {endingChoice
              ? `你已选择【${endingChoice.label}】，获称号【${endingChoice.endingTitle}】。${endingChoice.text}`
              : "九天雷劫已过，此后仙途，唯你一人前行。"}
          </p>
        )}

        <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          {MAIN_STORY_NODES.map((node) => (
            <div
              key={node.id}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="text-stone-700 dark:text-stone-300">
                <span className="font-num">{node.order}.</span> {node.chapter} · {node.title}
              </span>
              <span
                className={
                  claimedMain.has(node.id)
                    ? "text-[#2D5A4C] dark:text-[#6EC2A3] shrink-0"
                    : currentMainNode?.id === node.id
                      ? "text-[#A32C24] dark:text-[#E06C5E] shrink-0"
                      : "text-stone-500 dark:text-stone-400 shrink-0"
                }
              >
                {mainNodeStatus(node)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Monster Hunting */}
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
          {MONSTERS_CATALOG.map((mon) => {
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
                    {mon.realmLabel}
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
              出没地界：{selectedMonster.region} · 攻{" "}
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
    </div>
  );
};
