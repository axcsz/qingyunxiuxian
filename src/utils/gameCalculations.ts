import {
  CULTIVATION_PATHS,
  DHARMA_GEAR_CATALOG,
  ITEMS_CATALOG,
  MERIDIANS_CATALOG,
  RACE_CATALOG,
  REALM_STAGES,
  SECT_CATALOG,
  SPIRIT_PETS_CATALOG,
  SPIRIT_TREASURES_CATALOG,
} from "../data/cultivationData";
import {
  ActiveFortune,
  AncientRuinDef,
  AncientRuinResult,
  ArmedPoison,
  ArtifactTier,
  BattleReport,
  CultivationPathDef,
  GearSlot,
  MonsterDef,
  PillQuality,
  PlayerState,
  RaceDef,
  RealmStage,
  SecretRealmDef,
  SecretRealmResult,
  SectDef,
  TowerFloorDef,
} from "../types/game";
import {
  PillQualityCounts,
  QUALITY_INDEX,
  QUALITY_ORDER,
  effectivePillQualityCounts,
  qualityEffectMultiplier,
} from "./pillQuality";

export interface DerivedStats {
  currentRealm: RealmStage;
  nextRealm: RealmStage | null;
  sect: SectDef | null;
  raceDef: RaceDef;
  pathDef: CultivationPathDef;
  isAlchemyPath: boolean;
  qiPerSecond: number;
  effectiveAttack: number;
  effectiveDefense: number;
  effectiveMaxHp: number;
  effectiveMana: number;
  critChancePct: number;
  /** 暴击伤害加成百分比（战斗增益，如噬魂丹 +100；暴击倍率 = 1.65 × (1 + critDamagePct/100)）。 */
  critDamagePct: number;
  /** 闪避概率百分比（战斗增益，如神行丹 +5；妖兽/守关者反扑有此概率落空）。 */
  dodgeChancePct: number;
  alchemySuccessBonus: number;
  alchemyBreakdown: { label: string; value: number }[];
  pillEffectBonusPct: number;
  tribulationSuccessRate: number;
  tribulationBreakdown: { label: string; value: number }[];
  bestTribulationPill: {
    itemId: string;
    name: string;
    boost: number;
    isMatchedTier: boolean;
    pillTier: number;
    /** 备服时取用的品质（持有品质中最高者；无账本按中品）。 */
    quality: PillQuality;
  } | null;
  requiresTribulation: boolean;
  isInfiniteLifespan: boolean;
  canBreakthrough: boolean;
  activePetName: string | null;
  activePetSkill: string | null;
  activePetAttack: number;
  companionStoneBonusPct: number;
  totalStoneBonusPct: number;
  caveArrayUpgradeCost: number;
  meridianTotalLevels: number;
  equippedGearCount: number;
  equippedGearBySlot: Partial<
    Record<GearSlot, { gearId: string; name: string; level: number; rarity: string; tier: ArtifactTier }>
  >;
  gearStats: {
    attack: number;
    defense: number;
    hp: number;
    qiBonusPct: number;
    critBonusPct: number;
    alchemyBonus: number;
    stoneBonusPct: number;
    tribulationBonus: number;
  };
  activeFortuneValid: ActiveFortune | null;
}

// ================= 第 7 步：统一的递减 / 上限 / 缩放 helper =================
// 设计口径与第 1 步渡劫一致：加成合计超过阈值（默认 30）的部分只计 40%，
// 各系统共用 diminishBonus，不再各发明一套规则（见 simulation-report.md §11）。

/** 加成递减：超过阈值部分只计 factor（默认 30 / 0.4，与渡劫同口径）。 */
export function diminishBonus(bonus: number, threshold = 30, factor = 0.4): number {
  return bonus > threshold ? threshold + (bonus - threshold) * factor : bonus;
}

/** 洞府聚灵阵上限：等级 ≤50，加成 ≤+3.0 qiMult。旧档超限由 migrateState 钳制到 50 级。 */
export const CAVE_ARRAY_MAX_LEVEL = 50;
export const CAVE_ARRAY_BONUS_CAP = 3.0;
/** 聚灵阵升级费：旧线性 level×110 改为随等级递增 110×level×(1+(level-1)×0.08)，后期升级成决策点。 */
export function caveArrayUpgradeCostFor(level: number): number {
  return Math.round(110 * level * (1 + (level - 1) * 0.08));
}

/** 道友羁绊全局上限（全部道友合计，单人仍可养满，堆人数不再无限叠加）。 */
export const COMPANION_QI_CAP = 2.0;
export const COMPANION_TRIBULATION_CAP = 12;
export const COMPANION_STONE_CAP_PCT = 80;

/** 丹道等级上限 30（经验门槛仍为 level×100，单次炼丹最多升 1 级）。 */
export const MAX_ALCHEMY_LEVEL = 30;

/** 境界缩放修为奖励：当前阶 required 的固定比例（丹药 / 主线）。 */
export function realmScaledCultivation(requiredCultivation: number, pct: number): number {
  return Math.max(0, Math.round(requiredCultivation * pct));
}

/** 打坐等值修为奖励：相当于自身打坐 N 秒的修为（秘境 / 遗址 / 奇遇），随打坐速率缩放。 */
export function meditationSecondsCultivation(qiPerSecond: number, seconds: number): number {
  return Math.max(0, Math.round(qiPerSecond * seconds));
}

/** 怪物对玩家的伤害：防御减免后不低于怪物攻击的 10%（旧公式后期恒为下限 2）。 */
export function incomingMonsterDamage(
  monsterAttack: number,
  effectiveDefense: number,
  minDamage: number
): number {
  const mitigated = monsterAttack - effectiveDefense * 0.72;
  const floored = Math.max(monsterAttack * 0.1, mitigated);
  return Math.max(minDamage, Math.round(floored * (0.9 + Math.random() * 0.2)));
}

/** 炼丹成功率：基础成率 + 递减后丹道加成，上限 95%（第 7 步由 98% 下调，与渡劫同口径）。 */
export function alchemySuccessRate(baseSuccessRate: number, alchemySuccessBonus: number): number {
  return Math.min(95, baseSuccessRate + alchemySuccessBonus);
}

/** 扫荡单次修为上限（每试炼场单独计，见 simulation-report.md §7.1）。 */
export const SWEEP_CULTIVATION_CAP = 4000;

/** 把扫荡累计修为钳制到单次上限。 */
export function capSweepCultivation(totalCultivation: number): number {
  return Math.min(SWEEP_CULTIVATION_CAP, totalCultivation);
}

/** 扫荡单次灵石上限：与修为同口径（6-低-16 / 2-低-12），防高塔连刷把灵石水龙头开到约 100/秒。 */
export const SWEEP_STONES_CAP = SWEEP_CULTIVATION_CAP;

/** 把扫荡累计灵石钳制到单次上限。 */
export function capSweepStones(totalStones: number): number {
  return Math.min(SWEEP_STONES_CAP, totalStones);
}

/** 寿元是否已耗尽（审计 1-M3 / 6-R1：寿尽后冻结时间，只留续命/转世入口）。 */
export function isLifespanExhausted(state: PlayerState, isInfiniteLifespan: boolean): boolean {
  return !isInfiniteLifespan && state.ageYears >= state.maxLifespan;
}

/** 把修为钳制到当前境界 required×1.25（打坐/挂机/扫荡共用，防跨境囤积）。 */
export function capCultivationToRealm(cultivation: number, requiredCultivation: number): number {
  return Math.min(requiredCultivation * 1.25, cultivation);
}

// ================= 丹毒渐进惩罚与服丹冷却（审计 2-高-1、2-低-15，2026-12-08） =================
// 旧口径是阶梯开关（≥100 修炼 −30%、≥200 突破 −10%），改为每满 50 毒一档渐进：
// 修炼速度 −10%/档（0/10/20/30/40%），突破成功率 −2%/档（0/2/4/6/8%）。
/** 丹毒一档 50 点。 */
export const PILL_TOXICITY_STEP = 50;
/** 丹毒 200 封顶时禁止服丹（解毒类丹药除外），直至自然衰减到 200 以下。 */
export const PILL_TOXICITY_BLOCK_THRESHOLD = 200;

/** 丹毒档数：0–49 → 0 档，50–99 → 1 档，……，200 → 4 档。 */
export function pillToxicitySteps(toxicity: number): number {
  const t = Math.min(200, Math.max(0, Math.floor(toxicity)));
  return Math.floor(t / PILL_TOXICITY_STEP);
}

/** 丹毒对修炼速度的惩罚百分比（0/10/20/30/40）。 */
export function pillToxicityQiPenaltyPct(toxicity: number): number {
  return pillToxicitySteps(toxicity) * 10;
}

/** 丹毒对突破成功率的惩罚百分比（0/2/4/6/8）。 */
export function pillToxicityTribulationPenaltyPct(toxicity: number): number {
  return pillToxicitySteps(toxicity) * 2;
}

/**
 * 修为丹服丹冷却（审计 2-高-1a）：游戏无日周期，用实时冷却替代表格“每日 1–3 颗”；
 * 报告口径为每颗 10–30 分钟，按品阶落地——1 品 10 分钟，每高一品 +2 分钟，9 品 26 分钟。
 * 所有修为丹共用同一冷却戳（lastCultivationPillAt），换丹轮服不能绕过。
 */
export function cultivationPillCooldownMs(grade: number): number {
  const g = Math.min(9, Math.max(1, Math.floor(grade) || 1));
  return (10 + (g - 1) * 2) * 60_000;
}

/**
 * 渡劫备服丹：取加成最高的丹药。品质计入加成（取该丹持有品质中最高者 × 效果倍率，
 * 无品质账本的丹按中品计）；跨阶仍衰减为 max(4, round(加成×0.4))。
 * qualityCounts 缺省时全部按中品计（测试与旧调用保持行为不变）。
 */
export function getBestTribulationPill(
  inventory: Record<string, number>,
  targetTier: number,
  qualityCounts?: PillQualityCounts
): DerivedStats["bestTribulationPill"] {
  const candidates = Object.values(ITEMS_CATALOG)
    .filter((item) => Boolean(item.tribulationBoost && (inventory[item.id] ?? 0) > 0))
    .map((item) => {
      const rawBoost = item.tribulationBoost ?? 0;
      const pillTier = item.tribulationTier ?? 1;
      const isMatchedTier = pillTier >= targetTier;
      // 渡劫备服取最高品质（最关键的一刻用最好的丹）。
      const owned = effectivePillQualityCounts(inventory, qualityCounts, item.id);
      const quality =
        QUALITY_ORDER.filter((q) => owned[q] > 0).sort(
          (a, b) => QUALITY_INDEX[b] - QUALITY_INDEX[a]
        )[0] ?? "中品";
      const qualityBoost = Math.round(rawBoost * qualityEffectMultiplier(quality));
      const boost = isMatchedTier
        ? qualityBoost
        : Math.max(4, Math.round(qualityBoost * 0.4));
      return {
        itemId: item.id,
        name: item.name,
        boost,
        isMatchedTier,
        pillTier,
        quality,
      };
    });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.isMatchedTier !== b.isMatchedTier) return a.isMatchedTier ? -1 : 1;
    if (a.isMatchedTier && b.isMatchedTier) {
      if (a.pillTier !== b.pillTier) return a.pillTier - b.pillTier;
      return b.boost - a.boost;
    }
    return b.boost - a.boost;
  });

  return candidates[0];
}

export function computeDerivedStats(state: PlayerState): DerivedStats {
  const currentRealm = REALM_STAGES[state.realmIndex] ?? REALM_STAGES[0];
  const nextRealm = REALM_STAGES[state.realmIndex + 1] ?? null;
  const sect = state.sectId ? SECT_CATALOG.find((s) => s.id === state.sectId) ?? null : null;
  const raceDef = RACE_CATALOG.find((r) => r.id === state.race) ?? RACE_CATALOG[0];
  const pathDef =
    CULTIVATION_PATHS.find((p) => p.id === state.cultivationPath) ?? CULTIVATION_PATHS[0];
  const isAlchemyPath = pathDef.id === "alchemy";
  const requiresTribulation = currentRealm.thunderCount > 0;
  const isInfiniteLifespan = currentRealm.index >= 51;

  let techQiAdd = 0;
  let techAtkAdd = 0;
  if (sect) {
    for (const tech of sect.techniques) {
      if (state.learnedTechniques.includes(tech.id)) {
        techQiAdd += tech.qiMultiplierAdd;
        techAtkAdd += tech.attackAdd;
      }
    }
  }

  // Wearable Dharma Gear bonuses (1 equipped per slot: robe, boots, pendant, crown)
  let gearAtk = 0;
  let gearDef = 0;
  let gearHp = 0;
  let gearQiPct = 0;
  let gearCritPct = 0;
  let gearAlch = 0;
  let gearStonePct = 0;
  let gearTrib = 0;
  let equippedGearCount = 0;
  const equippedGearBySlot: DerivedStats["equippedGearBySlot"] = {};

  for (const owned of Object.values(state.gear ?? {})) {
    if (!owned.equipped) continue;
    const def = DHARMA_GEAR_CATALOG.find((g) => g.id === owned.gearId);
    if (!def) continue;
    equippedGearCount += 1;
    equippedGearBySlot[def.slot] = {
      gearId: def.id,
      name: def.name,
      level: owned.level,
      rarity: def.rarity,
      tier: def.tier,
    };
    const scale = 1 + (owned.level - 1) * 0.25;
    gearAtk += Math.round(def.baseAttack * scale);
    gearDef += Math.round(def.baseDefense * scale);
    gearHp += Math.round(def.baseHp * scale);
    gearQiPct += def.qiBonusPct + (owned.level - 1) * 2;
    gearCritPct += def.critBonusPct + (def.critBonusPct > 0 ? Math.floor((owned.level - 1) / 2) : 0);
    gearAlch += def.alchemyBonus + (def.alchemyBonus > 0 ? owned.level - 1 : 0);
    gearStonePct += def.stoneBonusPct + (def.stoneBonusPct > 0 ? (owned.level - 1) * 2 : 0);
    gearTrib += def.tribulationBonus + (def.tribulationBonus > 0 ? Math.floor((owned.level - 1) / 2) : 0);
  }

  // Spirit Treasures bonuses (equipped up to 3)
  let treasureAtk = 0;
  let treasureDef = 0;
  let treasureHp = 0;
  let treasureQiPct = 0;
  let treasureTrib = 0;
  for (const owned of Object.values(state.treasures ?? {})) {
    if (!owned.equipped) continue;
    const def = SPIRIT_TREASURES_CATALOG.find((t) => t.id === owned.treasureId);
    if (!def) continue;
    const scale = 1 + (owned.level - 1) * 0.35;
    treasureAtk += Math.round(def.baseAttack * scale);
    treasureDef += Math.round(def.baseDefense * scale);
    treasureHp += Math.round(def.baseHp * scale);
    treasureQiPct += def.qiBonusPct + (owned.level - 1) * 2;
    treasureTrib += def.tribulationBonus + Math.floor((owned.level - 1) / 2);
  }

  // Active Spirit Pet bonuses (scaled by raceDef.petAttackBonusPct)
  let petAtk = 0;
  let petHp = 0;
  let petQiPct = 0;
  let petCritPct = 0;
  let activePetName: string | null = null;
  let activePetSkill: string | null = null;

  for (const ownedPet of Object.values(state.pets ?? {})) {
    if (!ownedPet.active) continue;
    const def = SPIRIT_PETS_CATALOG.find((p) => p.id === ownedPet.petId);
    if (!def) continue;
    // 第 7 步：灵宠攻击随境界缩放——取旧公式与“境界 attackBonus × 灵宠份额”较大者；
    // 份额见 SPIRIT_PETS_CATALOG.realmAttackShare。低境界旧公式占优，高境界不再失效。
    const scale = 1 + (ownedPet.level - 1) * 0.28;
    const legacyPetAtk = Math.round(
      def.baseAttack * scale * (1 + raceDef.petAttackBonusPct / 100)
    );
    const realmScaledPetAtk = Math.round(
      currentRealm.attackBonus * (def.realmAttackShare ?? 0) * (1 + (ownedPet.level - 1) * 0.03)
    );
    petAtk = Math.max(legacyPetAtk, realmScaledPetAtk);
    petHp = Math.round(def.baseHp * scale);
    petQiPct = def.qiBonusPct + (ownedPet.level - 1) * 2;
    petCritPct = def.critBonusPct;
    activePetName = `${def.name} (${ownedPet.level}阶)`;
    activePetSkill = def.skillName;
    break;
  }

  // Dynamic Companions aggregation (scales with affinity AND companion's own realmIndex!)
  const affinityMult = 1 + (sect ? sect.affinityBonus : 0) + pathDef.affinityBonusPct / 100;
  let compQiAdd = 0;
  let compAtkAdd = 0;
  let compHpAdd = 0;
  let compAlchAdd = 0;
  let compStonePct = 0;
  let compTribAdd = 0;

  for (const profile of Object.values(state.companionProfiles ?? {})) {
    const rel = state.companions?.[profile.id];
    if (!rel) continue;
    const affTiers = Math.floor((rel.affinity * affinityMult) / 50);
    const realmWeight = 1 + Math.floor((rel.realmIndex ?? 0) / 3);
    const effectivePower = affTiers * realmWeight;
    if (effectivePower <= 0) continue;

    if (profile.buffType === "qi") {
      compQiAdd += effectivePower * 0.06;
      compTribAdd += Math.min(4, affTiers);
    } else if (profile.buffType === "attack") {
      compAtkAdd += effectivePower * 16;
      compHpAdd += effectivePower * 55;
    } else if (profile.buffType === "alchemy") {
      compAlchAdd += Math.min(18, effectivePower * 3);
    } else if (profile.buffType === "stones") {
      compStonePct += effectivePower * 8;
      compAtkAdd += effectivePower * 10;
    } else if (profile.buffType === "tribulation") {
      compTribAdd += Math.min(8, effectivePower * 2);
    }
  }

  // 第 7 步：道友羁绊全局上限（全部道友合计；渡劫 / 灵石加成同样封顶）。
  compQiAdd = Math.min(COMPANION_QI_CAP, compQiAdd);
  compTribAdd = Math.min(COMPANION_TRIBULATION_CAP, compTribAdd);
  compStonePct = Math.min(COMPANION_STONE_CAP_PCT, compStonePct);

  // Meridians (奇经八脉) aggregation
  const meridiansMap = state.meridians ?? {};
  let merAtk = 0;
  let merDef = 0;
  let merHp = 0;
  let merQiPct = 0;
  let merCritPct = 0;
  let merAlch = 0;
  let merStonePct = 0;
  let merTrib = 0;
  let meridianTotalLevels = 0;
  let minMeridianLevel = 99;

  for (const m of MERIDIANS_CATALOG) {
    const lvl = Math.min(m.maxLevel, Math.max(0, meridiansMap[m.id] ?? 0));
    meridianTotalLevels += lvl;
    if (lvl < minMeridianLevel) minMeridianLevel = lvl;
    merAtk += lvl * m.attackPerLevel;
    merDef += lvl * m.defensePerLevel;
    merHp += lvl * m.hpPerLevel;
    merQiPct += lvl * m.qiBonusPctPerLevel;
    merCritPct += lvl * m.critPctPerLevel;
    merAlch += lvl * m.alchemyBonusPerLevel;
    merStonePct += lvl * m.stoneBonusPctPerLevel;
    merTrib += lvl * m.tribulationPerLevel;
  }

  const smallCycleBonusPct = minMeridianLevel >= 5 ? 10 : 0;
  const grandCycleQiPct = minMeridianLevel >= 10 ? 35 : 0;
  const grandCycleTrib = minMeridianLevel >= 10 ? 8 : 0;

  // Active Fortune (玄机问卜)
  const activeFortuneValid =
    state.activeFortune && state.activeFortune.expiresAt > Date.now() ? state.activeFortune : null;

  // 单槽战斗增益（服新丹替换旧增益；到期由每秒 tick 结算虚弱/扣血，此处只取未过期的）。
  const activeBuff =
    state.activeCombatBuff && state.activeCombatBuff.expiresAt > Date.now()
      ? state.activeCombatBuff
      : null;
  // 悟性临时百分比（养神丹 +50% / 噬魂丹 -20%）：折算为等效悟性，参与打坐/会心/渡劫悟性加成。
  const effectiveInsight =
    state.insight + Math.round((state.insight * (activeBuff?.insightPct ?? 0)) / 100);

  // 丹毒（表格“丹毒规则”）：渐进惩罚，每满 50 毒一档，修炼速度 −10%/档（见 pillToxicityQiPenaltyPct）。
  const pillToxicity = Math.min(200, Math.max(0, state.pillToxicity ?? 0));

  // 第 7 步：聚灵阵等级 ≤50、加成 ≤+3.0 qiMult；升级费随等级递增（见 caveArrayUpgradeCostFor）。
  const caveArrayLevel = Math.min(CAVE_ARRAY_MAX_LEVEL, state.caveArrayLevel ?? 1);
  const caveArrayBonus = Math.min(
    CAVE_ARRAY_BONUS_CAP,
    (caveArrayLevel - 1) * 0.15 * pathDef.caveArrayMult
  );
  const caveArrayUpgradeCost = caveArrayUpgradeCostFor(caveArrayLevel);

  const baseQi = 3.2 + currentRealm.tier * 2.8;
  const qiMult =
    state.spiritRoot.qiMultiplier +
    (sect ? sect.qiBonus : 0) +
    techQiAdd +
    compQiAdd +
    caveArrayBonus +
    (treasureQiPct +
      gearQiPct +
      petQiPct +
      raceDef.qiBonusPct +
      pathDef.qiBonusPct +
      merQiPct +
      grandCycleQiPct +
      (activeFortuneValid?.qiBonusPct ?? 0)) /
      100 +
    effectiveInsight * 0.008;

  // 丹毒渐进惩罚：修炼速度 −10%/档（50 毒起，每 50 毒加一档，满毒 −40%）。
  const qiPerSecond = Number(
    (baseQi * qiMult * (1 - pillToxicityQiPenaltyPct(pillToxicity) / 100)).toFixed(1)
  );

  const rawAttack =
    state.attack + state.artifact.attackBonus + techAtkAdd + treasureAtk + gearAtk + compAtkAdd + merAtk;
  const effectiveAttack = Math.round(
    rawAttack *
      (1 +
        (raceDef.attackBonusPct +
          pathDef.attackBonusPct +
          (sect?.attackBonusPct ?? 0) +
          smallCycleBonusPct +
          (activeFortuneValid?.attackBonusPct ?? 0) +
          (activeBuff?.attackPct ?? 0)) /
          100)
  );

  const rawDefense = state.defense + state.artifact.defenseBonus + treasureDef + gearDef + merDef;
  const effectiveDefense = Math.round(
    rawDefense * (1 + (pathDef.defenseBonusPct + smallCycleBonusPct + (activeBuff?.defensePct ?? 0)) / 100)
  );

  // 根骨气血上限加成（塑骨/淬骨/洗髓/造化丹），与现有气血加成同口径，上限 +30%。
  const bonusMaxHpPct = Math.min(30, Math.max(0, state.bonusMaxHpPct ?? 0));
  const rawHp = state.maxHp + treasureHp + gearHp + petHp + compHpAdd + merHp;
  const effectiveMaxHp = Math.round(
    rawHp * (1 + (raceDef.hpBonusPct + pathDef.hpBonusPct + smallCycleBonusPct + bonusMaxHpPct) / 100)
  );

  const effectiveMana = Math.round(
    effectiveMaxHp * 0.55 +
      currentRealm.tier * 80 +
      effectiveInsight * 5 +
      gearQiPct * 3 +
      treasureQiPct * 3 +
      merQiPct * 2
  );

  const critChancePct = Math.min(
    75,
    8 +
      Math.floor(effectiveInsight / 4) +
      petCritPct +
      pathDef.critBonusPct +
      merCritPct +
      gearCritPct +
      (activeBuff?.critPct ?? 0)
  );
  const critDamagePct = activeBuff?.critDamagePct ?? 0;
  // 闪避（神行丹 +5）：只一个来源，封顶 50% 兜底。
  const dodgeChancePct = Math.min(50, activeBuff?.dodgePct ?? 0);

  const alchemyBreakdown: { label: string; value: number }[] = [];
  const levelAlch = (state.alchemyLevel - 1) * 5;
  if (levelAlch > 0) alchemyBreakdown.push({ label: `丹道 ${state.alchemyLevel} 阶火候`, value: levelAlch });
  if (pathDef.alchemyBonus > 0) {
    alchemyBreakdown.push({ label: `流派专精 · ${pathDef.name}`, value: pathDef.alchemyBonus });
  }
  if (sect && sect.alchemyBonus > 0) {
    alchemyBreakdown.push({ label: `宗门炉火 · ${sect.name}`, value: sect.alchemyBonus });
  }
  if (compAlchAdd > 0) alchemyBreakdown.push({ label: "丹道道友护炉", value: compAlchAdd });
  if (raceDef.alchemyBonus > 0) {
    alchemyBreakdown.push({ label: `血脉悟丹 · ${raceDef.name}`, value: raceDef.alchemyBonus });
  }
  if (gearAlch > 0) alchemyBreakdown.push({ label: "护道法装温鼎", value: gearAlch });
  if (merAlch > 0) alchemyBreakdown.push({ label: "奇经温养药火", value: merAlch });
  if (activeFortuneValid && activeFortuneValid.alchemyBonus > 0) {
    alchemyBreakdown.push({
      label: `卦象吉兆 · ${activeFortuneValid.title}`,
      value: activeFortuneValid.alchemyBonus,
    });
  }

  // 第 7 步：炼丹加成与渡劫同口径递减（超 30 部分只计 40%），递减额记入明细，明细之和 = 最终加成。
  const rawAlchemyBonus = alchemyBreakdown.reduce((acc, item) => acc + item.value, 0);
  const alchemySuccessBonus = diminishBonus(rawAlchemyBonus);
  if (alchemySuccessBonus < rawAlchemyBonus) {
    alchemyBreakdown.push({
      label: "丹道叠加递减",
      value: Math.round((alchemySuccessBonus - rawAlchemyBonus) * 10) / 10,
    });
  }

  const totalStoneBonusPct =
    compStonePct +
    raceDef.stoneBonusPct +
    pathDef.stoneBonusPct +
    (sect?.stoneBonusPct ?? 0) +
    merStonePct +
    gearStonePct +
    (activeFortuneValid?.stoneBonusPct ?? 0);

  // Tribulation / Breakthrough calculation
  const tribulationBreakdown: { label: string; value: number }[] = [
    {
      label: requiresTribulation ? "天道基础成率" : "破境基础成率",
      value: currentRealm.baseTribulationRate,
    },
  ];

  if (state.spiritRoot.tribulationBonus !== 0) {
    tribulationBreakdown.push({
      label: `灵根加成 · ${state.spiritRoot.name}`,
      value: state.spiritRoot.tribulationBonus,
    });
  }

  if (raceDef.tribulationBonus !== 0) {
    tribulationBreakdown.push({
      label: `种族血脉 · ${raceDef.name}`,
      value: raceDef.tribulationBonus,
    });
  }

  if (pathDef.tribulationBonus !== 0) {
    tribulationBreakdown.push({
      label: `流派道法 · ${pathDef.name}`,
      value: pathDef.tribulationBonus,
    });
  }

  const insightBonus = Math.min(14, Math.floor(effectiveInsight / 6));
  if (insightBonus > 0) {
    tribulationBreakdown.push({ label: "道心悟性", value: insightBonus });
  }

  if (state.artifact.tribulationWard > 0) {
    tribulationBreakdown.push({
      label: `本命法宝 · ${state.artifact.name}`,
      value: state.artifact.tribulationWard,
    });
  }

  if (gearTrib > 0) {
    tribulationBreakdown.push({
      label: "护道法装庇护",
      value: gearTrib,
    });
  }

  if (treasureTrib > 0) {
    tribulationBreakdown.push({
      label: "随身灵宝护佑",
      value: treasureTrib,
    });
  }

  if (sect && sect.tribulationBonus !== 0) {
    tribulationBreakdown.push({
      label: `宗门护阵 · ${sect.name}`,
      value: sect.tribulationBonus,
    });
  }

  if (compTribAdd > 0) {
    tribulationBreakdown.push({
      label: "道友护法结阵",
      value: compTribAdd,
    });
  }

  if (merTrib + grandCycleTrib > 0) {
    tribulationBreakdown.push({
      label: "奇经雷骨淬体",
      value: merTrib + grandCycleTrib,
    });
  }

  if (activeFortuneValid && activeFortuneValid.tribulationBonus > 0) {
    tribulationBreakdown.push({
      label: `卦象加护 · ${activeFortuneValid.title}`,
      value: activeFortuneValid.tribulationBonus,
    });
  }

  const targetBreakthroughTier = nextRealm ? nextRealm.tier : currentRealm.tier;
  const bestTribulationPill = getBestTribulationPill(
    state.inventory,
    targetBreakthroughTier,
    state.pillQualityCounts
  );

  if (state.tribulationPillArmed && bestTribulationPill) {
    tribulationBreakdown.push({
      label: `护道灵丹 · ${bestTribulationPill.name}${
        bestTribulationPill.isMatchedTier ? "" : "（跨阶衰减）"
      }`,
      value: bestTribulationPill.boost,
    });
  }

  // 丹毒渐进惩罚：突破成功率 −2%/档（50 毒起，每 50 毒加一档，满毒 −8%）。
  const tribulationToxicityPenalty = pillToxicityTribulationPenaltyPct(pillToxicity);
  if (tribulationToxicityPenalty > 0) {
    tribulationBreakdown.push({
      label: `丹毒渐滞 · 丹毒 ${pillToxicity}`,
      value: -tribulationToxicityPenalty,
    });
  }

  // 平衡：渡劫加成叠加递减。基础成率之外的全部加成合计超过 30 的部分只计 40%，
  // 并把最终成率上限从 98% 降到 95%，避免后期十余项加成把 6% 基础成率顶满。
  // 递减额以负项记入 breakdown，使明细之和与最终成率一致。
  const totalRate = tribulationBreakdown.reduce((acc, item) => acc + item.value, 0);
  const baseRate = currentRealm.baseTribulationRate;
  const bonusSum = totalRate - baseRate;
  const diminishedBonus = diminishBonus(bonusSum);
  if (diminishedBonus < bonusSum) {
    tribulationBreakdown.push({
      label: "渡劫叠加递减",
      value: Math.round((diminishedBonus - bonusSum) * 10) / 10,
    });
  }
  const tribulationSuccessRate = Math.max(
    8,
    Math.min(95, baseRate + diminishedBonus)
  );
  const canBreakthrough = Boolean(nextRealm && state.cultivation >= currentRealm.requiredCultivation);

  return {
    currentRealm,
    nextRealm,
    sect,
    raceDef,
    pathDef,
    isAlchemyPath,
    qiPerSecond,
    effectiveAttack,
    effectiveDefense,
    effectiveMaxHp,
    effectiveMana,
    critChancePct,
    critDamagePct,
    dodgeChancePct,
    alchemySuccessBonus,
    alchemyBreakdown,
    pillEffectBonusPct: pathDef.pillEffectBonusPct,
    tribulationSuccessRate,
    tribulationBreakdown,
    bestTribulationPill,
    requiresTribulation,
    isInfiniteLifespan,
    canBreakthrough,
    activePetName,
    activePetSkill,
    activePetAttack: petAtk,
    companionStoneBonusPct: compStonePct,
    totalStoneBonusPct,
    caveArrayUpgradeCost,
    meridianTotalLevels,
    equippedGearCount,
    equippedGearBySlot,
    gearStats: {
      attack: gearAtk,
      defense: gearDef,
      hp: gearHp,
      qiBonusPct: gearQiPct,
      critBonusPct: gearCritPct,
      alchemyBonus: gearAlch,
      stoneBonusPct: gearStonePct,
      tribulationBonus: gearTrib,
    },
    activeFortuneValid,
  };
}

export function simulateMonsterBattle(
  state: PlayerState,
  derived: DerivedStats,
  monster: MonsterDef,
  // 涂毒备战（化功散/断肠丹）：调用方从 PlayerState.armedPoison 传入，用后由调用方清除。
  poison?: ArmedPoison
): {
  report: BattleReport;
  itemIdsDropped: string[];
  petCapturedId: string | null;
} {
  let playerHp = state.hp;
  let monsterHp = monster.hp;
  const rounds: string[] = [];
  let turn = 1;

  while (playerHp > 0 && monsterHp > 0 && turn <= 12) {
    const isCrit = Math.random() * 100 < derived.critChancePct;
    const rawDmg = Math.max(4, derived.effectiveAttack - monster.defense);
    // 暴击倍率 1.65 × (1 + 暴击伤害加成%)，如噬魂丹 +100% 即 3.3 倍。
    const critMult = 1.65 * (1 + (derived.critDamagePct ?? 0) / 100);
    const dmg = Math.round(rawDmg * (isCrit ? critMult : 0.95 + Math.random() * 0.15));
    monsterHp = Math.max(0, monsterHp - dmg);
    rounds.push(
      `第${turn}合：${state.name}御使【${state.artifact.name}】${isCrit ? "（会心一击！）" : ""}斩出 ${dmg} 点伤害，妖兽余血 ${monsterHp}。`
    );

    if (monsterHp <= 0) break;

    if (derived.activePetName && derived.activePetAttack > 0) {
      const petDmg = Math.max(
        3,
        Math.round(derived.activePetAttack * (0.9 + Math.random() * 0.25))
      );
      monsterHp = Math.max(0, monsterHp - petDmg);
      rounds.push(
        `灵宠【${derived.activePetName}】施展「${derived.activePetSkill}」追击 ${petDmg} 点伤害！`
      );
      if (monsterHp <= 0) break;
    }

    // 断肠丹：每回合掉目标最大气血，可致死；只前 5 回合发作。
    if (poison?.kind === "dot" && turn <= 5) {
      const dotDmg = Math.max(1, Math.round((monster.hp * (poison.dotPct ?? 5)) / 100));
      monsterHp = Math.max(0, monsterHp - dotDmg);
      rounds.push(`断肠毒发作，妖兽气血 -${dotDmg}（第${turn}回合）。`);
      if (monsterHp <= 0) break;
    }

    // 化功散：封住妖兽灵力，本场无法反扑；神行丹闪避：反扑有概率落空。
    if (poison?.kind === "seal") {
      if (turn === 1) rounds.push(`化功散封住妖兽灵力，反扑无力！`);
    } else if (Math.random() * 100 < (derived.dodgeChancePct ?? 0)) {
      rounds.push(`身法如风，闪过妖兽反扑！`);
    } else {
      // 第 7 步：防御减免后不低于怪攻 10%（见 incomingMonsterDamage）。
      const monsterDmg = incomingMonsterDamage(monster.attack, derived.effectiveDefense, 2);
      playerHp = Math.max(0, playerHp - monsterDmg);
      rounds.push(`妖兽【${monster.name}】反扑造成 ${monsterDmg} 点伤势，你余血 ${playerHp}。`);
    }

    turn += 1;
  }

  const victory = monsterHp <= 0 && playerHp > 0;
  const drops: string[] = [];
  const itemIdsDropped: string[] = [];
  let petCapturedId: string | null = null;

  if (victory) {
    for (const drop of monster.dropItems) {
      if (Math.random() <= drop.chance) {
        itemIdsDropped.push(drop.itemId);
        const itemDef = ITEMS_CATALOG[drop.itemId];
        if (itemDef) drops.push(itemDef.name);
      }
    }

    if (
      monster.petDropId &&
      monster.petDropChance &&
      !(state.pets ?? {})[monster.petDropId] &&
      Math.random() <= monster.petDropChance
    ) {
      petCapturedId = monster.petDropId;
      const pDef = SPIRIT_PETS_CATALOG.find((p) => p.id === monster.petDropId);
      if (pDef) drops.push(`灵宠契约·${pDef.name}`);
    }
  }

  const stoneBonusMult = 1 + derived.totalStoneBonusPct / 100;

  return {
    report: {
      monsterName: monster.name,
      victory,
      rounds,
      // 审计 1-M2：败场原先也给 15% 修为，手动连点约打坐 32 倍；改为败场 0。
      // 12 回合未分胜负的平局保留 15% 补偿（6-低-12 既有口径）。
      cultivationGained: victory
        ? monster.cultivationReward
        : playerHp > 0
          ? Math.round(monster.cultivationReward * 0.15)
          : 0,
      stonesGained: victory ? Math.round(monster.stoneReward * stoneBonusMult) : 0,
      drops,
      hpRemaining: Math.max(10, playerHp),
    },
    itemIdsDropped,
    petCapturedId,
  };
}

export function simulateTowerBattle(
  state: PlayerState,
  derived: DerivedStats,
  floorDef: TowerFloorDef
): BattleReport {
  let playerHp = derived.effectiveMaxHp;
  let bossHp = floorDef.hp;
  const rounds: string[] = [];
  let turn = 1;

  while (playerHp > 0 && bossHp > 0 && turn <= 16) {
    const isCrit = Math.random() * 100 < derived.critChancePct;
    const rawDmg = Math.max(5, derived.effectiveAttack - floorDef.defense);
    const dmg = Math.round(rawDmg * (isCrit ? 1.65 : 0.95 + Math.random() * 0.15));
    bossHp = Math.max(0, bossHp - dmg);
    rounds.push(
      `第${turn}合：${state.name}催动【${state.artifact.name}】${isCrit ? "（破阵暴击！）" : ""}攻出 ${dmg} 点伤害，守关者余血 ${bossHp}。`
    );

    if (bossHp <= 0) break;

    if (derived.activePetName && derived.activePetAttack > 0) {
      const petDmg = Math.max(
        4,
        Math.round(derived.activePetAttack * (0.95 + Math.random() * 0.2))
      );
      bossHp = Math.max(0, bossHp - petDmg);
      rounds.push(
        `灵宠【${derived.activePetName}】施展「${derived.activePetSkill}」追击 ${petDmg} 点伤害！`
      );
      if (bossHp <= 0) break;
    }

    // 神行丹闪避：守关者反击有概率落空。
    if (Math.random() * 100 < (derived.dodgeChancePct ?? 0)) {
      rounds.push(`身法如风，闪过镇塔者反击！`);
    } else {
      const bossDmg = incomingMonsterDamage(floorDef.attack, derived.effectiveDefense, 3);
      playerHp = Math.max(0, playerHp - bossDmg);
      rounds.push(`镇塔者【${floorDef.guardianName}】反击 ${bossDmg} 点伤势，你余血 ${playerHp}。`);
    }
    turn += 1;
  }

  const victory = bossHp <= 0 && playerHp > 0;
  return {
    monsterName: floorDef.guardianName,
    victory,
    rounds,
    cultivationGained: victory ? floorDef.firstClearCultivation : 0,
    stonesGained: victory ? floorDef.firstClearStones : 0,
    drops: [],
    hpRemaining: Math.max(10, playerHp),
  };
}

export function simulateSecretRealmExpedition(
  state: PlayerState,
  derived: DerivedStats,
  realm: SecretRealmDef
): {
  result: SecretRealmResult;
  droppedItemIds: string[];
  treasureRolled: boolean;
  petCapturedId: string | null;
  hpRemaining: number;
} {
  let playerHp = derived.effectiveMaxHp;
  let guardianHp = realm.guardianHp;
  const events: string[] = [
    `破开禁制踏入【${realm.name}】，天地灵雾翻涌，前方遇古境守护者【${realm.guardianName}】现身阻道！`,
  ];

  let turn = 1;
  while (playerHp > 0 && guardianHp > 0 && turn <= 14) {
    const isCrit = Math.random() * 100 < derived.critChancePct;
    const rawDmg = Math.max(5, derived.effectiveAttack - realm.guardianDefense);
    const dmg = Math.round(rawDmg * (isCrit ? 1.65 : 0.95 + Math.random() * 0.15));
    guardianHp = Math.max(0, guardianHp - dmg);
    events.push(
      `第${turn}合：${state.name}御使【${state.artifact.name}】${isCrit ? "（破禁暴击）" : ""}斩落 ${dmg} 点伤害，守境者余血 ${guardianHp}。`
    );
    if (guardianHp <= 0) break;

    if (derived.activePetName && derived.activePetAttack > 0) {
      const petDmg = Math.max(4, Math.round(derived.activePetAttack * (0.95 + Math.random() * 0.2)));
      guardianHp = Math.max(0, guardianHp - petDmg);
      events.push(`灵宠【${derived.activePetName}】施展「${derived.activePetSkill}」追击 ${petDmg} 点伤害！`);
      if (guardianHp <= 0) break;
    }

    const foeDmg = incomingMonsterDamage(realm.guardianAttack, derived.effectiveDefense, 3);
    playerHp = Math.max(0, playerHp - foeDmg);
    events.push(`守境者【${realm.guardianName}】反击 ${foeDmg} 点伤势，你余血 ${playerHp}。`);
    turn += 1;
  }

  const victory = guardianHp <= 0 && playerHp > 0;
  const droppedItemIds: string[] = [];
  const dropNames: string[] = [];
  let petCapturedId: string | null = null;
  let petCapturedName: string | null = null;
  let treasureRolled = false;

  if (victory) {
    for (const d of realm.dropPool) {
      if (Math.random() <= d.chance) {
        droppedItemIds.push(d.itemId);
        const itemDef = ITEMS_CATALOG[d.itemId];
        if (itemDef) dropNames.push(itemDef.name);
      }
    }
    if (droppedItemIds.length === 0 && realm.dropPool.length > 0) {
      const fallbackId = realm.dropPool[0].itemId;
      droppedItemIds.push(fallbackId);
      const itemDef = ITEMS_CATALOG[fallbackId];
      if (itemDef) dropNames.push(itemDef.name);
    }

    if (Math.random() <= realm.treasureChance) {
      treasureRolled = true;
    }

    if (
      realm.petDropId &&
      realm.petDropChance &&
      !(state.pets ?? {})[realm.petDropId] &&
      Math.random() <= realm.petDropChance
    ) {
      petCapturedId = realm.petDropId;
      petCapturedName = SPIRIT_PETS_CATALOG.find((p) => p.id === realm.petDropId)?.name ?? null;
    }

    const stoneBonusMult = 1 + derived.totalStoneBonusPct / 100;
    const baseStones =
      realm.rewardStonesMin +
      Math.floor(Math.random() * (realm.rewardStonesMax - realm.rewardStonesMin + 1));
    const stonesGained = Math.round(baseStones * stoneBonusMult);

    events.push(`击溃守境者后推开古修石殿，玉匣灵光倾泻而出！`);

    return {
      result: {
        realmName: realm.name,
        victory: true,
        events,
        // 第 7 步：秘境修为 = 自身打坐 rewardCultivationSeconds 秒的等值修为（胜场）。
        cultivationGained: meditationSecondsCultivation(
          derived.qiPerSecond,
          realm.rewardCultivationSeconds
        ),
        stonesGained,
        insightGained: realm.rewardInsight,
        drops: dropNames,
        treasureFound: null,
        petCaptured: petCapturedName,
      },
      droppedItemIds,
      treasureRolled,
      petCapturedId,
      hpRemaining: Math.max(15, playerHp),
    };
  }

  events.push(`不敌【${realm.guardianName}】退回秘境入口，略作调息并感悟了些许残阵变化。`);
  return {
    result: {
      realmName: realm.name,
      victory: false,
      events,
      cultivationGained: Math.round(
        meditationSecondsCultivation(derived.qiPerSecond, realm.rewardCultivationSeconds) * 0.15
      ),
      stonesGained: 0,
      insightGained: 1,
      drops: [],
      treasureFound: null,
      petCaptured: null,
    },
    droppedItemIds: [],
    treasureRolled: false,
    petCapturedId: null,
    hpRemaining: Math.max(15, Math.floor(derived.effectiveMaxHp * 0.45)),
  };
}

export function simulateAncientRuinAction(
  state: PlayerState,
  derived: DerivedStats,
  ruin: AncientRuinDef,
  actionType: "survey" | "excavate"
): {
  result: AncientRuinResult;
  droppedItemIds: string[];
  gearIdFound: string | null;
  nextProgress: number;
  hpRemaining: number;
} {
  const prevProgress = state.ancientRuins?.[ruin.id]?.progress ?? 0;
  const stoneBonusMult = 1 + derived.totalStoneBonusPct / 100;
  const droppedItemIds: string[] = [];
  const dropNames: string[] = [];
  const events: string[] = [];

  if (actionType === "survey") {
    const progressAdded = 22 + Math.floor(Math.random() * 11);
    const rawNext = prevProgress + progressAdded;
    const vaultOpened = rawNext >= 100;
    const nextProgress = vaultOpened ? 0 : rawNext;

    const herbCount = 1 + (Math.random() < 0.5 ? 1 : 0) + (derived.isAlchemyPath ? 1 : 0);
    for (let i = 0; i < herbCount; i++) {
      const hid = ruin.herbPool[Math.floor(Math.random() * ruin.herbPool.length)];
      if (hid) {
        droppedItemIds.push(hid);
        if (ITEMS_CATALOG[hid]) dropNames.push(ITEMS_CATALOG[hid].name);
      }
    }

    let gearIdFound: string | null = null;
    let gearNameFound: string | null = null;
    let stonesGained = Math.round((ruin.exploreStoneCost * 0.8 + 18) * stoneBonusMult);
    // 第 7 步：勘探修为 = 自身打坐 20 秒等值；开宝库另加 40 秒等值。
    let cultivationGained = meditationSecondsCultivation(derived.qiPerSecond, 20);
    let insightGained = 1 + (Math.random() < 0.45 ? 1 : 0);

    events.push(
      `神识扫过【${ruin.name}】断壁残阵，循着古碑灵脉避开暗陷，觅得野生灵材 ${dropNames.join("、")}。`
    );

    if (vaultOpened) {
      gearIdFound = ruin.gearPool[Math.floor(Math.random() * ruin.gearPool.length)] ?? null;
      const gDef = gearIdFound ? DHARMA_GEAR_CATALOG.find((g) => g.id === gearIdFound) : null;
      gearNameFound = gDef?.name ?? null;
      stonesGained += Math.round((ruin.exploreStoneCost * 2.8 + 75) * stoneBonusMult);
      cultivationGained += meditationSecondsCultivation(derived.qiPerSecond, 40);
      insightGained += 3;
      events.push(
        `勘破遗址全部禁制！主殿石门轰然洞开，于古修玉榻旁寻获护道法装【${gearNameFound ?? "古宝法装"}】！`
      );
    }

    return {
      result: {
        ruinName: ruin.name,
        actionLabel: "神识勘探",
        success: true,
        progressAdded,
        currentProgress: nextProgress,
        vaultOpened,
        events,
        cultivationGained,
        stonesGained,
        insightGained,
        drops: dropNames,
        gearFound: gearNameFound,
      },
      droppedItemIds,
      gearIdFound,
      nextProgress,
      hpRemaining: state.hp,
    };
  }

  // actionType === "excavate" -> fight guardian
  let playerHp = derived.effectiveMaxHp;
  let guardianHp = ruin.guardianHp;
  events.push(`强行破开【${ruin.name}】内殿古禁，守殿傀灵【${ruin.guardianName}】破封杀来！`);

  let turn = 1;
  while (playerHp > 0 && guardianHp > 0 && turn <= 14) {
    const isCrit = Math.random() * 100 < derived.critChancePct;
    const rawDmg = Math.max(5, derived.effectiveAttack - ruin.guardianDefense);
    const dmg = Math.round(rawDmg * (isCrit ? 1.65 : 0.95 + Math.random() * 0.15));
    guardianHp = Math.max(0, guardianHp - dmg);
    events.push(
      `第${turn}合：${state.name}催动【${state.artifact.name}】${isCrit ? "（破阵重击）" : ""}击中守殿灵，造成 ${dmg} 点伤害，余血 ${guardianHp}。`
    );
    if (guardianHp <= 0) break;

    if (derived.activePetName && derived.activePetAttack > 0) {
      const petDmg = Math.max(4, Math.round(derived.activePetAttack * (0.95 + Math.random() * 0.2)));
      guardianHp = Math.max(0, guardianHp - petDmg);
      events.push(`灵宠【${derived.activePetName}】施展「${derived.activePetSkill}」追击 ${petDmg} 点伤害！`);
      if (guardianHp <= 0) break;
    }

    const foeDmg = incomingMonsterDamage(ruin.guardianAttack, derived.effectiveDefense, 3);
    playerHp = Math.max(0, playerHp - foeDmg);
    events.push(`【${ruin.guardianName}】反击 ${foeDmg} 点伤势，你余血 ${playerHp}。`);
    turn += 1;
  }

  const victory = guardianHp <= 0 && playerHp > 0;
  if (!victory) {
    const progressAdded = 12;
    const nextProgress = Math.min(95, prevProgress + progressAdded);
    events.push(`战退至遗址外围调息，虽未破关亦记下了阵眼方位（进度 +${progressAdded}%）。`);
    return {
      result: {
        ruinName: ruin.name,
        actionLabel: "破禁发掘",
        success: false,
        progressAdded,
        currentProgress: nextProgress,
        vaultOpened: false,
        events,
        cultivationGained: meditationSecondsCultivation(derived.qiPerSecond, 10),
        stonesGained: 0,
        insightGained: 1,
        drops: [],
        gearFound: null,
      },
      droppedItemIds: [],
      gearIdFound: null,
      nextProgress,
      hpRemaining: Math.max(15, Math.floor(derived.effectiveMaxHp * 0.45)),
    };
  }

  const progressAdded = 38 + Math.floor(Math.random() * 16);
  const rawNext = prevProgress + progressAdded;
  const vaultOpened = rawNext >= 100;
  const nextProgress = vaultOpened ? 0 : rawNext;

  const herbCount = 2 + (derived.isAlchemyPath ? 1 : 0);
  for (let i = 0; i < herbCount; i++) {
    const hid = ruin.herbPool[Math.floor(Math.random() * ruin.herbPool.length)];
    if (hid) {
      droppedItemIds.push(hid);
      if (ITEMS_CATALOG[hid]) dropNames.push(ITEMS_CATALOG[hid].name);
    }
  }
  const oreId = ruin.minRealmIndex >= 28 ? "ore_meteor_iron" : ruin.minRealmIndex >= 20 ? "ore_star_sand" : "ore_black_iron";
  droppedItemIds.push(oreId);
  if (ITEMS_CATALOG[oreId]) dropNames.push(ITEMS_CATALOG[oreId].name);

  let gearIdFound: string | null = null;
  let gearNameFound: string | null = null;
  if (vaultOpened || Math.random() < 0.35) {
    gearIdFound = ruin.gearPool[Math.floor(Math.random() * ruin.gearPool.length)] ?? null;
    const gDef = gearIdFound ? DHARMA_GEAR_CATALOG.find((g) => g.id === gearIdFound) : null;
    gearNameFound = gDef?.name ?? null;
  }

  const stonesGained = Math.round(
    (ruin.exploreStoneCost * (vaultOpened ? 3.5 : 1.6) + 45) * stoneBonusMult
  );
  // 第 7 步：发掘修为 = 自身打坐 60 秒等值，开宝库 120 秒等值。
  const cultivationGained = meditationSecondsCultivation(
    derived.qiPerSecond,
    vaultOpened ? 120 : 60
  );
  const insightGained = vaultOpened ? 4 : 2;

  events.push(
    vaultOpened
      ? `斩碎【${ruin.guardianName}】直入遗址主殿宝库！满室灵药宝匣与古修法装尽归汝手！`
      : `击溃【${ruin.guardianName}】搜刮偏殿秘匣，遗址勘破进度推进 ${progressAdded}%。`
  );

  return {
    result: {
      ruinName: ruin.name,
      actionLabel: vaultOpened ? "开启主殿宝库" : "破禁发掘",
      success: true,
      progressAdded,
      currentProgress: nextProgress,
      vaultOpened,
      events,
      cultivationGained,
      stonesGained,
      insightGained,
      drops: dropNames,
      gearFound: gearNameFound,
    },
    droppedItemIds,
    gearIdFound,
    nextProgress,
    hpRemaining: Math.max(15, playerHp),
  };
}
