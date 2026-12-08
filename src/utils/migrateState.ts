import {
  COMPANIONS_CATALOG,
  ITEMS_CATALOG,
  MONSTERS_CATALOG,
  REALM_STAGES,
  REGIONS,
  SECT_CATALOG,
  highestUnlockedRegion,
  regionUnlocked,
} from "../data/cultivationData";
import { CAVE_ARRAY_MAX_LEVEL, MAX_ALCHEMY_LEVEL } from "./gameCalculations";
import { FURNACE_TIERS, effectivePillQualityCounts } from "./pillQuality";
import { CompanionDef, CompanionRelation, PillQuality, PlayerState } from "../types/game";

// 从旧存档/云端存档恢复时补齐缺失字段、钳制境界下标、补默认道友档案。
// 由 App.tsx 逐字抽出，行为不变。
export function migrateState(parsed: PlayerState): PlayerState {
  const existingProfiles = parsed.companionProfiles ?? {};
  const migratedProfiles: Record<string, CompanionDef> = {};
  const migratedCompanions: Record<string, CompanionRelation> = {};

  for (const [id, profile] of Object.entries(existingProfiles)) {
    const cat = COMPANIONS_CATALOG.find((c) => c.id === id);
    migratedProfiles[id] = cat
      ? {
          ...cat,
          ...profile,
          raceLabel: profile.raceLabel || cat.raceLabel,
          pathLabel: profile.pathLabel || cat.pathLabel,
        }
      : profile;
  }

  for (const [id, rel] of Object.entries(parsed.companions ?? {})) {
    migratedCompanions[id] = {
      ...rel,
      realmIndex: Math.min(REALM_STAGES.length - 1, Math.max(0, rel.realmIndex ?? 0)),
    };
    if (!migratedProfiles[id]) {
      const cat = COMPANIONS_CATALOG.find((c) => c.id === id);
      if (cat) migratedProfiles[id] = cat;
    }
  }

  if (Object.keys(migratedProfiles).length === 0) {
    migratedProfiles.su_qinxin = COMPANIONS_CATALOG[0];
    migratedProfiles.shen_mochen = COMPANIONS_CATALOG[1];
    migratedProfiles.murong_wanqing = COMPANIONS_CATALOG[2];
    migratedProfiles.gu_xinghe = COMPANIONS_CATALOG[4];
    if (!migratedCompanions.su_qinxin) {
      migratedCompanions.su_qinxin = {
        companionId: "su_qinxin",
        affinity: 25,
        realmIndex: 0,
        isDaoPartner: false,
        lastMood: "清雅",
        history: [],
      };
    }
  }

  // 第 6 步：旧档兼容——(1) 打坐与挂机互斥：双开的旧档以挂机为准，吐纳改为暂停；
  // (2) 修为钳制到新曲线当前阶需求 ×1.25：旧档修为若超过新上限（只可能来自手工篡改，
  // 正常游玩旧档修为 ≤ 旧需求 ×1.25 ≪ 新需求）按下限收敛，不让老档溢出或卡死突破。
  const clampedRealmIndex = Math.min(
    REALM_STAGES.length - 1,
    Math.max(0, parsed.realmIndex ?? 0)
  );
  const cultivationCap = (REALM_STAGES[clampedRealmIndex]?.requiredCultivation ?? 0) * 1.25;

  // 历练地界境界门槛：旧档若停留在当前境界去不了的地界，回落到能去的最远地界。
  const currentTier = REALM_STAGES[clampedRealmIndex]?.tier ?? 1;
  const rawRegion = typeof parsed.currentRegion === "string" ? parsed.currentRegion : REGIONS[0];
  const currentRegion = regionUnlocked(rawRegion, currentTier)
    ? rawRegion
    : highestUnlockedRegion(currentTier);

  // 刷怪难度同调：旧档选中的妖兽若在其境界去不了的地界，回落到已开放地界的首只妖兽。
  const rawMonster = MONSTERS_CATALOG.find((m) => m.id === parsed.selectedMonsterId);
  const selectedMonsterId =
    rawMonster && regionUnlocked(rawMonster.region, currentTier)
      ? rawMonster.id
      : (MONSTERS_CATALOG.find((m) => regionUnlocked(m.region, currentTier))?.id ?? "mon_wolf");

  // 表格导入（2026-12-07）：11 个已删旧丹药 ID 映射到最近的表格等价丹，其余未知物品键删除；
  // 旧功法 ID（tech_*）过滤为新宗门功法表内仍存在的 ID，未命中者视为未学（功法已按表格重做）。
  const REMOVED_PILL_MAP: Record<string, string> = {
    pill_blood_recovery: "pill_rejuvenation",
    pill_clear_mind: "pill_spirit_insight",
    pill_qi_break: "pill_stabilize_origin",
    pill_bone_temper: "pill_true_essence",
    pill_gold_core: "pill_return_origin",
    pill_jindan_tribulation: "pill_form_gold_core",
    pill_nascent_soul: "pill_form_nascent_soul",
    pill_yuanying_tribulation: "pill_form_nascent_soul",
    pill_huashen_tribulation: "pill_deity_transformation",
    pill_longevity: "pill_extend_life",
    pill_lianxu_tribulation: "pill_overcome_adversity",
  };
  const migratedInventory: Record<string, number> = {};
  for (const [id, count] of Object.entries(parsed.inventory ?? {})) {
    if (count <= 0) continue;
    const target = REMOVED_PILL_MAP[id] ?? id;
    if (!ITEMS_CATALOG[target]) continue;
    migratedInventory[target] = (migratedInventory[target] ?? 0) + count;
  }
  const knownTechniqueIds = new Set(
    SECT_CATALOG.flatMap((sect) => sect.techniques.map((t) => t.id))
  );
  const migratedTechniques = (parsed.learnedTechniques ?? []).filter((id) =>
    knownTechniqueIds.has(id)
  );

  // 炼丹炉与品质记账（2026-12-07）：炉子档位钳制 0–4，缺失默认青铜古鼎；
  // 旧档丹药无品质记录，一律按中品计；记账与持有量对不上时低品质先扣、不足按中品补齐。
  const migratedQualityCounts: Record<string, Partial<Record<PillQuality, number>>> = {};
  for (const [id, count] of Object.entries(migratedInventory)) {
    const item = ITEMS_CATALOG[id];
    if (!item || item.category !== "pill" || count <= 0) continue;
    migratedQualityCounts[id] = effectivePillQualityCounts(
      migratedInventory,
      parsed.pillQualityCounts,
      id
    );
  }

  return {
    ...parsed,
    inventory: migratedInventory,
    learnedTechniques: migratedTechniques,
    race: parsed.race ?? "human",
    cultivationPath: parsed.cultivationPath ?? "sword",
    realmIndex: clampedRealmIndex,
    currentRegion,
    cultivation: Math.min(Math.max(0, parsed.cultivation ?? 0), cultivationCap),
    isMeditating: (parsed.isMeditating ?? true) && !Boolean(parsed.autoHunt),
    // 第 7 步：洞府阵法上限 50 阶、丹道上限 30 级，旧档超限向下钳制（加成/成率本身亦有上限兜底）。
    caveArrayLevel: Math.min(CAVE_ARRAY_MAX_LEVEL, Math.max(1, parsed.caveArrayLevel ?? 1)),
    alchemyLevel: Math.min(MAX_ALCHEMY_LEVEL, Math.max(1, parsed.alchemyLevel ?? 1)),
    autoHunt: Boolean(parsed.autoHunt),
    selectedMonsterId,
    companionProfiles: migratedProfiles,
    companions: migratedCompanions,
    treasures: parsed.treasures ?? {
      tr_jade_bell: { treasureId: "tr_jade_bell", level: 1, equipped: true },
    },
    gear: parsed.gear ?? {
      gear_linen_robe: { gearId: "gear_linen_robe", level: 1, equipped: true },
    },
    pets: parsed.pets ?? {
      pet_ink_fox: { petId: "pet_ink_fox", level: 1, exp: 0, active: true },
    },
    towerFloor: Math.max(0, parsed.towerFloor ?? 0),
    lastTowerSweepAt: parsed.lastTowerSweepAt ?? 0,
    trialFloors: {
      demon_tower: parsed.trialFloors?.demon_tower ?? Math.max(0, parsed.towerFloor ?? 0),
      thunder_abyss: parsed.trialFloors?.thunder_abyss ?? 0,
      illusion_realm: parsed.trialFloors?.illusion_realm ?? 0,
    },
    lastTrialSweepAt: parsed.lastTrialSweepAt ?? {
      demon_tower: parsed.lastTowerSweepAt ?? 0,
    },
    lastSecretRealmAt: parsed.lastSecretRealmAt ?? 0,
    secretRealmClears: parsed.secretRealmClears ?? {},
    lastGatherAt: parsed.lastGatherAt ?? 0,
    ancientRuins: parsed.ancientRuins ?? {},
    lastRuinAt: parsed.lastRuinAt ?? 0,
    meridians: parsed.meridians ?? {},
    activeFortune: parsed.activeFortune ?? null,
    pillToxicity: Math.min(200, Math.max(0, parsed.pillToxicity ?? 0)),
    lastCultivationPillAt: parsed.lastCultivationPillAt ?? 0,
    furnaceTierIndex: Math.min(
      FURNACE_TIERS.length - 1,
      Math.max(0, parsed.furnaceTierIndex ?? 0)
    ),
    pillQualityCounts: migratedQualityCounts,
    activeCombatBuff: parsed.activeCombatBuff,
    pillUseCounts: parsed.pillUseCounts ?? {},
    bonusMaxHpPct: Math.min(30, Math.max(0, parsed.bonusMaxHpPct ?? 0)),
    lastDivinationAt: parsed.lastDivinationAt ?? 0,
    lastEncounterAt: parsed.lastEncounterAt ?? 0,
    lastManualMeditateAt: parsed.lastManualMeditateAt ?? 0,
    lastSectTaskAt: parsed.lastSectTaskAt ?? 0,
    lastCompanionInteractAt: parsed.lastCompanionInteractAt ?? 0,
    sectJoinRewarded: Array.isArray(parsed.sectJoinRewarded)
      ? parsed.sectJoinRewarded.filter((x): x is string => typeof x === "string")
      : [],
    seenEncounters: parsed.seenEncounters ?? [],
    mainStoryClaimed: parsed.mainStoryClaimed ?? [],
    mainStoryEnding: parsed.mainStoryEnding,
    mainStoryCompleted: parsed.mainStoryCompleted ?? false,
  };
}
