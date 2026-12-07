// 修行主线：奇遇结算、打坐、服食、灵根/流派、洞府、经脉、占卜。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  CULTIVATION_PATHS,
  FORTUNE_OMENS,
  ITEMS_CATALOG,
  MAIN_STORY_NODES,
  MERIDIANS_CATALOG,
  REALM_STAGES,
  generateDynamicCompanion,
  rollSpiritRoot,
} from "../data/cultivationData";
import {
  ActiveEncounter,
  CultivationPathId,
  EncounterChoice,
  PlayerState,
} from "../types/game";
import {
  CAVE_ARRAY_BONUS_CAP,
  computeDerivedStats,
  meditationSecondsCultivation,
  realmScaledCultivation,
} from "../utils/gameCalculations";
import { withChronicle } from "../utils/chronicle";
import { inkAudio } from "../utils/sound";
import type { HandlerCtx } from "./types";

export const handleResolveEncounter = (ctx: HandlerCtx, 
  encounter: ActiveEncounter,
  choice: EncounterChoice
): string => {
  inkAudio.playChime(659.25, 0.22);
  const now = Date.now();
  let itemNote = "";

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const nextInventory = { ...prev.inventory };

    if (choice.rewardType !== "none" && choice.rewardName) {
      const matched = Object.values(ITEMS_CATALOG).find((i) => i.name === choice.rewardName);
      if (matched) {
        nextInventory[matched.id] = (nextInventory[matched.id] ?? 0) + 1;
        itemNote = `，获得【${matched.name}】`;
      } else if (choice.rewardType === "herb") {
        nextInventory.herb_dewgrass = (nextInventory.herb_dewgrass ?? 0) + 1;
        itemNote = "，获得【凝露草】";
      } else if (choice.rewardType === "ore") {
        nextInventory.ore_black_iron = (nextInventory.ore_black_iron ?? 0) + 1;
        itemNote = "，获得【玄铁精金】";
      } else if (choice.rewardType === "pill") {
        nextInventory.pill_gather_qi = (nextInventory.pill_gather_qi ?? 0) + 1;
        itemNote = "，获得【聚气丹】";
      }
    }

    let nextProfiles = { ...(prev.companionProfiles ?? {}) };
    const nextCompanions = { ...prev.companions };
    if (choice.rewardType === "affinity") {
      const keys = Object.keys(nextCompanions);
      if (Object.keys(nextProfiles).length < 12 && (keys.length === 0 || Math.random() < 0.6)) {
        const existingNames = new Set(Object.values(nextProfiles).map((c) => c.name));
        const created = generateDynamicCompanion(
          prev.realmIndex,
          encounter.region,
          existingNames
        );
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
        itemNote = `，并结识新道友【${created.profile.name}】`;
      } else if (keys.length > 0) {
        const randKey = keys[Math.floor(Math.random() * keys.length)];
        const target = nextCompanions[randKey];
        if (target) {
          const canAdvance =
            (target.realmIndex ?? 0) < Math.min(REALM_STAGES.length - 1, prev.realmIndex + 1) &&
            Math.random() < 0.5;
          nextCompanions[randKey] = {
            ...target,
            affinity: target.affinity + 12,
            realmIndex: canAdvance ? (target.realmIndex ?? 0) + 1 : target.realmIndex ?? 0,
          };
          const compDef = nextProfiles[randKey];
          itemNote = `，与【${compDef?.name ?? "道友"}】羁绊 +12${
            canAdvance ? "（对方亦趁势破境）" : ""
          }`;
        }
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
      cultivation: Math.max(0, prev.cultivation + scaledCultivationDelta),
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

    const logLine = `【${encounter.title}】择「${choice.label}」：${choice.outcomeText}${itemNote}`;
    return withChronicle(updated, "奇遇", logLine, 1);
  });

  return `${choice.outcomeText}${itemNote}`;
};

export const handleManualMeditate = (ctx: HandlerCtx, ) => {
  inkAudio.playChime(440, 0.18, 0.04);
  const gain = Math.round(ctx.derived.qiPerSecond * 4);
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const cap = d.currentRealm.requiredCultivation * 1.25;
    return {
      ...prev,
      cultivation: Math.min(cap, prev.cultivation + gain),
    };
  });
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

export const handleUseItem = (ctx: HandlerCtx, itemId: string): string => {
  const item = ITEMS_CATALOG[itemId];
  if (!item || (ctx.state.inventory[itemId] ?? 0) <= 0) return "行囊中已无此物。";

  const mult = 1 + ctx.derived.pillEffectBonusPct / 100;
  // 第 7 步：丹药修为 = 当前阶 required × cultivationPct（旧固定 cultivationGain 不再用于结算）。
  const cultAdd = Math.round(
    realmScaledCultivation(ctx.derived.currentRealm.requiredCultivation, item.cultivationPct ?? 0) *
      mult
  );
  const hpAdd = Math.round(
    ((item.hpRestorePct ?? 0) * ctx.derived.effectiveMaxHp + (item.hpRestore ?? 0)) * mult
  );
  const insightAdd = item.insightBoost ?? 0;
  const lifespanAdd = item.lifespanBoost ?? (itemId === "herb_lingzhi" ? 25 : 0);

  const parts: string[] = [];
  if (cultAdd > 0) parts.push(`修为 +${cultAdd}`);
  if (hpAdd > 0) parts.push(`气血回复 ${hpAdd}`);
  if (insightAdd > 0) parts.push(`悟性 +${insightAdd}`);
  if (lifespanAdd > 0) parts.push(`寿元上限 +${lifespanAdd} 年`);

  const msg = `服食炼化【${item.name}】：${parts.join("，") || "灵气入脉，神清气爽"}！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const d = computeDerivedStats(prev);
    const nextInv = { ...prev.inventory };
    nextInv[itemId] = Math.max(0, (nextInv[itemId] ?? 0) - 1);
    return withChronicle(
      {
        ...prev,
        cultivation: prev.cultivation + cultAdd,
        hp: Math.min(d.effectiveMaxHp, prev.hp + hpAdd),
        insight: prev.insight + insightAdd,
        maxLifespan: prev.maxLifespan + lifespanAdd,
        inventory: nextInv,
      },
      "修行",
      msg
    );
  });
  inkAudio.playChime(lifespanAdd > 0 ? 783.99 : 659.25, 0.22);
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
    const nextInventory = { ...prev.inventory };
    if (matched) {
      nextInventory[matched.id] = (nextInventory[matched.id] ?? 0) + 1;
    }
    const updated: PlayerState = {
      ...prev,
      cultivation: prev.cultivation + rewardCultivation,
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
