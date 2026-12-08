import React, { useState } from "react";
import {
  ALCHEMY_RECIPES,
  ARTIFACT_TIER_NAMES,
  DHARMA_GEAR_CATALOG,
  HERB_GARDENS_CATALOG,
  ITEMS_CATALOG,
  REALM_STAGES,
} from "../data/cultivationData";
import { ARTIFACT_TIER_INDEX_REFINE_CAP, GearSlot, PillQuality, PlayerState } from "../types/game";
import { DerivedStats } from "../utils/gameCalculations";
import { itemGradeLabel, pillGradeOf, pillGradeOnlyLabel } from "../utils/pillGrade";
import { herbGradeLabel } from "../utils/herbGrade";
import { FURNACE_TIERS } from "../utils/pillQuality";
import { compareGearByTier, compareItems, compareRecipes } from "../utils/listSort";
import { BagPanel } from "./BagPanel";
import {
  Backpack,
  Flame,
  Hammer,
  Leaf,
  Shield,
  ShoppingBag,
  Sparkles,
} from "lucide-react";

interface AlchemyForgePanelProps {
  state: PlayerState;
  derived: DerivedStats;
  onBrewPill: (recipeId: string) => { success: boolean; message: string };
  onUpgradeFurnace: () => string;
  onGatherHerbs: (gardenId: string) => string;
  onRefineArtifact: (oreId: "ore_black_iron" | "ore_star_sand" | "ore_meteor_iron") => {
    success: boolean;
    message: string;
  };
  onEquipGear: (gearId: string) => string;
  onUpgradeGear: (gearId: string) => string;
  onBuyGear: (gearId: string) => string;
  onBuyItem: (itemId: string) => { success: boolean; message: string };
  onSellItem: (itemId: string, qty: number) => string;
  onUseItem: (itemId: string, quality?: PillQuality) => string;
}

const SLOT_LABELS: Record<GearSlot, string> = {
  robe: "道袍仙衣",
  boots: "身法道履",
  pendant: "随身玉佩",
  crown: "神识法冠",
};

const SLOT_ORDER: GearSlot[] = ["robe", "boots", "pendant", "crown"];

export const AlchemyForgePanel: React.FC<AlchemyForgePanelProps> = ({
  state,
  derived,
  onBrewPill,
  onUpgradeFurnace,
  onGatherHerbs,
  onRefineArtifact,
  onEquipGear,
  onUpgradeGear,
  onBuyGear,
  onBuyItem,
  onSellItem,
  onUseItem,
}) => {
  const [subTab, setSubTab] = useState<"alchemy" | "forge" | "gear" | "bag" | "market">("alchemy");
  const [feedback, setFeedback] = useState<string | null>(null);
  // 炼丹炉（2026-12-07）：法器→仙器五档，灵石升级；炉子越好，成丹品质越高。
  const furnaceIndex = Math.min(
    FURNACE_TIERS.length - 1,
    Math.max(0, state.furnaceTierIndex ?? 0)
  );
  const furnace = FURNACE_TIERS[furnaceIndex];
  const nextFurnace = FURNACE_TIERS[furnaceIndex + 1] ?? null;

  const marketItemIds = [
    "herb_dewgrass",
    "herb_blood_ginseng",
    "herb_purple_flower",
    "herb_azure_vine",
    "herb_frost_orchid",
    "herb_sun_fruit",
    "herb_lingzhi",
    "herb_ghost_lotus",
    "ore_black_iron",
    "ore_star_sand",
    "ore_meteor_iron",
    "core_beast",
    "gift_tea",
  ];

  const marketGearIds = [
    "gear_linen_robe",
    "gear_cloud_boots",
    "gear_spirit_jade",
    "gear_wood_crown",
    "gear_bamboo_robe",
    "gear_wind_boots",
    "gear_herb_jade",
    "gear_sword_crown",
    "gear_fb007",
    "gear_fb009",
    "gear_fb018",
    "gear_fb021",
    "gear_fb029",
    "gear_fb039",
    "gear_fb047",
  ];

  const alchemyTargetExp = state.alchemyLevel * 100;
  const alchemyPct = Math.min(100, Math.round((state.alchemyExp / alchemyTargetExp) * 100));

  const ownedGearList = Object.values(state.gear ?? {})
    .map((owned) => ({
      owned,
      def: DHARMA_GEAR_CATALOG.find((g) => g.id === owned.gearId),
    }))
    .filter((entry): entry is { owned: NonNullable<PlayerState["gear"]>[string]; def: (typeof DHARMA_GEAR_CATALOG)[number] } =>
      Boolean(entry.def)
    )
    // 已有法装按器阶、价格从低到高。
    .sort((a, b) => compareGearByTier(a.def, b.def));

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFEAE0] dark:bg-[#191B1E] rounded-md border border-stone-900/10 dark:border-stone-100/10">
          <button
            type="button"
            onClick={() => {
              setSubTab("alchemy");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "alchemy"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            丹鼎炼丹
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("forge");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "forge"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            本命祭炼
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("gear");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "gear"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>护道法装</span>
            <span className="font-num opacity-75">({derived.equippedGearCount}/4)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("bag");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "bag"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Backpack className="w-3.5 h-3.5" />
            乾坤行囊
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("market");
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subTab === "market"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            百宝坊市
          </button>
        </div>

        <div className="text-xs text-stone-600 dark:text-stone-400 font-num">
          丹道 {state.alchemyLevel} 阶 · 成丹 +{derived.alchemySuccessBonus}%
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md text-stone-800 dark:text-stone-200">
          {feedback}
        </div>
      )}

      {subTab === "alchemy" && (
        <div className="space-y-6">
          {/* Furnace Mastery + Alchemy Success Rate Breakdown */}
          <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span>
                    炼丹炉【{furnace.name}】 · {furnace.tier} · 品质加成 +{furnace.rollBonus}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>丹道 {state.alchemyLevel} 阶</span>
                  {nextFurnace ? (
                    <button
                      type="button"
                      onClick={() => setFeedback(onUpgradeFurnace())}
                      className="px-2 py-0.5 rounded border border-[#A32C24]/40 dark:border-[#E06C5E]/40 text-[#A32C24] dark:text-[#E06C5E] font-medium hover:bg-[#A32C24]/10 dark:hover:bg-[#E06C5E]/10"
                    >
                      升鼎为【{nextFurnace.name}】 · {nextFurnace.upgradeCost} 灵石
                    </button>
                  ) : (
                    <span className="font-medium text-[#2D5A4C] dark:text-[#6EC2A3]">
                      丹鼎已至仙器极境
                    </span>
                  )}
                  {derived.isAlchemyPath && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                        丹修专精：成丹率 +20% / 一炉双丹 25% / 采药 +1 株
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  每炉丹药皆可增长丹道火候；提高丹道阶位、流派转修丹修、佩戴玉佩法装与丹道道友护炉皆可提升成丹率。成丹时按丹道阶位与丹炉品级掷出下/中/上/极品；7 品以上丹药成丹引丹雷劫，扛过方得丹，扛不过丹毁人伤。
                </p>
              </div>
              <div className="w-full md:w-64 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between text-xs font-num text-stone-600 dark:text-stone-400">
                  <span>丹道火候</span>
                  <span>
                    {state.alchemyExp} / {alchemyTargetExp}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-stone-900/10 dark:bg-stone-100/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#A32C24] dark:bg-[#C84B3C] transition-all duration-300"
                    style={{ width: `${alchemyPct}%` }}
                  />
                </div>
              </div>
            </div>

            {derived.alchemyBreakdown.length > 0 && (
              <div className="pt-3 border-t border-stone-900/8 dark:border-stone-100/8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 dark:text-stone-400">
                <span className="font-medium text-stone-800 dark:text-stone-200">成丹加成来源：</span>
                {[...derived.alchemyBreakdown]
                .sort((a, b) => a.value - b.value)
                .map((item) => (
                  <span key={item.label} className="font-num text-[#2D5A4C] dark:text-[#6EC2A3]">
                    {item.label} +{item.value}%
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Herb Gathering Gardens (灵山采药) */}
          <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <Leaf className="w-4 h-4 text-[#2D5A4C] dark:text-[#6EC2A3]" />
                  <span>灵山采药 · 灵草来源途径</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  除山野刷怪、秘境与上古遗址外，亦可直接入各境药谷采药（12秒调息{derived.isAlchemyPath ? " · 丹修额外 +1 株" : ""}）。
                </p>
              </div>
              <span className="text-xs text-stone-500 dark:text-stone-400 font-num shrink-0">
                当前灵石 {state.spiritStones}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {HERB_GARDENS_CATALOG.map((garden) => {
                const unlocked = state.realmIndex >= garden.minRealmIndex;
                const canGather = unlocked && state.spiritStones >= garden.stoneCost;
                const herbNames = garden.herbs
                  .map((h) => {
                    const it = ITEMS_CATALOG[h.itemId];
                    return it ? `${it.name}（${herbGradeLabel(it)}）` : "";
                  })
                  .filter(Boolean)
                  .join("、");
                return (
                  <div
                    key={garden.id}
                    className={`p-4 rounded-md border flex flex-col justify-between gap-3 ${
                      unlocked
                        ? "bg-[#EFEAE0]/45 dark:bg-[#111214]/45 border-stone-900/10 dark:border-stone-100/10"
                        : "bg-[#EFEAE0]/25 dark:bg-[#111214]/25 border-stone-900/8 dark:border-stone-100/8 opacity-70"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-sm">{garden.name}</span>
                        <span
                          className={
                            unlocked
                              ? "text-[#2D5A4C] dark:text-[#6EC2A3]"
                              : "text-[#A32C24] dark:text-[#E06C5E]"
                          }
                        >
                          {garden.regionLabel}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        {garden.description}
                      </p>
                      <div className="text-[11px] text-[#2D5A4C] dark:text-[#6EC2A3]">
                        产药：{herbNames}（每次 <span className="font-num">{garden.yieldMin}~{garden.yieldMax}</span> 株）
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canGather}
                      onClick={() => setFeedback(onGatherHerbs(garden.id))}
                      className="w-full py-2 min-h-[36px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 whitespace-nowrap"
                    >
                      {unlocked
                        ? `入谷采药（${garden.stoneCost} 灵石）`
                        : `${garden.regionLabel}解锁`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2-Column Recipe Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...ALCHEMY_RECIPES].sort(compareRecipes).map((recipe) => {
              const rate = Math.min(98, recipe.baseSuccessRate + derived.alchemySuccessBonus);
              const pillItem = ITEMS_CATALOG[recipe.pillId];
              const pillGrade = pillGradeOf(pillItem ?? recipe);
              const missingIngredients = recipe.ingredients.filter(
                (ing) => (state.inventory[ing.itemId] ?? 0) < ing.count
              );
              const hasEnoughMaterials = missingIngredients.length === 0;
              const hasStones = state.spiritStones >= recipe.spiritStoneCost;
              const levelOk = state.alchemyLevel >= recipe.minAlchemyLevel;
              // 丹方按境界分段解锁：丹药品阶须 ≤ 玩家境界档（与 handleBrewPill 同口径）。
              const tierOk = pillGrade <= derived.currentRealm.tier;
              const needMajor = REALM_STAGES.find((s) => s.tier === pillGrade)?.major;
              const canBrew = hasEnoughMaterials && hasStones && levelOk && tierOk;

              return (
                <div
                  key={recipe.id}
                  className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                        {pillGradeOnlyLabel(pillItem ?? recipe)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>需丹道 {recipe.minAlchemyLevel} 阶</span>
                      {!tierOk && needMajor && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                            需境界 {needMajor}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-num">成丹率 {rate}%</span>
                      {pillGrade >= 7 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                            丹成引雷劫
                          </span>
                        </>
                      )}
                      {ITEMS_CATALOG[recipe.pillId]?.tribulationBoost ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#2D5A4C] dark:text-[#6EC2A3] font-medium font-num">
                            护劫 +{ITEMS_CATALOG[recipe.pillId].tribulationBoost}%
                          </span>
                        </>
                      ) : null}
                    </div>
                    <h4 className="text-base font-semibold">{recipe.name}</h4>
                    <p className="text-xs text-stone-600 dark:text-stone-400">{recipe.description}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs pt-1">
                      {recipe.ingredients.map((ing) => {
                        const owned = state.inventory[ing.itemId] ?? 0;
                        const item = ITEMS_CATALOG[ing.itemId];
                        return (
                          <span
                            key={ing.itemId}
                            className={`font-num ${
                              owned >= ing.count
                                ? "text-stone-700 dark:text-stone-300"
                                : "text-[#A32C24] dark:text-[#E06C5E]"
                            }`}
                          >
                            {item?.name}
                            {item?.category === "herb" ? `（${herbGradeLabel(item)}）` : ""} {owned}/{ing.count}
                          </span>
                        );
                      })}
                      <span
                        className={`font-num ${
                          hasStones
                            ? "text-stone-700 dark:text-stone-300"
                            : "text-[#A32C24] dark:text-[#E06C5E]"
                        }`}
                      >
                        灵石 {recipe.spiritStoneCost}
                      </span>
                    </div>

                    {missingIngredients.length > 0 && (
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 space-y-0.5 pt-1">
                        {missingIngredients.slice(0, 2).map((ing) => {
                          const item = ITEMS_CATALOG[ing.itemId];
                          return item?.sourceHint ? (
                            <div key={ing.itemId}>
                              缺【{item.name}】：{item.sourceHint}
                            </div>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!canBrew}
                    onClick={() => {
                      const res = onBrewPill(recipe.id);
                      setFeedback(res.message);
                    }}
                    className="w-full py-2.5 min-h-[40px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
                  >
                    开炉炼制
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === "forge" && (
        <div className="space-y-5">
          <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-stone-500 dark:text-stone-400 font-num">
                {ARTIFACT_TIER_NAMES[state.artifact.tierIndex]} · {state.artifact.level} 重灵纹 ·{" "}
                {state.artifact.type} · 本阶强化上限 +{ARTIFACT_TIER_INDEX_REFINE_CAP[state.artifact.tierIndex] ?? 12} 重
              </div>
              <h3 className="font-calligraphy text-3xl mt-0.5">{state.artifact.name}</h3>
            </div>

            <dl className="grid grid-cols-3 gap-6 text-xs shrink-0">
              <div>
                <dt className="text-stone-500 dark:text-stone-400">攻伐加成</dt>
                <dd className="font-num font-semibold text-base mt-0.5">
                  +{state.artifact.attackBonus}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500 dark:text-stone-400">护体防御</dt>
                <dd className="font-num font-semibold text-base mt-0.5">
                  +{state.artifact.defenseBonus}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500 dark:text-stone-400">护劫增幅</dt>
                <dd className="font-num font-semibold text-base mt-0.5">
                  +{state.artifact.tribulationWard}%
                </dd>
              </div>
            </dl>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                oreId: "ore_black_iron" as const,
                title: "玄铁淬锋 · 基础祭炼",
                costStones: 30,
                desc: "以玄铁精金融入剑胎，稳步提升本命法宝攻伐与护体之力。",
                gain: "法宝重数 +1，攻 +12，防 +6",
              },
              {
                oreId: "ore_star_sand" as const,
                title: "星辰点灵 · 中阶凝纹",
                costStones: 80,
                desc: "引天外星辰砂刻画聚灵法阵，强化法宝灵性与渡劫护主能力。",
                gain: "法宝重数 +2，攻 +28，防 +14，护劫 +2%",
              },
              {
                oreId: "ore_meteor_iron" as const,
                title: "太乙重铸 · 品阶飞跃",
                costStones: 180,
                desc: "以太乙陨铁重塑本命法宝根基，有望将其推升至更高法宝品阶！",
                gain: "法宝品阶晋升（最高仙器），攻 +65，防 +35，护劫 +4%",
              },
            ].map((plan) => {
              const ownedOre = state.inventory[plan.oreId] ?? 0;
              const oreInfo = ITEMS_CATALOG[plan.oreId];
              // 审计 2-中-6：精炼按钮按品阶上限禁用（与 handleRefineArtifact 同口径）——
              // 非晋升精炼重数 +1/+2 不得超过本阶上限；陨铁在仙器阶同样受 +12 重上限约束，
              // 低品阶时陨铁晋升品阶不受本阶上限阻拦（重数以新品阶上限为限）。
              const cap = ARTIFACT_TIER_INDEX_REFINE_CAP[state.artifact.tierIndex] ?? 12;
              const lvlGain = plan.oreId === "ore_black_iron" ? 1 : plan.oreId === "ore_star_sand" ? 2 : 3;
              const isTierUpOre = plan.oreId === "ore_meteor_iron";
              const atTopTier = state.artifact.tierIndex >= ARTIFACT_TIER_NAMES.length - 1;
              const capped = isTierUpOre
                ? atTopTier && state.artifact.level + lvlGain > cap
                : state.artifact.level + lvlGain > cap;
              const canForge = ownedOre >= 1 && state.spiritStones >= plan.costStones && !capped;
              return (
                <div
                  key={plan.oreId}
                  className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-semibold">{plan.title}</h4>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {plan.desc}
                    </p>
                    <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3]">{plan.gain}</div>
                    <div className="text-xs text-stone-500 dark:text-stone-400 font-num pt-1">
                      消耗：{oreInfo.name} ({ownedOre}/1) · 灵石 {plan.costStones}
                    </div>
                    {capped && (
                      <div className="text-xs text-[#A32C24] dark:text-[#E06C5E]">
                        已至本阶 +{cap} 重上限
                        {atTopTier ? "（仙器极致）" : "，请以太乙陨铁重铸晋升品阶"}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!canForge}
                    onClick={() => {
                      const res = onRefineArtifact(plan.oreId);
                      setFeedback(res.message);
                    }}
                    className="w-full py-2.5 min-h-[40px] text-xs font-medium bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-md hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    引火祭炼
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === "gear" && (
        <div className="space-y-6">
          {/* Equipped 4-Slot Overview */}
          <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-900/10 dark:border-stone-100/10">
              <div>
                <h3 className="text-sm font-semibold">护道法装 · 四象穿戴</h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  可同时穿戴道袍、道履、玉佩、法冠各一件；经上古遗址发掘或百宝坊市购入，并以玄铁精金精炼升重。
                </p>
              </div>
              <div className="text-xs font-num text-[#2D5A4C] dark:text-[#6EC2A3] shrink-0">
                攻 +{derived.gearStats.attack} · 防 +{derived.gearStats.defense} · 血 +
                {derived.gearStats.hp}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {SLOT_ORDER.map((slot) => {
                const eq = derived.equippedGearBySlot[slot];
                return (
                  <div
                    key={slot}
                    className="p-3.5 rounded-md border border-stone-900/10 dark:border-stone-100/10 bg-[#EFEAE0]/50 dark:bg-[#111214]/50 space-y-1"
                  >
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">
                      {SLOT_LABELS[slot]}
                    </div>
                    {eq ? (
                      <>
                        <div className="text-sm font-semibold truncate">{eq.name}</div>
                        <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3] font-num">
                          {eq.tier} · {eq.level} 重
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-stone-400 py-1">空置未佩</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Owned Dharma Gear List */}
          {ownedGearList.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg">
              行囊尚未收录任何护道法装，可往【百宝坊市】选购，或深入【上古遗址】开启主殿宝库。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ownedGearList.map(({ owned, def }) => {
                const scale = 1 + (owned.level - 1) * 0.25;
                const refineCostStones = owned.level * 45;
                const needOreId = owned.level >= 5 ? "ore_star_sand" : "ore_black_iron";
                const needOre = ITEMS_CATALOG[needOreId];
                const ownedOre = state.inventory[needOreId] ?? 0;
                const canRefine =
                  owned.level < 10 &&
                  ownedOre >= 1 &&
                  state.spiritStones >= refineCostStones;

                return (
                  <div
                    key={def.id}
                    className={`p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border rounded-lg flex flex-col justify-between space-y-4 ${
                      owned.equipped
                        ? "border-[#2D5A4C]/50 dark:border-[#6EC2A3]/50"
                        : "border-stone-900/10 dark:border-stone-100/10"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                          {SLOT_LABELS[def.slot]} · {def.tier}
                        </span>
                        <span className="font-num text-stone-500 dark:text-stone-400">
                          {owned.level} 重 {owned.equipped ? "· 已穿戴" : ""}
                        </span>
                      </div>
                      <h4 className="text-base font-semibold">{def.name}</h4>
                      <p className="text-xs text-stone-600 dark:text-stone-400">{def.description}</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-num text-[#2D5A4C] dark:text-[#6EC2A3]">
                        {def.baseAttack > 0 && <span>攻 +{Math.round(def.baseAttack * scale)}</span>}
                        {def.baseDefense > 0 && (
                          <span>防 +{Math.round(def.baseDefense * scale)}</span>
                        )}
                        {def.baseHp > 0 && <span>血 +{Math.round(def.baseHp * scale)}</span>}
                        {def.qiBonusPct > 0 && (
                          <span>吐纳 +{def.qiBonusPct + (owned.level - 1) * 2}%</span>
                        )}
                        {def.critBonusPct > 0 && (
                          <span>
                            会心 +{def.critBonusPct + Math.floor((owned.level - 1) / 2)}%
                          </span>
                        )}
                        {def.alchemyBonus > 0 && (
                          <span>成丹 +{def.alchemyBonus + (owned.level - 1)}%</span>
                        )}
                        {def.stoneBonusPct > 0 && (
                          <span>灵石 +{def.stoneBonusPct + (owned.level - 1) * 2}%</span>
                        )}
                        {def.tribulationBonus > 0 && (
                          <span>
                            护劫 +{def.tribulationBonus + Math.floor((owned.level - 1) / 2)}%
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-stone-900/10 dark:border-stone-100/10">
                      <button
                        type="button"
                        onClick={() => setFeedback(onEquipGear(def.id))}
                        className={`flex-1 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          owned.equipped
                            ? "border border-stone-900/20 dark:border-stone-100/20 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                            : "bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 hover:opacity-90"
                        }`}
                      >
                        {owned.equipped ? "卸下法装" : "穿戴护道"}
                      </button>
                      <button
                        type="button"
                        disabled={!canRefine}
                        onClick={() => setFeedback(onUpgradeGear(def.id))}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {owned.level >= 10
                          ? "已至十重"
                          : `精炼 (${needOre.name}·${refineCostStones}灵石)`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === "bag" && (
        <BagPanel
          state={state}
          onUseItem={onUseItem}
        />
      )}

      {subTab === "market" && (
        <div className="space-y-6">
          {/* Herbs, Ores & Sundries */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold border-b border-stone-900/10 dark:border-stone-100/10 pb-2.5">
              百草灵材 · 矿石杂货
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[...marketItemIds]
                .sort((a, b) => compareItems(ITEMS_CATALOG[a], ITEMS_CATALOG[b]))
                .map((id) => {
                const item = ITEMS_CATALOG[id];
                if (!item) return null;
                const owned = state.inventory[id] ?? 0;
                const canAfford = state.spiritStones >= item.price;
                const sellPrice = Math.max(5, Math.floor(item.price * 0.6));
                return (
                  <div
                    key={id}
                    className="p-4 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span>{itemGradeLabel(item)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-num">持有 {owned}</span>
                      </div>
                      <div className="text-sm font-semibold">{item.name}</div>
                      <p className="text-xs text-stone-600 dark:text-stone-400">{item.description}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {owned > 0 && (
                        <button
                          type="button"
                          onClick={() => setFeedback(onSellItem(id, 1))}
                          className="px-3 py-2 min-h-[38px] text-xs font-medium text-[#2D5A4C] dark:text-[#6EC2A3] border border-[#2D5A4C]/30 dark:border-[#6EC2A3]/30 rounded-md hover:bg-[#2D5A4C]/10 font-num whitespace-nowrap"
                        >
                          售 +{sellPrice}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canAfford}
                        // 审计 4-中-12：反馈文案一律取 handler 返回结果——旧实现先调
                        // 返回 void 的 onBuyItem 再硬编码“购买成功”，灵石不足静默
                        // 失败时仍显示成功（假成功文案）。
                        onClick={() => setFeedback(onBuyItem(id).message)}
                        className="px-3.5 py-2 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-35 disabled:cursor-not-allowed font-num whitespace-nowrap"
                      >
                        {item.price} 灵石购入
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Market Dharma Gear */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold border-b border-stone-900/10 dark:border-stone-100/10 pb-2.5">
              仙坊器阁 · 护道法装
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[...marketGearIds]
                .sort((a, b) => {
                  const ga = DHARMA_GEAR_CATALOG.find((g) => g.id === a);
                  const gb = DHARMA_GEAR_CATALOG.find((g) => g.id === b);
                  return ga && gb ? compareGearByTier(ga, gb) : 0;
                })
                .map((gid) => {
                const gear = DHARMA_GEAR_CATALOG.find((g) => g.id === gid);
                if (!gear) return null;
                const alreadyOwned = Boolean(state.gear?.[gid]);
                const canAfford = state.spiritStones >= gear.price;
                return (
                  <div
                    key={gid}
                    className="p-4 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span>{SLOT_LABELS[gear.slot]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#A32C24] dark:text-[#E06C5E]">{gear.tier}</span>
                        {alreadyOwned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#2D5A4C] dark:text-[#6EC2A3]">已持有</span>
                          </>
                        )}
                      </div>
                      <div className="text-sm font-semibold">{gear.name}</div>
                      <p className="text-xs text-stone-600 dark:text-stone-400">{gear.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => setFeedback(onBuyGear(gid))}
                      className="px-3.5 py-2 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-35 disabled:cursor-not-allowed font-num whitespace-nowrap shrink-0"
                    >
                      {alreadyOwned ? `${gear.price} 灵石重铸升重` : `${gear.price} 灵石购入`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {Object.entries(state.inventory).some(([, count]) => count > 0) && (
            <div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-3">
              <div className="flex items-center justify-between border-b border-stone-900/10 dark:border-stone-100/10 pb-2.5">
                <h3 className="text-sm font-semibold">坊市典当 · 余材变现</h3>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  按坊市六折回收灵石
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.entries(state.inventory)
                  .filter(([id, count]) => count > 0 && Boolean(ITEMS_CATALOG[id]))
                  .sort(([idA], [idB]) => compareItems(ITEMS_CATALOG[idA], ITEMS_CATALOG[idB]))
                  .map(([id, count]) => {
                    const item = ITEMS_CATALOG[id];
                    const unitPrice = Math.max(5, Math.floor(item.price * 0.6));
                    return (
                      <div
                        key={id}
                        className="p-3 bg-[#EFEAE0]/60 dark:bg-[#111214]/60 border border-stone-900/10 dark:border-stone-100/10 rounded-md flex items-center justify-between gap-3"
                      >
                        <div className="text-xs">
                          <span className="font-semibold text-sm">{item.name}</span>{" "}
                          <span className="text-stone-500 font-num">x{count}</span>
                          <div className="text-stone-500 dark:text-stone-400 font-num mt-0.5">
                            单价 {unitPrice} 灵石
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setFeedback(onSellItem(id, 1))}
                            className="px-2.5 py-1.5 text-xs border border-stone-900/20 dark:border-stone-100/20 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                          >
                            售1
                          </button>
                          {count > 1 && (
                            <button
                              type="button"
                              onClick={() => setFeedback(onSellItem(id, count))}
                              className="px-2.5 py-1.5 text-xs bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-sm hover:opacity-90 font-num"
                            >
                              全售 +{unitPrice * count}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
