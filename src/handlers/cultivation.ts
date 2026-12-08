// 修行主线：奇遇结算、打坐、服食、灵根/流派、洞府、经脉、占卜。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  CULTIVATION_PATHS,
  FORTUNE_OMENS,
  ITEMS_CATALOG,
  MAIN_STORY_NODES,
  MERIDIANS_CATALOG,
  REALM_STAGES,
  SPIRIT_PETS_CATALOG,
  generateDynamicCompanion,
  rollSpiritRoot,
} from "../data/cultivationData";
import {
  ActiveEncounter,
  CultivationPathId,
  EncounterChoice,
  PlayerState,
  SpiritRoot,
} from "../types/game";
import {
  CAVE_ARRAY_BONUS_CAP,
  capCultivationToRealm,
  computeDerivedStats,
  cultivationPillCooldownMs,
  isLifespanExhausted,
  meditationSecondsCultivation,
  PILL_TOXICITY_BLOCK_THRESHOLD,
  realmScaledCultivation,
} from "../utils/gameCalculations";
import { pillGradeOf } from "../utils/pillGrade";
import {
  QUALITY_ORDER,
  effectivePillQualityCounts,
  qualityEffectMultiplier,
  qualityToxicityMultiplier,
  takePillQuality,
} from "../utils/pillQuality";
import type { PillQuality } from "../types/game";
import { MAX_PET_LEVEL } from "../types/game";
import { withChronicle } from "../utils/chronicle";
import { inkAudio } from "../utils/sound";
import type { HandlerCtx } from "./types";

/** 奇遇冷却 90 秒（与 ArenaExplore 的 UI 按钮禁用同一口径；handler 侧设防，见 6-中-7）。 */
export const ENCOUNTER_COOLDOWN_MS = 90_000;

export const handleResolveEncounter = (ctx: HandlerCtx, 
  encounter: ActiveEncounter,
  choice: EncounterChoice
): string => {
  inkAudio.playChime(659.25, 0.22);
  const now = Date.now();
  // 审计 6-中-7：奇遇 90 秒冷却 handler 内设防（UI 按钮禁用只是第一道防线）。
  const encounterWaitMs = ENCOUNTER_COOLDOWN_MS - (now - (ctx.state.lastEncounterAt ?? 0));
  if (encounterWaitMs > 0) {
    return `奇遇余韵未散，请于 ${Math.ceil(encounterWaitMs / 1000)} 秒后再行寻访。`;
  }
  let itemNote = "";
  let rewardItemId: string | null = null;
  // 审计 3-M4：奖励备注须在 updater 外由快照算出（同 3-H2 根因）——旧实现把
  // itemNote 写在 updater 内再同步返回，React 19 下“获得【…】/结识道友”
  // 的备注恒丢失。亲和分支的随机判定也在 updater 外一次定案，updater 内
  // 只按定案执行，不再掷骰（数值与概率口径未动）。
  if (choice.rewardType !== "none" && choice.rewardName) {
    const matched = Object.values(ITEMS_CATALOG).find((i) => i.name === choice.rewardName);
    if (matched) {
      rewardItemId = matched.id;
      itemNote = `，获得【${matched.name}】`;
    } else if (choice.rewardType === "herb") {
      rewardItemId = "herb_dewgrass";
      itemNote = "，获得【凝露草】";
    } else if (choice.rewardType === "ore") {
      rewardItemId = "ore_black_iron";
      itemNote = "，获得【玄铁精金】";
    } else if (choice.rewardType === "pill") {
      rewardItemId = "pill_gather_qi";
      itemNote = "，获得【聚气丹】";
    }
  }

  type AffinityPlan =
    | {
        kind: "create";
        created: ReturnType<typeof generateDynamicCompanion>;
      }
    | { kind: "boost"; companionId: string; canAdvance: boolean }
    | null;
  let affinityPlan: AffinityPlan = null;
  if (choice.rewardType === "affinity") {
    const profiles = ctx.state.companionProfiles ?? {};
    const keys = Object.keys(ctx.state.companions);
    if (Object.keys(profiles).length < 12 && (keys.length === 0 || Math.random() < 0.6)) {
      const existingNames = new Set(Object.values(profiles).map((c) => c.name));
      const created = generateDynamicCompanion(ctx.state.realmIndex, encounter.region, existingNames);
      affinityPlan = { kind: "create", created };
      itemNote = `，并结识新道友【${created.profile.name}】`;
    } else if (keys.length > 0) {
      const randKey = keys[Math.floor(Math.random() * keys.length)];
      const target = ctx.state.companions[randKey];
      const canAdvance =
        (target?.realmIndex ?? 0) < Math.min(REALM_STAGES.length - 1, ctx.state.realmIndex + 1) &&
        Math.random() < 0.5;
      affinityPlan = { kind: "boost", companionId: randKey, canAdvance };
      const compName = profiles[randKey]?.name ?? "道友";
      itemNote = `，与【${compName}】羁绊 +12${canAdvance ? "（对方亦趁势破境）" : ""}`;
    }
  }

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const nextInventory = { ...prev.inventory };

    if (rewardItemId) {
      nextInventory[rewardItemId] = (nextInventory[rewardItemId] ?? 0) + 1;
    }

    let nextProfiles = { ...(prev.companionProfiles ?? {}) };
    const nextCompanions = { ...prev.companions };
    if (affinityPlan?.kind === "create") {
      const created = affinityPlan.created;
      nextProfiles = { ...nextProfiles, [created.profile.id]: created.profile };
      nextCompanions[created.profile.id] = {
        companionId: created.profile.id,
        affinity: 26,
        realmIndex: created.initialRealmIndex,
        isDaoPartner: false,
        lastMood: "投契",
        history: [
          {
            role: "companion" as const,
            text: `于【${encounter.region}】萍水相逢，与道友一见如故，他日江湖再会！`,
          },
        ],
      };
    } else if (affinityPlan?.kind === "boost") {
      const target = nextCompanions[affinityPlan.companionId];
      if (target) {
        nextCompanions[affinityPlan.companionId] = {
          ...target,
          affinity: target.affinity + 12,
          realmIndex: affinityPlan.canAdvance ? (target.realmIndex ?? 0) + 1 : target.realmIndex ?? 0,
        };
      }
    }

    // 第 7 步：奇遇修为按“自身打坐 N 秒”等值发放，N 由原固定值在 40–3200 区间内插值到 15–45 秒
    // （低境界奇遇约 15 秒打坐量，高境界约 45 秒；90 秒一触发约合 0.17–0.5 倍打坐速率，
    // 按旧固定值发放会是印钞点）；负值（惩罚）同样按等值缩放。
    const encounterSeconds = Math.min(
      45,
      Math.max(15, Math.round(15 + ((Math.abs(choice.cultivationDelta) - 40) / (3200 - 40)) * 30))
    );
    const scaledCultivationDelta =
      Math.sign(choice.cultivationDelta) *
      meditationSecondsCultivation(d.qiPerSecond, encounterSeconds);

    const updated: PlayerState = {
      ...prev,
      // 审计 1-M1/2-中-4/6-低-17：奇遇修为同样过 1.25× 境界上限（负值惩罚仍以 0 为下限）。
      cultivation: capCultivationToRealm(
        Math.max(0, prev.cultivation + scaledCultivationDelta),
        d.currentRealm.requiredCultivation
      ),
      spiritStones: Math.max(0, prev.spiritStones + choice.spiritStonesDelta),
      hp: Math.max(10, Math.min(d.effectiveMaxHp, prev.hp + choice.hpDelta)),
      insight: Math.max(1, prev.insight + choice.insightDelta),
      karma: prev.karma + choice.karmaDelta,
      inventory: nextInventory,
      companionProfiles: nextProfiles,
      companions: nextCompanions,
      // 第 5 步：奇遇 90 秒冷却（复用占卜 lastDivinationAt 的同款时间戳机制），
      // 一次性奇遇（encounter.once）记入 seenEncounters，抽取池不再抽到。
      lastEncounterAt: now,
      seenEncounters: encounter.once
        ? Array.from(new Set([...(prev.seenEncounters ?? []), encounter.title]))
        : prev.seenEncounters,
    };

    const logLine = `【${encounter.title}】天命「${choice.label}」：${choice.outcomeText}${itemNote}`;
    return withChronicle(updated, "奇遇", logLine, 1);
  });

  return `${choice.outcomeText}${itemNote}`;
};

/** 手动引灵吐纳冷却（审计 1-M4 / 1-M6）：10 秒一次，且与 tick 同走修为上限。 */
export const MANUAL_MEDITATE_COOLDOWN_MS = 10_000;

export const handleManualMeditate = (ctx: HandlerCtx): string => {
  // 1-M4：挂机与打坐互斥——挂机中手动吐纳会绕过互斥拿双份收益，直接拒绝。
  if (ctx.state.autoHunt) return "挂机历练中无法手动吐纳，请先停止挂机。";
  // 1-M3：寿元已尽时冻结一切修为来源。
  if (isLifespanExhausted(ctx.state, ctx.derived.isInfiniteLifespan)) {
    return "寿元已尽，法力枯竭，需先服丹续命或兵解转世。";
  }
  // 1-M6：手动打坐无冷却可连点刷——10 秒一次，杜绝连点倍率。
  const now = Date.now();
  const waitMs = MANUAL_MEDITATE_COOLDOWN_MS - (now - (ctx.state.lastManualMeditateAt ?? 0));
  if (waitMs > 0) {
    return `气息未匀，请于 ${Math.ceil(waitMs / 1000)} 秒后再行引灵吐纳。`;
  }
  inkAudio.playChime(440, 0.18, 0.04);
  const gain = Math.round(ctx.derived.qiPerSecond * 4);
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const cap = d.currentRealm.requiredCultivation * 1.25;
    return {
      ...prev,
      cultivation: Math.min(cap, prev.cultivation + gain),
      lastManualMeditateAt: now,
    };
  });
  return `引灵吐纳，修为 +${gain}。`;
};

export const handleUpgradeCaveArray = (ctx: HandlerCtx, ): string => {
  const cost = ctx.derived.caveArrayUpgradeCost;
  // 第 7 步：聚灵阵加成已达上限时不再升级（避免花灵石买 0 加成）。
  const curBonus = Math.min(
    CAVE_ARRAY_BONUS_CAP,
    ((ctx.state.caveArrayLevel ?? 1) - 1) * 0.15 * ctx.derived.pathDef.caveArrayMult
  );
  if (curBonus >= CAVE_ARRAY_BONUS_CAP) {
    return `洞府聚灵阵已达灵脉承载上限（吐纳 +${Math.round(CAVE_ARRAY_BONUS_CAP * 100)}%），无需再布阵眼。`;
  }
  if (ctx.state.spiritStones < cost) return `灵石不足 ${cost} 枚。`;
  const nextLvl = (ctx.state.caveArrayLevel ?? 1) + 1;
  const nextBonusPct = Math.round(
    Math.min(CAVE_ARRAY_BONUS_CAP, (nextLvl - 1) * 0.15 * ctx.derived.pathDef.caveArrayMult) * 100
  );
  const msg = `耗费 ${cost} 灵石重布灵脉阵眼，洞府聚灵阵升至 ${nextLvl} 阶（吐纳 +${nextBonusPct}%）！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - cost,
        caveArrayLevel: (prev.caveArrayLevel ?? 1) + 1,
      },
      "修行",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

const SPIRIT_ROOT_RARITY_ORDER: SpiritRoot["rarity"][] = [
  "凡品",
  "灵品",
  "宝品",
  "地品",
  "天品",
  "仙品",
];

/** 洗髓丹升档目标加成：目标品级池内灵根三项加成的平均值，四舍五入（自创口径，见任务【8】）。
    灵品仅青元三灵根 (1.35/5/4)；宝品赤金双与沧溟青木均值 (1.78/9/7)；地品仅天一庚金 (2.35/12/12)；
    天品九霄紫雷与太虚混沌仙胎均值 (3.35/20/22)；仙品仅新条混沌道胎 (4.2/26/30)。 */
const ROOT_TIER_UP_AVERAGES: Record<
  SpiritRoot["rarity"],
  { qiMultiplier: number; tribulationBonus: number; insightBonus: number }
> = {
  "凡品": { qiMultiplier: 1.0, tribulationBonus: 2, insightBonus: 0 },
  "灵品": { qiMultiplier: 1.35, tribulationBonus: 5, insightBonus: 4 },
  "宝品": { qiMultiplier: 1.78, tribulationBonus: 9, insightBonus: 7 },
  "地品": { qiMultiplier: 2.35, tribulationBonus: 12, insightBonus: 12 },
  "天品": { qiMultiplier: 3.35, tribulationBonus: 20, insightBonus: 22 },
  "仙品": { qiMultiplier: 4.2, tribulationBonus: 26, insightBonus: 30 },
};

/** 造化类丹药随机效果池（四项）：悟性 / 寿元 / 气血上限 / 修为。 */
const CREATION_EFFECTS = ["insight", "lifespan", "maxHp", "cultivation"] as const;

export const handleUseItem = (
  ctx: HandlerCtx,
  itemId: string,
  quality?: PillQuality
): string => {
  const item = ITEMS_CATALOG[itemId];
  if (!item || (ctx.state.inventory[itemId] ?? 0) <= 0) return "行囊中已无此物。";

  // 九转还魂丹只在寿元耗尽时由坐化弹窗服下，平时服食无益（且终身仅 3 颗，不可浪费）。
  if (item.revivePill) {
    return "【九转还魂丹】唯有寿元耗尽、坐化之际方可服下，平时服食无益。";
  }

  const now = Date.now();
  const state = ctx.state;
  const usedCount = (state.pillUseCounts ?? {})[itemId] ?? 0;
  if (item.lifetimeLimit && usedCount >= item.lifetimeLimit) {
    return `此丹一生仅可服用${item.lifetimeLimit}颗。`;
  }
  if (item.rootTierUp && state.spiritRoot.rarity === "仙品") {
    return "灵根已至仙品，无可再升。";
  }
  const activePetEntry = item.petLevelUp
    ? Object.values(state.pets ?? {}).find((p) => p.active)
    : undefined;
  if (item.petLevelUp && !activePetEntry) {
    return "需先有出战灵宠，方可服下化形丹。";
  }
  // 审计 6-高-2 / 3-L4：灵宠阶数封顶 9 阶，已到顶时不消耗丹药。
  if (item.petLevelUp && activePetEntry && activePetEntry.level >= MAX_PET_LEVEL) {
    return `出战灵宠已至 ${MAX_PET_LEVEL} 阶极致，化形丹无从再化。`;
  }
  // 根骨气血上限 +30% 已满时：塑骨/淬骨拒绝服用不消耗；洗髓丹仍做灵根提升、跳过气血部分。
  const curBonusHp = Math.min(30, state.bonusMaxHpPct ?? 0);
  const hpPctGain = item.bonusMaxHpPct ?? 0;
  if (hpPctGain > 0 && !item.rootTierUp && curBonusHp >= 30) {
    return "根骨已至上限，此丹再服无益。";
  }

  // 品质结算（2026-12-07）：服用的这颗丹按其品质结算效果与丹毒；未指定品质时取持有最低品质。
  // 非丹药（灵芝）无品质，倍率恒为 1。品质效果倍率 ×0.8/1.0/1.3/1.8，丹毒倍率 ×1.5/1.0/0.5/0。
  const useQuality: PillQuality | undefined =
    item.category === "pill"
      ? quality ??
        QUALITY_ORDER.find(
          (q) =>
            effectivePillQualityCounts(state.inventory, state.pillQualityCounts, itemId)[q] > 0
        ) ??
        "中品"
      : undefined;
  const qMult = useQuality ? qualityEffectMultiplier(useQuality) : 1;
  const toxMult = useQuality ? qualityToxicityMultiplier(useQuality) : 1;
  const scaledToxicity = Math.round((item.toxicity ?? 0) * toxMult);

  // 审计 2-高-1b：丹毒 ≥200 时禁止服丹，直至自然衰减（-1/分钟）到 200 以下；
  // 解毒类丹药（负丹毒）是泄压阀，不拦截；灵草等非丹药亦不拦截。
  if (
    item.category === "pill" &&
    scaledToxicity >= 0 &&
    (state.pillToxicity ?? 0) >= PILL_TOXICITY_BLOCK_THRESHOLD
  ) {
    return "丹毒已满（200），经脉壅塞难承药力，暂不可服丹；待丹毒自然衰减至 200 以下，或服解毒类丹药化解后，再行服食。";
  }

  // 审计 2-高-1a：修为丹共用服丹冷却——游戏无日周期，用实时冷却替代表格“每日 1–3 颗”
  // （报告口径每颗 10–30 分钟，按品阶 10–26 分钟）；换丹轮服不能绕过。
  const isCultivationPill =
    item.category === "pill" && ((item.cultivationPct ?? 0) > 0 || (item.creationRolls ?? 0) > 0);
  const usePillGrade = item.category === "pill" ? pillGradeOf(item) : 1;
  if (isCultivationPill) {
    const cooldownMs = cultivationPillCooldownMs(usePillGrade);
    const waitMs = cooldownMs - (now - (state.lastCultivationPillAt ?? 0));
    if (waitMs > 0) {
      return `药力尚在炼化，修为丹需 ${Math.ceil(waitMs / 60000)} 分钟后方可再服（${usePillGrade}品丹冷却 ${cooldownMs / 60000} 分钟）。`;
    }
  }

  // 毒丹（化功散/断肠丹）：不服食，行囊中使用即“涂毒备战”，下一场刷怪战斗带毒；
  // 新毒替换旧毒（单槽，与战斗增益同口径）。断肠毒按品质缩放（下 4%/中 5%/上 6.5%/极 9%），封印为二元效果不缩放。
  const armedPoison = item.poisonKind
    ? {
        kind: item.poisonKind,
        ...(item.poisonKind === "dot"
          ? { dotPct: Math.max(1, Math.round((item.poisonDotPct ?? 5) * qMult * 10) / 10) }
          : {}),
        label: item.name,
      }
    : undefined;

  const mult = (1 + ctx.derived.pillEffectBonusPct / 100) * qMult;
  // 第 7 步：丹药修为 = 当前阶 required × cultivationPct（旧固定 cultivationGain 不再用于结算）。
  let cultAdd = Math.round(
    realmScaledCultivation(ctx.derived.currentRealm.requiredCultivation, item.cultivationPct ?? 0) *
      mult
  );
  const hpAdd = Math.round(
    ((item.hpRestorePct ?? 0) * ctx.derived.effectiveMaxHp + (item.hpRestore ?? 0)) * mult
  );
  let insightAdd = Math.round((item.insightBoost ?? 0) * qMult);
  let lifespanAdd = Math.round(
    (item.lifespanBoost ?? (itemId === "herb_lingzhi" ? 25 : 0)) * qMult
  );
  let bonusHpGain = 0;
  let creationNote = "";
  // 造化类丹药（自创口径：表格“随机一项属性+30”按四项折算；“小概率领悟神通”无神通系统，未落地）：
  // 从四项效果池里取 creationRolls 项不同效果（造化丹 1 项，玄天造化丹 2 项），固定数值亦按品质缩放。
  const creationRolls = item.creationRolls ?? 0;
  if (creationRolls > 0) {
    const pool = [...CREATION_EFFECTS];
    const notes: string[] = [];
    for (let i = 0; i < creationRolls && pool.length > 0; i++) {
      const roll = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      if (roll === "insight") {
        const gain = Math.round(5 * qMult);
        insightAdd += gain;
        notes.push(`造化流转，悟性 +${gain}`);
      } else if (roll === "lifespan") {
        const gain = Math.round(30 * qMult);
        lifespanAdd += gain;
        notes.push(`造化流转，寿元上限 +${gain} 年`);
      } else if (roll === "maxHp") {
        if (curBonusHp >= 30) {
          // 根骨已满时气血选项改授寿元。
          const gain = Math.round(30 * qMult);
          lifespanAdd += gain;
          notes.push(`造化流转：根骨已至上限，改为寿元上限 +${gain} 年`);
        } else {
          const gain = Math.min(Math.round(10 * qMult), 30 - curBonusHp);
          bonusHpGain += gain;
          notes.push(`造化流转，气血上限 +${gain}%`);
        }
      } else {
        const gain = Math.round(
          realmScaledCultivation(ctx.derived.currentRealm.requiredCultivation, 0.3) * mult
        );
        cultAdd += gain;
        notes.push("造化流转，修为 +30%当前阶需求");
      }
    }
    creationNote = notes.join("；");
  } else if (hpPctGain > 0) {
    bonusHpGain = Math.min(Math.round(hpPctGain * qMult), 30 - curBonusHp);
  }

  let rootNote = "";
  let nextRoot = state.spiritRoot;
  if (item.rootTierUp) {
    const curIdx = SPIRIT_ROOT_RARITY_ORDER.indexOf(state.spiritRoot.rarity);
    const targetRarity = SPIRIT_ROOT_RARITY_ORDER[Math.min(5, curIdx + 1)];
    const avg = ROOT_TIER_UP_AVERAGES[targetRarity];
    nextRoot = {
      ...state.spiritRoot,
      rarity: targetRarity,
      qiMultiplier: avg.qiMultiplier,
      tribulationBonus: avg.tribulationBonus,
      insightBonus: avg.insightBonus,
    };
    rootNote = `灵根升为【${targetRarity} · ${state.spiritRoot.name}】`;
  }

  const parts: string[] = [];
  if (cultAdd > 0) parts.push(`修为 +${cultAdd}`);
  if (hpAdd > 0) parts.push(`气血回复 ${hpAdd}`);
  if (insightAdd > 0) parts.push(`悟性 +${insightAdd}`);
  if (lifespanAdd > 0) parts.push(`寿元上限 +${lifespanAdd} 年`);
  if (bonusHpGain > 0) parts.push(`气血上限 +${bonusHpGain}%`);
  if (rootNote) parts.push(rootNote);
  if (item.combatBuff) parts.push(`得【${item.combatBuff.label}】增益`);
  if (armedPoison) {
    parts.push(
      armedPoison.kind === "seal"
        ? "下一场讨伐，封住妖兽灵力、使其无法反扑"
        : `下一场讨伐，妖兽每回合掉 ${armedPoison.dotPct}% 最大气血（5 回合）`
    );
  }
  if (item.faceFreeze) parts.push(`容颜定格在 ${Math.floor(state.ageYears)} 岁`);
  if (item.petLevelUp && activePetEntry) {
    const petName =
      SPIRIT_PETS_CATALOG.find((p) => p.id === activePetEntry.petId)?.name ?? activePetEntry.petId;
    parts.push(`出战灵宠【${petName}】升至 ${activePetEntry.level + 1} 阶`);
  }
  if (item.toxicity) {
    parts.push(scaledToxicity > 0 ? `丹毒 +${scaledToxicity}` : scaledToxicity < 0 ? `丹毒 ${scaledToxicity}` : "丹毒 +0（极品无毒）");
  }
  if (creationNote) parts.push(creationNote);
  if (item.rootTierUp && hpPctGain > 0 && bonusHpGain === 0) {
    parts.push("根骨已至上限，气血未再提升");
  }

  // 毒丹不服食，文案用“涂毒备战”；其余丹药沿用“服食炼化”。
  const msg = armedPoison
    ? `以【${item.name}】${useQuality ? `（${useQuality}）` : ""}涂毒备战：${parts.join("，") || "毒已备好"}！`
    : `服食炼化【${item.name}】${useQuality ? `（${useQuality}）` : ""}：${parts.join("，") || "灵气入脉，神清气爽"}！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5：写时以最新 state 复核服丹冷却，同快照双调不重复生效。
    if (
      isCultivationPill &&
      cultivationPillCooldownMs(usePillGrade) - (now - (prev.lastCultivationPillAt ?? 0)) > 0
    ) {
      return prev;
    }
    const d = computeDerivedStats(prev);
    const nextInv = { ...prev.inventory };
    nextInv[itemId] = Math.max(0, (nextInv[itemId] ?? 0) - 1);
    let nextQualityCounts = prev.pillQualityCounts;
    if (item.category === "pill" && useQuality) {
      nextQualityCounts = takePillQuality(
        prev.pillQualityCounts,
        prev.inventory,
        itemId,
        1,
        [useQuality]
      ).counts;
    }
    const nextCounts = item.lifetimeLimit
      ? { ...(prev.pillUseCounts ?? {}), [itemId]: ((prev.pillUseCounts ?? {})[itemId] ?? 0) + 1 }
      : prev.pillUseCounts;
    const nextPets = { ...prev.pets };
    if (item.petLevelUp && activePetEntry) {
      const key = Object.keys(prev.pets ?? {}).find((k) => prev.pets[k].active);
      if (key) nextPets[key] = { ...prev.pets[key], level: Math.min(MAX_PET_LEVEL, prev.pets[key].level + 1) };
    }
    return withChronicle(
      {
        ...prev,
        // 审计 1-M1/2-中-4：服丹修为同样过 1.25× 境界上限，防超限囤积致云同步拒收。
        cultivation: capCultivationToRealm(prev.cultivation + cultAdd, d.currentRealm.requiredCultivation),
        hp: Math.min(d.effectiveMaxHp, prev.hp + hpAdd),
        insight: prev.insight + insightAdd,
        maxLifespan: prev.maxLifespan + lifespanAdd,
        inventory: nextInv,
        pillQualityCounts: nextQualityCounts,
        spiritRoot: nextRoot,
        pets: nextPets,
        pillToxicity: Math.min(200, Math.max(0, (prev.pillToxicity ?? 0) + scaledToxicity)),
        activeCombatBuff: item.combatBuff
          ? { ...item.combatBuff, expiresAt: now + item.combatBuff.durationMs }
          : prev.activeCombatBuff,
        armedPoison: armedPoison ?? prev.armedPoison,
        faceFixedAge: item.faceFreeze ? Math.floor(prev.ageYears) : prev.faceFixedAge,
        pillUseCounts: nextCounts,
        // 修为丹服下即起冷却戳（非修为丹不触动）。
        lastCultivationPillAt: isCultivationPill ? now : prev.lastCultivationPillAt,
        bonusMaxHpPct: Math.min(30, (prev.bonusMaxHpPct ?? 0) + bonusHpGain),
      },
      "修行",
      msg
    );
  });
  inkAudio.playChime(lifespanAdd > 0 ? 783.99 : 659.25, 0.22);
  return msg;
};

// 九转还魂丹复活（寿元耗尽弹窗专用）：消耗 1 颗、终身次数 +1、寿元 +50 年（自创：
// 表格只写复活+50%气血，按延寿丹 20 年/长生丹 100 年之间取中）、气血回至 50% 有效最大值。
export const handleUseRevivePill = (ctx: HandlerCtx): string => {
  const pillId = "pill_nine_turn_revival";
  const item = ITEMS_CATALOG[pillId];
  if (!item || (ctx.state.inventory[pillId] ?? 0) <= 0) return "行囊中已无九转还魂丹。";
  const used = (ctx.state.pillUseCounts ?? {})[pillId] ?? 0;
  if (used >= 3) return "九转还魂丹一生仅可服用 3 颗，此身缘分已尽。";
  // 审计 6-R2（已验证：原 handler 无寿尽校验）：还魂丹只在确实寿尽时可用；
  // 未寿尽时拒绝（真仙长生者永不寿尽，同样不可服）。
  if (ctx.derived.isInfiniteLifespan || ctx.state.ageYears < ctx.state.maxLifespan) {
    return "寿元未尽，【九转还魂丹】唯有寿元耗尽、坐化之际方可服下。";
  }
  const msg = "寿元耗尽之际服下【九转还魂丹】，九转还魂、再续仙缘：寿元 +50 年，气血回至五成！";
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const nextInv = { ...prev.inventory };
    nextInv[pillId] = Math.max(0, (nextInv[pillId] ?? 0) - 1);
    // 还魂丹按持有最低品质记账（复活效果固定，与品质无关）。
    const nextQualityCounts = takePillQuality(
      prev.pillQualityCounts,
      prev.inventory,
      pillId,
      1,
      QUALITY_ORDER
    ).counts;
    return withChronicle(
      {
        ...prev,
        inventory: nextInv,
        pillQualityCounts: nextQualityCounts,
        pillUseCounts: { ...(prev.pillUseCounts ?? {}), [pillId]: used + 1 },
        maxLifespan: prev.maxLifespan + 50,
        hp: Math.round(d.effectiveMaxHp * 0.5),
        pillToxicity: Math.min(200, Math.max(0, (prev.pillToxicity ?? 0) + (item.toxicity ?? 0))),
      },
      "丹器",
      msg
    );
  });
  inkAudio.playChime(783.99, 0.25);
  return msg;
};

export const handleRerollSpiritRoot = (ctx: HandlerCtx, ): string => {
  if (ctx.state.spiritStones < 260) return "灵石不足 260 枚。";
  const newRoot = rollSpiritRoot();
  const msg = `入洗髓池重塑仙脉，觉醒新灵根：【${newRoot.rarity} · ${newRoot.name}】！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - 260,
        spiritRoot: newRoot,
      },
      "修行",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleSwitchPath = (ctx: HandlerCtx, pathId: CultivationPathId): string => {
  if (ctx.state.cultivationPath === pathId) return "当前已专修此流派。";
  if (ctx.state.spiritStones < 280) return "灵石不足 280 枚。";
  const targetPath = CULTIVATION_PATHS.find((p) => p.id === pathId);
  if (!targetPath) return "未知流派。";

  const msg = `散功重塑道基，改换流派为【${targetPath.name} · ${targetPath.title}】，本命法宝重铸为【${targetPath.artifactName}】！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - 280,
        cultivationPath: pathId,
        artifact: {
          ...prev.artifact,
          name: targetPath.artifactName,
          type: targetPath.artifactType,
        },
      },
      "修行",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleUpgradeMeridian = (ctx: HandlerCtx, meridianId: string): string => {
  const def = MERIDIANS_CATALOG.find((m) => m.id === meridianId);
  if (!def) return "未找到对应经脉。";
  const curLevel = ctx.state.meridians?.[meridianId] ?? 0;
  if (curLevel >= def.maxLevel) return `【${def.name} · ${def.acupoint}】已然十重圆满！`;
  const cost = (curLevel + 1) * 50;
  if (ctx.state.spiritStones < cost) {
    return `灵石不足，冲开【${def.name}】第 ${curLevel + 1} 重需 ${cost} 枚灵石。`;
  }

  const nextLevel = curLevel + 1;
  const msg = `引灵气冲关成功！【${def.name} · ${def.acupoint}】晋升至第 ${nextLevel} 重！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const updated: PlayerState = {
      ...prev,
      spiritStones: prev.spiritStones - cost,
      hp: prev.hp + def.hpPerLevel,
      meridians: {
        ...(prev.meridians ?? {}),
        [meridianId]: nextLevel,
      },
    };
    if (nextLevel === 5 || nextLevel === 10) {
      return withChronicle(updated, "经脉", msg, 0);
    }
    return updated;
  });
  inkAudio.playChime(nextLevel === 10 ? 783.99 : 523.25, 0.2);
  return msg;
};

export const handleDivineFortune = (ctx: HandlerCtx, ): string => {
  const now = Date.now();
  const waitMs = 45_000 - (now - (ctx.state.lastDivinationAt ?? 0));
  if (waitMs > 0) {
    return `天机莫测，请等待 ${Math.ceil(waitMs / 1000)} 秒后再行起卦问卜。`;
  }
  if (ctx.state.spiritStones < 25) {
    return "起卦问卜需备 25 枚灵石作香火资费。";
  }

  const omen = FORTUNE_OMENS[Math.floor(Math.random() * FORTUNE_OMENS.length)];
  const msg = `拈香起卦得【${omen.hexagram} · ${omen.title}】：${omen.effectText}，并额外获灵石 +${omen.bonusStones}、悟性 +${omen.bonusInsight}！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const updated: PlayerState = {
      ...prev,
      spiritStones: prev.spiritStones - 25 + omen.bonusStones,
      insight: prev.insight + omen.bonusInsight,
      lastDivinationAt: now,
      activeFortune: {
        id: omen.id,
        hexagram: omen.hexagram,
        title: omen.title,
        effectText: omen.effectText,
        qiBonusPct: omen.qiBonusPct,
        attackBonusPct: omen.attackBonusPct,
        stoneBonusPct: omen.stoneBonusPct,
        alchemyBonus: omen.alchemyBonus,
        tribulationBonus: omen.tribulationBonus,
        expiresAt: now + 180_000,
      },
    };
    return withChronicle(updated, "占卜", msg, 0);
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

// 第 5 步：仙途主线领取。按 MAIN_STORY_NODES.order 顺序串联：前置节点未领则不可领；
// 另需境界下标达标、拜师节点需已拜入宗门。奖励发放复用奇遇的按名匹配物品逻辑。
// 第 8 步：最终节点（带 choices）必须三选一领取：choiceId 必传、须为三个结局之一；
// 选定后 mainStoryEnding 锁定、mainStoryCompleted 置 true，再领任意结局均返回“结局已定”。
export const handleClaimMainStory = (ctx: HandlerCtx, nodeId: string, choiceId?: string): string => {
  const node = MAIN_STORY_NODES.find((n) => n.id === nodeId);
  if (!node) return "未找到该主线节点。";
  const claimed = ctx.state.mainStoryClaimed ?? [];
  if (node.choices && ctx.state.mainStoryEnding) return "结局已定，此生不再更改。";
  if (claimed.includes(nodeId)) return `【${node.title}】的机缘已领取。`;
  if (node.choices) {
    if (!choiceId) return `【${node.title}】需作出抉择：飞升、留守或轮回，三者只能选其一。`;
    if (!node.choices.some((c) => c.id === choiceId)) return "未知的结局抉择。";
  }
  const prevUnclaimed = MAIN_STORY_NODES.find(
    (n) => n.order < node.order && !claimed.includes(n.id)
  );
  if (prevUnclaimed) return `需先完成【${prevUnclaimed.title}】，方可推进主线。`;
  if (ctx.state.realmIndex < node.minRealmIndex) {
    const need = REALM_STAGES[node.minRealmIndex];
    return `修为未至【${need.major} · ${need.minor}】，暂不能领取【${node.title}】。`;
  }
  if (node.requiresSect && !ctx.state.sectId) return "需先拜入一座宗门，方可领取【拜入山门】。";

  // 第 7 步：主线修为 = 目标阶 required × rewardCultivationPct（节点 1–2 为 5%，其余 18%）。
  const rewardCultivation = realmScaledCultivation(
    REALM_STAGES[node.minRealmIndex].requiredCultivation,
    node.rewardCultivationPct
  );
  const choice = node.choices?.find((c) => c.id === choiceId);
  const rewardStones = node.rewardStones + (choice?.rewardStones ?? 0);
  const rewardInsight = node.rewardInsight + (choice?.rewardInsight ?? 0);
  const rewardType = choice?.rewardType ?? node.rewardType;
  const rewardName = choice?.rewardName ?? node.rewardName;
  const matched =
    rewardType !== "none" && rewardName
      ? Object.values(ITEMS_CATALOG).find((i) => i.name === rewardName)
      : undefined;
  const itemNote = matched ? `，获得【${matched.name}】` : "";
  const msg = choice
    ? `完成【${node.chapter} · ${node.title}】：选择【${choice.label}】，获称号【${choice.endingTitle}】。${choice.text}修为 +${rewardCultivation}、灵石 +${rewardStones}、悟性 +${rewardInsight}${itemNote}。`
    : `完成【${node.chapter} · ${node.title}】：修为 +${rewardCultivation}、灵石 +${rewardStones}、悟性 +${rewardInsight}${itemNote}。`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5：写时以最新 state 复核，同快照双调不重复发奖（旧快照读不出已领）。
    if ((prev.mainStoryClaimed ?? []).includes(nodeId)) return prev;
    if (node.choices && prev.mainStoryEnding) return prev;
    const nextInventory = { ...prev.inventory };
    if (matched) {
      nextInventory[matched.id] = (nextInventory[matched.id] ?? 0) + 1;
    }
    const updated: PlayerState = {
      ...prev,
      // 审计 1-M1/6-低-17：主线修为同样过 1.25× 境界上限，防超限囤积致云同步拒收。
      cultivation: capCultivationToRealm(
        prev.cultivation + rewardCultivation,
        REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0
      ),
      spiritStones: prev.spiritStones + rewardStones,
      insight: prev.insight + rewardInsight,
      inventory: nextInventory,
      mainStoryClaimed: [...(prev.mainStoryClaimed ?? []), nodeId],
      mainStoryEnding: choice ? choice.id : prev.mainStoryEnding,
      mainStoryCompleted: choice ? true : prev.mainStoryCompleted ?? false,
    };
    return withChronicle(updated, "主线", msg, 1);
  });
  inkAudio.playChime(783.99, 0.25);
  return msg;
};
