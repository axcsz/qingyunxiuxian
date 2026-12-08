import React, { useState } from "react";
import {
  ITEMS_CATALOG,
  REALM_STAGES,
  SPIRIT_PETS_CATALOG,
  SPIRIT_TREASURES_CATALOG,
  maxDrawableTreasureTier,
} from "../data/cultivationData";
import { PlayerState, ARTIFACT_TIER_ORDER, ARTIFACT_TIER_REFINE_CAP, MAX_PET_LEVEL, MAX_TREASURE_LEVEL } from "../types/game";
import { comparePets, compareTreasures } from "../utils/listSort";
import { Gem, PawPrint, Sparkles, Shield, Swords } from "lucide-react";

interface TreasurePetPanelProps {
  state: PlayerState;
  onDrawTreasure: () => string;
  onToggleEquipTreasure: (treasureId: string) => string;
  onUpgradeTreasure: (treasureId: string) => string;
  onSummonPet: () => string;
  onSetActivePet: (petId: string) => string;
  onFeedPet: (petId: string, foodId: "herb_dewgrass" | "core_beast" | "core_thunder") => string;
}

const RARITY_COLOR: Record<string, string> = {
  凡品: "text-stone-600 dark:text-stone-400",
  灵品: "text-emerald-700 dark:text-emerald-400",
  宝品: "text-sky-700 dark:text-sky-400",
  地品: "text-amber-700 dark:text-amber-400",
  天品: "text-[#A32C24] dark:text-[#E06C5E]",
  仙品: "text-amber-600 dark:text-amber-300",
};

export const TreasurePetPanel: React.FC<TreasurePetPanelProps> = ({
  state,
  onDrawTreasure,
  onToggleEquipTreasure,
  onUpgradeTreasure,
  onSummonPet,
  onSetActivePet,
  onFeedPet,
}) => {
  const [subTab, setSubTab] = useState<"treasures" | "pets">("treasures");
  const [notice, setNotice] = useState<string | null>(null);

  const equippedCount = Object.values(state.treasures ?? {}).filter((t) => t.equipped).length;
  // 审计 3-H3：抽池按境界过滤，界面同步显示当前境界可抽的器阶上限。
  const currentRealm = REALM_STAGES[state.realmIndex] ?? REALM_STAGES[0];
  const maxDrawableTier = maxDrawableTreasureTier(state.realmIndex);
  const beastCores = state.inventory.core_beast ?? 0;
  const thunderCores = state.inventory.core_thunder ?? 0;
  const dewGrass = state.inventory.herb_dewgrass ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
        <div className="flex items-center gap-1 p-1 bg-[#EFEAE0] dark:bg-[#191B1E] rounded-md border border-stone-900/10 dark:border-stone-100/10">
          <button
            type="button"
            onClick={() => {
              setSubTab("treasures");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "treasures"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Gem className="w-3.5 h-3.5" />
            先天灵宝阁
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("pets");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "pets"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <PawPrint className="w-3.5 h-3.5" />
            御兽灵宠园
          </button>
        </div>

        <div className="text-xs text-stone-600 dark:text-stone-400 font-num">
          {subTab === "treasures"
            ? `已佩带灵宝 ${equippedCount}/3 · 灵石 ${state.spiritStones}`
            : `妖兽内丹 ${beastCores} · 雷蛟真元丹 ${thunderCores}`}
        </div>
      </div>

      {notice && (
        <div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md">
          {notice}
        </div>
      )}

      {subTab === "treasures" && (
        <div className="space-y-6">
          {/* Treasure Gacha Banner */}
          <div className="p-5 sm:p-6 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold">天机宝库 · 探寻先天灵宝</h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed max-w-xl">
                耗费 90 枚灵石感应古宝残韵，当前境界【{currentRealm.major}】最高可寻得「{maxDrawableTier}」器阶灵宝；随境界提升，更高器阶将陆续入池。重复灵宝将化作精粹直接提升其重数（上限 +{MAX_TREASURE_LEVEL} 重）！最多可同时佩戴 3 件灵宝护道。
              </p>
            </div>
            <button
              type="button"
              disabled={state.spiritStones < 90}
              onClick={() => setNotice(onDrawTreasure())}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              寻宝一次 (90 灵石)
            </button>
          </div>

          {/* Artifact Tier Ladder */}
          <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
            器阶：{ARTIFACT_TIER_ORDER.join(" → ")}（传说：先天灵宝 · 先天至宝 · 混沌至宝）；强化上限（重）：{ARTIFACT_TIER_ORDER.map((t) => `${t}+${ARTIFACT_TIER_REFINE_CAP[t]}`).join(" · ")}。灵宝重数上限 +{MAX_TREASURE_LEVEL} 重：温养与重复寻获升重皆不得超过 +{MAX_TREASURE_LEVEL} 重。
          </p>

          {/* Treasure List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...SPIRIT_TREASURES_CATALOG].sort(compareTreasures).map((def) => {
              const owned = (state.treasures ?? {})[def.id];
              const scale = owned ? 1 + (owned.level - 1) * 0.35 : 1;
              const atk = Math.round(def.baseAttack * scale);
              const defense = Math.round(def.baseDefense * scale);
              const hp = Math.round(def.baseHp * scale);
              const qiPct = def.qiBonusPct + (owned ? (owned.level - 1) * 2 : 0);
              const trib = def.tribulationBonus + (owned ? Math.floor((owned.level - 1) / 2) : 0);
              const upgradeStoneCost = owned ? owned.level * 65 : 0;

              return (
                <div
                  key={def.id}
                  className={`p-5 rounded-lg border flex flex-col justify-between space-y-4 ${
                    owned
                      ? owned.equipped
                        ? "bg-[#FAF7F0] dark:bg-[#191B1E] border-[#A32C24]/50 dark:border-[#C84B3C]/50"
                        : "bg-[#FAF7F0] dark:bg-[#191B1E] border-stone-900/10 dark:border-stone-100/10"
                      : "bg-[#EFEAE0]/45 dark:bg-[#191B1E]/45 border-stone-900/8 dark:border-stone-100/8 opacity-75"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${RARITY_COLOR[def.rarity]}`}>
                        {def.tier} · {def.category}
                      </span>
                      <span className="font-num text-stone-500 dark:text-stone-400">
                        {owned ? `${owned.level} 重${owned.equipped ? " · 佩戴中" : ""}` : "尚未寻获"}
                      </span>
                    </div>
                    <h4 className="text-base font-semibold">{def.name}</h4>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {def.description}
                    </p>
                    <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3] font-num pt-1">
                      攻 +{atk} · 防 +{defense} · 血 +{hp} · 吐纳 +{qiPct}% · 渡劫 +{trib}%
                    </div>
                  </div>

                  {owned && (
                    <div className="flex items-center gap-2 pt-2 border-t border-stone-900/10 dark:border-stone-100/10">
                      <button
                        type="button"
                        onClick={() => setNotice(onToggleEquipTreasure(def.id))}
                        className={`flex-1 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors ${
                          owned.equipped
                            ? "border border-stone-900/20 dark:border-stone-100/20 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                            : "bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 hover:opacity-90"
                        }`}
                      >
                        {owned.equipped ? "卸下灵宝" : "佩戴护道"}
                      </button>
                      <button
                        type="button"
                        disabled={state.spiritStones < upgradeStoneCost || owned.level >= MAX_TREASURE_LEVEL}
                        onClick={() => setNotice(onUpgradeTreasure(def.id))}
                        className="px-3.5 py-2 min-h-[38px] text-xs border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-35 font-num whitespace-nowrap"
                      >
                        {owned.level >= MAX_TREASURE_LEVEL ? `已至 +${MAX_TREASURE_LEVEL} 重极致` : `温养 (${upgradeStoneCost} 灵石)`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === "pets" && (
        <div className="space-y-6">
          {/* Summon / Tame Pet Banner */}
          <div className="p-5 sm:p-6 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold">万兽灵契 · 感应灵宠</h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed max-w-xl">
                除讨伐荒野妖兽有几率收服幼崽外，亦可用 120 灵石与 2 枚妖兽内丹在灵兽园祭出契约召唤灵宠！出战灵宠可在每回合战斗中主动施展天赋神通。
              </p>
            </div>
            <button
              type="button"
              disabled={state.spiritStones < 120 || beastCores < 2}
              onClick={() => setNotice(onSummonPet())}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 font-num"
            >
              <PawPrint className="w-3.5 h-3.5" />
              结契招兽 (120灵石 · 2内丹)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...SPIRIT_PETS_CATALOG].sort(comparePets).map((def) => {
              const owned = (state.pets ?? {})[def.id];
              const atCap = Boolean(owned && owned.level >= MAX_PET_LEVEL);
              const scale = owned ? 1 + (owned.level - 1) * 0.28 : 1;
              const petAtk = Math.round(def.baseAttack * scale);
              const petHp = Math.round(def.baseHp * scale);
              const petQi = def.qiBonusPct + (owned ? (owned.level - 1) * 2 : 0);
              const nextExp = owned ? owned.level * 100 : 100;

              return (
                <div
                  key={def.id}
                  className={`p-5 rounded-lg border flex flex-col justify-between space-y-4 ${
                    owned
                      ? owned.active
                        ? "bg-[#FAF7F0] dark:bg-[#191B1E] border-[#A32C24]/50 dark:border-[#C84B3C]/50"
                        : "bg-[#FAF7F0] dark:bg-[#191B1E] border-stone-900/10 dark:border-stone-100/10"
                      : "bg-[#EFEAE0]/45 dark:bg-[#191B1E]/45 border-stone-900/8 dark:border-stone-100/8 opacity-75"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${RARITY_COLOR[def.rarity]}`}>
                        {def.rarity} · {def.element}
                      </span>
                      <span className="font-num text-stone-500 dark:text-stone-400">
                        {owned
                          ? atCap
                            ? `${owned.level} 阶 · 已至极致${owned.active ? " · 出战中" : ""}`
                            : `${owned.level} 阶 (${owned.exp}/${nextExp})${owned.active ? " · 出战中" : ""}`
                          : "野外或灵契可获"}
                      </span>
                    </div>
                    <h4 className="text-base font-semibold">
                      {def.name}{" "}
                      <span className="text-xs font-normal text-stone-500">· {def.title}</span>
                    </h4>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {def.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#2D5A4C] dark:text-[#6EC2A3] font-num pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Swords className="w-3 h-3" />
                        神通「{def.skillName}」{petAtk} 伤
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Shield className="w-3 h-3" />
                        护主气血 +{petHp} · 吐纳 +{petQi}%
                      </span>
                    </div>
                  </div>

                  {owned && (
                    <div className="space-y-2.5 pt-2 border-t border-stone-900/10 dark:border-stone-100/10">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={owned.active}
                          onClick={() => setNotice(onSetActivePet(def.id))}
                          className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors ${
                            owned.active
                              ? "bg-[#2D5A4C]/15 text-[#2D5A4C] dark:text-[#6EC2A3] cursor-default"
                              : "bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 hover:opacity-90"
                          }`}
                        >
                          {owned.active ? "当前随行出战" : "设为出战"}
                        </button>

                        <button
                          type="button"
                          disabled={atCap || beastCores <= 0}
                          onClick={() => setNotice(onFeedPet(def.id, "core_beast"))}
                          className="px-3 py-2 min-h-[38px] text-xs border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-35 font-num"
                        >
                          喂内丹 ({beastCores})
                        </button>

                        {thunderCores > 0 && (
                          <button
                            type="button"
                            disabled={atCap}
                            onClick={() => setNotice(onFeedPet(def.id, "core_thunder"))}
                            className="px-3 py-2 min-h-[38px] text-xs border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 font-num"
                          >
                            喂雷蛟丹 ({thunderCores})
                          </button>
                        )}

                        {dewGrass > 0 && (
                          <button
                            type="button"
                            disabled={atCap}
                            onClick={() => setNotice(onFeedPet(def.id, "herb_dewgrass"))}
                            className="px-3 py-2 min-h-[38px] text-xs border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 font-num"
                          >
                            喂凝露草 ({dewGrass})
                          </button>
                        )}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        {atCap
                          ? `已至 ${MAX_PET_LEVEL} 阶极致，无需再喂灵材。`
                          : `可喂食：${ITEMS_CATALOG.core_beast.name}(+45经验)、${ITEMS_CATALOG.core_thunder.name}(+140经验)、${ITEMS_CATALOG.herb_dewgrass.name}(+15经验)`}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
