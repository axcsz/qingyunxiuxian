// 战斗与探索：讨伐、灵宝、灵宠、遗址、秘境、试炼挑战与扫荡。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  ANCIENT_RUINS_CATALOG,
  DHARMA_GEAR_CATALOG,
  ITEMS_CATALOG,
  MONSTERS_CATALOG,
  REALM_STAGES,
  SECRET_REALMS_CATALOG,
  SPIRIT_PETS_CATALOG,
  SPIRIT_TREASURES_CATALOG,
  TRIAL_GROUNDS_CATALOG,
  generateDynamicCompanion,
  getTrialFloorDef,
  rollSpiritTreasure,
} from "../data/cultivationData";
import {
  AncientRuinResult,
  BattleReport,
  MAX_PET_LEVEL,
  MAX_TREASURE_LEVEL,
  PlayerState,
  SecretRealmResult,
  TrialGroundId,
} from "../types/game";
import {
  capCultivationToRealm,
  capSweepCultivation,
  capSweepStones,
  computeDerivedStats,
  simulateAncientRuinAction,
  simulateMonsterBattle,
  simulateSecretRealmExpedition,
  simulateTowerBattle,
} from "../utils/gameCalculations";
import { withChronicle } from "../utils/chronicle";
import { inkAudio } from "../utils/sound";
import type { HandlerCtx } from "./types";

// 审计 2-高-2：秘境/遗址冷却由秒级延至分钟级（报告口径 5–15 分钟，取中值 10 分钟）。
// 原 15 秒/12 秒冷却下秘境每约 50 秒可得一颗高阶修为丹，是高-1 之外的另一处丹药水龙头。
/** 秘境冷却 10 分钟。 */
export const SECRET_REALM_COOLDOWN_MS = 10 * 60_000;
/** 遗址冷却 10 分钟（与秘境同口径）。 */
export const ANCIENT_RUIN_COOLDOWN_MS = 10 * 60_000;

/** 冷却剩余文案：满 1 分钟按“X 分 Y 秒”，不足 1 分钟按秒。 */
export function formatCooldownWait(waitMs: number): string {
  const totalSeconds = Math.ceil(waitMs / 1000);
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${minutes} 分钟` : `${minutes} 分 ${seconds} 秒`;
}

export const handleFightMonster = (ctx: HandlerCtx, monsterId: string) => {
  // 审计 3-L14：未知怪物 id 不再静默回退到首只怪（UI 只列出真实怪物）。
  const monster = MONSTERS_CATALOG.find((m) => m.id === monsterId);
  if (!monster) return;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const { report, itemIdsDropped, petCapturedId } = simulateMonsterBattle(
      prev,
      d,
      monster,
      // 涂毒备战：本场战斗带毒（化功散/断肠丹），无论胜负都消耗。
      prev.armedPoison
    );
    ctx.setLastBattle(report);
    inkAudio.playChime(report.victory ? 659.25 : 220, 0.2);

    const nextInv = { ...prev.inventory };
    for (const id of itemIdsDropped) {
      nextInv[id] = (nextInv[id] ?? 0) + 1;
    }
    const nextPets = { ...prev.pets };
    if (petCapturedId && !nextPets[petCapturedId]) {
      nextPets[petCapturedId] = { petId: petCapturedId, level: 1, exp: 0, active: false };
    }

    const cap = d.currentRealm.requiredCultivation * 1.25;
    const nextCult = Math.min(cap, prev.cultivation + report.cultivationGained);

    let nextProfiles = prev.companionProfiles ?? {};
    let nextCompanions = prev.companions;
    let companionNote = "";

    if (
      report.victory &&
      Object.keys(nextProfiles).length < 12 &&
      Math.random() < 0.1
    ) {
      const existingNames = new Set(Object.values(nextProfiles).map((c) => c.name));
      const created = generateDynamicCompanion(prev.realmIndex, monster.region, existingNames);
      nextProfiles = { ...nextProfiles, [created.profile.id]: created.profile };
      nextCompanions = {
        ...nextCompanions,
        [created.profile.id]: {
          companionId: created.profile.id,
          affinity: 24,
          realmIndex: created.initialRealmIndex,
          isDaoPartner: false,
          lastMood: "感激",
          history: [
            {
              role: "companion" as const,
              text: `多谢道友力战斩杀【${monster.name}】相救，他日修行有需，定当相助！`,
            },
          ],
        },
      };
      companionNote = `，更于激战中结识新道友【${created.profile.name}】`;
    }

    const logMsg = report.victory
      ? `讨伐【${monster.name}】大胜，修为 +${report.cultivationGained}，灵石 +${report.stonesGained}${
          report.drops.length ? `，得 ${report.drops.join("、")}` : ""
        }${companionNote}。`
      : `挑战【${monster.name}】不敌遁回洞府调息，修为 +${report.cultivationGained}。`;

    return withChronicle(
      {
        ...prev,
        cultivation: nextCult,
        spiritStones: prev.spiritStones + report.stonesGained,
        hp: report.hpRemaining,
        inventory: nextInv,
        pets: nextPets,
        companionProfiles: nextProfiles,
        companions: nextCompanions,
        armedPoison: undefined,
      },
      "讨伐",
      logMsg
    );
  });
};

export const handleDrawTreasure = (ctx: HandlerCtx, ): string => {
  if (ctx.state.spiritStones < 90) return "灵石不足 90 枚。";
  // 审计 3-H3：抽池按境界过滤，只抽 minRealmIndex ≤ 当前境界的灵宝；
  // 权重按过滤后的池子重归一化（rollSpiritTreasure 内处理，单件权重不动）。
  const rolled = rollSpiritTreasure(ctx.state.realmIndex);
  const alreadyOwned = Boolean((ctx.state.treasures ?? {})[rolled.id]);
  const owned = (ctx.state.treasures ?? {})[rolled.id];
  // 审计 2-中-6：重复得宝升 1 级同样受 +9 重封顶约束。已至 +9 重的灵宝再抽中时
  // 本次寻宝不耗灵石（不扣费、不升重），避免“付 90 灵石却毫无所得”。
  if (owned && owned.level >= MAX_TREASURE_LEVEL) {
    return `天机寻宝再获【${rolled.rarity} · ${rolled.name}】，其重数已至 +${MAX_TREASURE_LEVEL} 重极致，灵粹未聚，本次寻宝不耗灵石。`;
  }
  const newLevel = owned ? Math.min(MAX_TREASURE_LEVEL, owned.level + 1) : 1;
  const equippedCount = Object.values(ctx.state.treasures ?? {}).filter((t) => t.equipped).length;
  const msg = alreadyOwned
    ? `天机寻宝再获【${rolled.rarity} · ${rolled.name}】，化作灵粹助其升至 ${newLevel} 重！${newLevel >= MAX_TREASURE_LEVEL ? `（已臻 +${MAX_TREASURE_LEVEL} 重极致）` : ""}`
    : `祥云散尽，恭喜觅得【${rolled.rarity} · ${rolled.name}】！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const cur = prev.treasures[rolled.id];
    // 写时复核 +9 上限（快照已校验，此处防 stale 快照越过上限）。
    if (cur && cur.level >= MAX_TREASURE_LEVEL) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - 90,
        treasures: {
          ...prev.treasures,
          [rolled.id]: cur
            ? { ...cur, level: Math.min(MAX_TREASURE_LEVEL, cur.level + 1) }
            : { treasureId: rolled.id, level: 1, equipped: equippedCount < 3 },
        },
      },
      "灵宝",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleToggleEquipTreasure = (ctx: HandlerCtx, treasureId: string): string => {
  const def = SPIRIT_TREASURES_CATALOG.find((t) => t.id === treasureId);
  const owned = ctx.state.treasures[treasureId];
  if (!def || !owned) return "尚未拥有该灵宝。";

  if (!owned.equipped) {
    const equippedCount = Object.values(ctx.state.treasures).filter((t) => t.equipped).length;
    if (equippedCount >= 3) {
      return "至多同时佩戴 3 件随身灵宝，请先卸下一件。";
    }
  }

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const cur = prev.treasures[treasureId];
    if (!cur) return prev;
    return {
      ...prev,
      treasures: {
        ...prev.treasures,
        [treasureId]: { ...cur, equipped: !cur.equipped },
      },
    };
  });
  inkAudio.playChime(587.33, 0.18);
  return owned.equipped ? `已卸下【${def.name}】。` : `已佩带【${def.name}】护道！`;
};

export const handleUpgradeTreasure = (ctx: HandlerCtx, treasureId: string): string => {
  const def = SPIRIT_TREASURES_CATALOG.find((t) => t.id === treasureId);
  const owned = ctx.state.treasures[treasureId];
  if (!def || !owned) return "尚未拥有该灵宝。";
  // 审计 2-中-6：灵宝等级封顶 +9（与表格一致）；到上限后温养拒绝，不扣灵石。
  if (owned.level >= MAX_TREASURE_LEVEL) {
    return `【${def.name}】已至 +${MAX_TREASURE_LEVEL} 重极致，无法再温养。`;
  }
  const cost = owned.level * 65;
  if (ctx.state.spiritStones < cost) return `灵石不足 ${cost} 枚。`;
  const msg = `以灵石温养【${def.name}】，灵宝升至 ${owned.level + 1} 重！${owned.level + 1 >= MAX_TREASURE_LEVEL ? `（已臻 +${MAX_TREASURE_LEVEL} 重极致）` : ""}`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const cur = prev.treasures[treasureId];
    if (!cur) return prev;
    // 写时复核 +9 上限（快照已校验，此处防 stale 快照越过上限）。
    if (cur.level >= MAX_TREASURE_LEVEL) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - cost,
        treasures: {
          ...prev.treasures,
          [treasureId]: { ...cur, level: Math.min(MAX_TREASURE_LEVEL, cur.level + 1) },
        },
      },
      "灵宝",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleSummonPet = (ctx: HandlerCtx, ): string => {
  if (ctx.state.spiritStones < 120 || (ctx.state.inventory.core_beast ?? 0) < 2) {
    return "需 120 灵石与 2 枚妖兽内丹方可感应灵兽契约。";
  }
  const pool = SPIRIT_PETS_CATALOG;
  const roll = Math.random();
  const chosen =
    roll < 0.08
      ? pool[3]
      : roll < 0.28
        ? pool[2]
        : roll < 0.6
          ? pool[1]
          : pool[0];

  const curPet = ctx.state.pets[chosen.id];
  const already = Boolean(curPet);
  // 审计 6-高-2 / 3-L4：召唤同族同样会加经验并升级，到顶后不再消耗灵石与内丹。
  if (curPet && curPet.level >= MAX_PET_LEVEL) {
    return `灵契召出的【${chosen.name}】已至 ${MAX_PET_LEVEL} 阶极致，此番未耗灵石与内丹。`;
  }
  const msg = already
    ? `灵契召出同族【${chosen.name}】，化作精纯灵气助其经验 +80！`
    : `契约阵成，喜得灵宠【${chosen.rarity} · ${chosen.name}】相随！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const cur = prev.pets[chosen.id];
    let nextPet = cur
      ? { ...cur, exp: cur.exp + 80 }
      : {
          petId: chosen.id,
          level: 1,
          exp: 0,
          active: Object.values(prev.pets).every((p) => !p.active),
        };
    while (nextPet.level < MAX_PET_LEVEL && nextPet.exp >= nextPet.level * 100) {
      nextPet = { ...nextPet, exp: nextPet.exp - nextPet.level * 100, level: nextPet.level + 1 };
    }
    // 到顶后经验清零（同喂养口径，避免经验无意义累积）。
    if (nextPet.level >= MAX_PET_LEVEL) nextPet = { ...nextPet, exp: 0 };

    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - 120,
        inventory: {
          ...prev.inventory,
          core_beast: Math.max(0, (prev.inventory.core_beast ?? 0) - 2),
        },
        pets: {
          ...prev.pets,
          [chosen.id]: nextPet,
        },
      },
      "灵宝",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleSetActivePet = (ctx: HandlerCtx, petId: string): string => {
  const def = SPIRIT_PETS_CATALOG.find((p) => p.id === petId);
  if (!def || !ctx.state.pets[petId]) return "尚未拥有该灵宠。";
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const updatedPets: typeof prev.pets = {};
    for (const [id, pet] of Object.entries(prev.pets)) {
      updatedPets[id] = { ...pet, active: id === petId };
    }
    return { ...prev, pets: updatedPets };
  });
  inkAudio.playChime(659.25, 0.2);
  return `已唤【${def.name}】随行出战！`;
};

export const handleFeedPet = (ctx: HandlerCtx, 
  petId: string,
  foodId: "herb_dewgrass" | "core_beast" | "core_thunder"
): string => {
  const def = SPIRIT_PETS_CATALOG.find((p) => p.id === petId);
  const owned = ctx.state.pets[petId];
  if (!def || !owned) return "灵材不足。";
  // 审计 6-高-2 / 3-L4：灵宠阶数封顶 9 阶；到顶后不再消耗灵材、亦不再累积经验。
  if (owned.level >= MAX_PET_LEVEL) {
    return `【${def.name}】已至 ${MAX_PET_LEVEL} 阶极致，再喂灵材亦无进益。`;
  }
  if ((ctx.state.inventory[foodId] ?? 0) <= 0) return "灵材不足。";

  const expMap = { herb_dewgrass: 15, core_beast: 45, core_thunder: 140 };
  const expGain = expMap[foodId];
  let nextExp = owned.exp + expGain;
  let nextLevel = owned.level;
  while (nextLevel < MAX_PET_LEVEL && nextExp >= nextLevel * 100) {
    nextExp -= nextLevel * 100;
    nextLevel += 1;
  }
  // 到顶后经验清零：上限级无需再攒经验，也避开 pets.*.exp 的存档上限口径。
  if (nextLevel >= MAX_PET_LEVEL) nextExp = 0;

  const leveledUp = nextLevel > owned.level;
  const msg = leveledUp
    ? `【${def.name}】吞服${ITEMS_CATALOG[foodId].name}后周身妖光大盛，晋入 ${nextLevel} 阶${
        nextLevel >= MAX_PET_LEVEL ? "，已至极致" : ""
      }！`
    : `喂养【${def.name}】${ITEMS_CATALOG[foodId].name}，灵宠经验 +${expGain}。`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return {
      ...prev,
      inventory: {
        ...prev.inventory,
        [foodId]: Math.max(0, (prev.inventory[foodId] ?? 0) - 1),
      },
      pets: {
        ...prev.pets,
        [petId]: {
          ...owned,
          level: nextLevel,
          exp: nextExp,
        },
      },
    };
  });
  inkAudio.playChime(leveledUp ? 783.99 : 523.25, 0.22);
  return msg;
};

export const handleExploreAncientRuin = (ctx: HandlerCtx, 
  ruinId: string,
  actionType: "survey" | "excavate"
): { result: AncientRuinResult | null; summary: string } => {
  const ruin = ANCIENT_RUINS_CATALOG.find((r) => r.id === ruinId);
  if (!ruin) return { result: null, summary: "未寻得该处古遗址坐标。" };
  if (ctx.state.realmIndex < ruin.minRealmIndex) {
    return {
      result: null,
      summary: `境界尚浅，需达到【${ruin.realmRequirementLabel}】方可探寻【${ruin.name}】。`,
    };
  }

  const now = Date.now();
  const waitMs = ANCIENT_RUIN_COOLDOWN_MS - (now - (ctx.state.lastRuinAt ?? 0));
  if (waitMs > 0) {
    return {
      result: null,
      summary: `古禁阵纹波动未平，请于 ${formatCooldownWait(waitMs)} 后再行勘探。`,
    };
  }

  const cost =
    actionType === "survey" ? Math.max(8, Math.round(ruin.exploreStoneCost * 0.5)) : ruin.exploreStoneCost;
  if (ctx.state.spiritStones < cost) {
    return { result: null, summary: `入遗迹需准备 ${cost} 枚灵石破阵资费。` };
  }

  const { result, droppedItemIds, gearIdFound, nextProgress, hpRemaining } =
    simulateAncientRuinAction(ctx.state, ctx.derived, ruin, actionType);

  if (result.success) {
    inkAudio.playPentatonicAscend();
  } else {
    inkAudio.playChime(240, 0.22);
  }

  const gearDef = gearIdFound ? DHARMA_GEAR_CATALOG.find((g) => g.id === gearIdFound) : null;
  const summary = result.success
    ? `${result.vaultOpened ? "开启" : "探查"}【${ruin.name}】${
        result.vaultOpened ? "主殿宝库！" : "有所斩获！"
      }修为 +${result.cultivationGained}、灵石 +${result.stonesGained}、悟性 +${result.insightGained}${
        result.drops.length ? `，得 ${result.drops.join("、")}` : ""
      }${gearDef ? `，出土护道法装【${gearDef.name}】` : ""}。`
    : `破禁【${ruin.name}】遭守殿灵阻击，探明阵眼推进进度（修为 +${result.cultivationGained}、悟性 +1）。`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5：写时以最新 state 复核冷却，同快照双调不重复发奖。
    if (ANCIENT_RUIN_COOLDOWN_MS - (now - (prev.lastRuinAt ?? 0)) > 0) return prev;
    const nextInv = { ...prev.inventory };
    for (const id of droppedItemIds) {
      nextInv[id] = (nextInv[id] ?? 0) + 1;
    }

    const nextGear = { ...(prev.gear ?? {}) };
    if (gearIdFound && gearDef) {
      const curGear = nextGear[gearIdFound];
      if (curGear) {
        nextGear[gearIdFound] = { ...curGear, level: Math.min(10, curGear.level + 1) };
      } else {
        const slotBusy = Object.entries(nextGear).some(([id, entry]) => {
          if (!entry.equipped) return false;
          return DHARMA_GEAR_CATALOG.find((g) => g.id === id)?.slot === gearDef.slot;
        });
        nextGear[gearIdFound] = {
          gearId: gearIdFound,
          level: 1,
          equipped: !slotBusy,
        };
      }
    }

    const prevRuinStat = (prev.ancientRuins ?? {})[ruin.id] ?? { progress: 0, clears: 0 };
    const updated: PlayerState = {
      ...prev,
      spiritStones: prev.spiritStones - cost + result.stonesGained,
      // 审计 1-M1/2-中-4：遗址修为同样过 1.25× 境界上限，防超限囤积致云同步拒收。
      cultivation: capCultivationToRealm(
        prev.cultivation + result.cultivationGained,
        REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0
      ),
      insight: prev.insight + result.insightGained,
      hp: hpRemaining,
      lastRuinAt: now,
      inventory: nextInv,
      gear: nextGear,
      ancientRuins: {
        ...(prev.ancientRuins ?? {}),
        [ruin.id]: {
          progress: nextProgress,
          clears: prevRuinStat.clears + (result.vaultOpened ? 1 : 0),
        },
      },
    };
    return withChronicle(updated, "遗址", summary, result.vaultOpened ? 1 : 0);
  });

  return { result, summary };
};

export const handleExploreSecretRealm = (ctx: HandlerCtx, 
  realmId: string
): { result: SecretRealmResult | null; summary: string } => {
  const realm = SECRET_REALMS_CATALOG.find((r) => r.id === realmId);
  if (!realm) return { result: null, summary: "未寻得该处秘境坐标。" };
  if (ctx.state.realmIndex < realm.minRealmIndex) {
    return { result: null, summary: `修为尚浅，需达到【${realm.realmRequirementLabel}】方可破禁入内。` };
  }
  const now = Date.now();
  const waitMs = SECRET_REALM_COOLDOWN_MS - (now - (ctx.state.lastSecretRealmAt ?? 0));
  if (waitMs > 0) {
    return {
      result: null,
      summary: `秘境空间阵纹尚在余震，请于 ${formatCooldownWait(waitMs)} 后再行破禁。`,
    };
  }
  if (ctx.state.spiritStones < realm.entryCostStones) {
    return {
      result: null,
      summary: `开启【${realm.name}】禁制需 ${realm.entryCostStones} 枚灵石。`,
    };
  }

  const { result, droppedItemIds, treasureRolled, petCapturedId, hpRemaining } =
    simulateSecretRealmExpedition(ctx.state, ctx.derived, realm);

  let rolledTreasureName: string | null = null;
  let rolledTreasureId: string | null = null;
  if (treasureRolled) {
    // 审计 3-H3 遗留：秘境免费感召与抽奖同口径，按境界过滤灵宝池。
    const rolled = rollSpiritTreasure(ctx.state.realmIndex);
    rolledTreasureId = rolled.id;
    rolledTreasureName = rolled.name;
    result.treasureFound = rolled.name;
  }

  const summary = result.victory
    ? `破开【${realm.name}】大胜而归！修为 +${result.cultivationGained}、灵石 +${result.stonesGained}、悟性 +${result.insightGained}${
        result.drops.length ? `，寻获 ${result.drops.join("、")}` : ""
      }${rolledTreasureName ? `，更感召先天灵宝【${rolledTreasureName}】` : ""}${
        result.petCaptured ? `，收服灵宠【${result.petCaptured}】` : ""
      }！`
    : `探索【${realm.name}】遭【${realm.guardianName}】阻截，退回境口调息（修为 +${result.cultivationGained}、悟性 +1）。`;

  if (result.victory) {
    inkAudio.playPentatonicAscend();
  } else {
    inkAudio.playChime(240, 0.22);
  }

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5：写时以最新 state 复核冷却，同快照双调不重复发奖。
    if (SECRET_REALM_COOLDOWN_MS - (now - (prev.lastSecretRealmAt ?? 0)) > 0) return prev;
    const nextInv = { ...prev.inventory };
    for (const id of droppedItemIds) {
      nextInv[id] = (nextInv[id] ?? 0) + 1;
    }

    const nextTreasures = { ...(prev.treasures ?? {}) };
    if (rolledTreasureId) {
      const existing = nextTreasures[rolledTreasureId];
      if (existing) {
        // 审计 2-中-6：秘境感召的重复灵宝同样受 +9 重封顶约束。
        nextTreasures[rolledTreasureId] = { ...existing, level: Math.min(MAX_TREASURE_LEVEL, existing.level + 1) };
      } else {
        const equippedCount = Object.values(nextTreasures).filter((t) => t.equipped).length;
        nextTreasures[rolledTreasureId] = {
          treasureId: rolledTreasureId,
          level: 1,
          equipped: equippedCount < 3,
        };
      }
    }

    const nextPets = { ...(prev.pets ?? {}) };
    if (petCapturedId && !nextPets[petCapturedId]) {
      nextPets[petCapturedId] = { petId: petCapturedId, level: 1, exp: 0, active: false };
    }

    const prevClears = prev.secretRealmClears ?? {};
    const updated: PlayerState = {
      ...prev,
      spiritStones: prev.spiritStones - realm.entryCostStones + result.stonesGained,
      // 审计 1-M1/2-中-4：秘境修为同样过 1.25× 境界上限，防超限囤积致云同步拒收。
      cultivation: capCultivationToRealm(
        prev.cultivation + result.cultivationGained,
        REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0
      ),
      insight: prev.insight + result.insightGained,
      hp: hpRemaining,
      lastSecretRealmAt: now,
      secretRealmClears: result.victory
        ? { ...prevClears, [realm.id]: (prevClears[realm.id] ?? 0) + 1 }
        : prevClears,
      inventory: nextInv,
      treasures: nextTreasures,
      pets: nextPets,
    };
    return withChronicle(updated, "秘境", summary, result.victory ? 1 : 0);
  });

  return { result, summary };
};

export const handleChallengeTrialFloor = (ctx: HandlerCtx, 
  groundId: TrialGroundId
): { report: BattleReport; summary: string } => {
  const groundDef = TRIAL_GROUNDS_CATALOG.find((g) => g.id === groundId);
  if (!groundDef || groundDef.status === "reserved") {
    return {
      report: {
        monsterName: "封印古阵",
        victory: false,
        rounds: ["该高阶试炼尚未解封。"],
        cultivationGained: 0,
        stonesGained: 0,
        drops: [],
        hpRemaining: ctx.state.hp,
      },
      summary: "该试炼圣地尚未开启，敬请期待后续解封。",
    };
  }

  if (ctx.state.realmIndex < groundDef.minRealmIndex) {
    return {
      report: {
        monsterName: "试炼禁制",
        victory: false,
        rounds: [`${groundDef.unlockRequirementText}方能踏入此试炼圣地。`],
        cultivationGained: 0,
        stonesGained: 0,
        drops: [],
        hpRemaining: ctx.state.hp,
      },
      summary: `境界尚浅，${groundDef.unlockRequirementText}方可挑战【${groundDef.name}】。`,
    };
  }

  const currentFloor =
    groundId === "demon_tower"
      ? ctx.state.trialFloors?.demon_tower ?? ctx.state.towerFloor ?? 0
      : ctx.state.trialFloors?.[groundId] ?? 0;
  const targetFloor = currentFloor + 1;
  const floorDef = getTrialFloorDef(groundId, targetFloor);
  const report = simulateTowerBattle(ctx.state, ctx.derived, floorDef);

  if (report.victory) {
    inkAudio.playPentatonicAscend();
    // 审计 3-M4：首通奖励文案须在 updater 外由快照算出（同 3-H2 根因）——旧实现
    // 把 summary 写在 updater 内，React 19 下返回时恒为空串，只能靠兜底文案，
    // 灵宝/丹药明细恒丢失。灵宝抽取与是否已拥有均由快照判定，updater 内只
    // 按定案执行升级/入库。
    let rolledTreasureId: string | null = null;
    if (floorDef.firstClearTreasure) {
      // 审计 3-H3 遗留：试炼首通免费感召与抽奖同口径，按境界过滤灵宝池。
      rolledTreasureId = rollSpiritTreasure(ctx.state.realmIndex).id;
    }
    const insightBonus = groundId === "illusion_realm" ? 3 : groundId === "thunder_abyss" ? 1 : 0;
    const extraDrops: string[] = [];
    if (rolledTreasureId) {
      const tDef = SPIRIT_TREASURES_CATALOG.find((t) => t.id === rolledTreasureId);
      if (tDef) {
        const existing = (ctx.state.treasures ?? {})[rolledTreasureId];
        extraDrops.push(
          existing && existing.level >= MAX_TREASURE_LEVEL
            ? `灵宝【${tDef.name}】已至 +${MAX_TREASURE_LEVEL} 重极致`
            : existing
              ? `灵宝【${tDef.name}】精粹+1重`
              : `先天灵宝【${tDef.name}】`
        );
      }
    }
    if (floorDef.firstClearItemId && ITEMS_CATALOG[floorDef.firstClearItemId]) {
      extraDrops.push(ITEMS_CATALOG[floorDef.firstClearItemId].name);
    }
    const bonusText = extraDrops.length > 0 ? `，并获赠${extraDrops.join("、")}` : "";
    const summary = `攻破${groundDef.name}【${floorDef.name}】，击败${floorDef.guardianName}！首通获灵石 +${floorDef.firstClearStones}、修为 +${floorDef.firstClearCultivation}${
      insightBonus > 0 ? `、悟性 +${insightBonus}` : ""
    }${bonusText}。`;

    ctx.setGameState((prev) => {
      if (!prev) return prev;
      const nextInv = { ...prev.inventory };
      if (floorDef.firstClearItemId) {
        nextInv[floorDef.firstClearItemId] = (nextInv[floorDef.firstClearItemId] ?? 0) + 1;
      }
      const nextTreasures = { ...(prev.treasures ?? {}) };
      if (rolledTreasureId) {
        const tDef = SPIRIT_TREASURES_CATALOG.find((t) => t.id === rolledTreasureId);
        if (tDef) {
          const existing = nextTreasures[rolledTreasureId];
          if (existing) {
            // 审计 2-中-6：试炼首通的重复灵宝同样受 +9 重封顶约束。
            nextTreasures[rolledTreasureId] = { ...existing, level: Math.min(MAX_TREASURE_LEVEL, existing.level + 1) };
          } else {
            const equippedCount = Object.values(nextTreasures).filter((t) => t.equipped).length;
            nextTreasures[rolledTreasureId] = {
              treasureId: rolledTreasureId,
              level: 1,
              equipped: equippedCount < 3,
            };
          }
        }
      }

      const nextTrialFloors = {
        ...(prev.trialFloors ?? {}),
        [groundId]: targetFloor,
      };
      const updated: PlayerState = {
        ...prev,
        towerFloor: groundId === "demon_tower" ? targetFloor : prev.towerFloor,
        trialFloors: nextTrialFloors,
        spiritStones: prev.spiritStones + floorDef.firstClearStones,
        // 审计 1-M1：试炼首通修为同样过 1.25× 境界上限，防超限囤积致云同步拒收。
        cultivation: capCultivationToRealm(
          prev.cultivation + floorDef.firstClearCultivation,
          REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0
        ),
        insight: prev.insight + insightBonus,
        hp: report.hpRemaining,
        inventory: nextInv,
        treasures: nextTreasures,
      };
      return withChronicle(updated, groundId === "demon_tower" ? "闯塔" : "试炼", summary, 0);
    });

    return { report, summary };
  } else {
    inkAudio.playChime(220, 0.22);
    const summary = `未能攻克${groundDef.name}【${floorDef.name}】守关者 ${floorDef.guardianName}，不妨先温养法宝或打通奇经八脉后再战！`;
    ctx.setGameState((prev) =>
      prev ? { ...prev, hp: Math.max(15, Math.floor(ctx.derived.effectiveMaxHp * 0.45)) } : prev
    );
    return { report, summary };
  }
};

export const handleSweepTrial = (ctx: HandlerCtx, groundId: TrialGroundId): string => {
  const groundDef = TRIAL_GROUNDS_CATALOG.find((g) => g.id === groundId);
  if (!groundDef || groundDef.status === "reserved") return "该试炼尚未开放。";
  if (ctx.state.realmIndex < groundDef.minRealmIndex) {
    return `境界尚浅，${groundDef.unlockRequirementText}方可扫荡【${groundDef.name}】。`;
  }

  const cleared =
    groundId === "demon_tower"
      ? ctx.state.trialFloors?.demon_tower ?? ctx.state.towerFloor ?? 0
      : ctx.state.trialFloors?.[groundId] ?? 0;

  if (cleared <= 0) return `尚未通关${groundDef.name}第一层，请先入内迎战。`;
  const now = Date.now();
  const lastAt =
    ctx.state.lastTrialSweepAt?.[groundId] ??
    (groundId === "demon_tower" ? ctx.state.lastTowerSweepAt ?? 0 : 0);
  // 平衡：扫荡冷却 30 秒 → 5 分钟，且单次修为上限 4000（每试炼场单独计）。
  // 另与打坐/挂机一致，把扫荡所得修为 clamp 到当前境界 required*1.25，防跨境囤积。
  const waitMs = 300_000 - (now - lastAt);
  if (waitMs > 0) {
    return `${groundDef.name}灵阵尚在聚气，请于 ${Math.ceil(waitMs / 1000)} 秒后再行扫荡。`;
  }

  let totalStones = 0;
  let totalCult = 0;
  for (let f = 1; f <= cleared; f++) {
    const def = getTrialFloorDef(groundId, f);
    totalStones += def.sweepStones;
    totalCult += def.sweepCultivation;
  }
  const cappedCult = capSweepCultivation(totalCult);
  // 审计 6-低-16 / 2-低-12：灵石侧原先不封顶（真仙约 100/秒），改为与修为同口径单次上限。
  const cappedStones = capSweepStones(totalStones);
  // 实际入账（受境界 1.25 倍上限约束；已满时为 0，消息与 chronicle 不虚报）
  const realmCap =
    (REALM_STAGES[ctx.state.realmIndex]?.requiredCultivation ?? 0) * 1.25;
  const actualCult = Math.max(
    0,
    Math.min(realmCap, ctx.state.cultivation + cappedCult) - ctx.state.cultivation
  );

  const msg = `一键扫荡${groundDef.name}前 ${cleared} 层，收获灵石 +${cappedStones}、修为 +${actualCult}！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5：写时以最新 state 复核冷却，同快照双调不重复发奖。
    const prevLastAt =
      prev.lastTrialSweepAt?.[groundId] ??
      (groundId === "demon_tower" ? prev.lastTowerSweepAt ?? 0 : 0);
    if (300_000 - (now - prevLastAt) > 0) return prev;
    const prevRealmCap =
      (REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0) * 1.25;
    const updated: PlayerState = {
      ...prev,
      spiritStones: prev.spiritStones + cappedStones,
      cultivation: Math.min(prevRealmCap, prev.cultivation + cappedCult),
      lastTowerSweepAt: groundId === "demon_tower" ? now : prev.lastTowerSweepAt,
      lastTrialSweepAt: {
        ...(prev.lastTrialSweepAt ?? {}),
        [groundId]: now,
      },
    };
    return withChronicle(updated, groundId === "demon_tower" ? "闯塔" : "试炼", msg, 0);
  });
  inkAudio.playChime(587.33, 0.22);
  return msg;
};
