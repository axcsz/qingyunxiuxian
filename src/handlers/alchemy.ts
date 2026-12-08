// 炼丹 / 采药 / 法宝精炼 / 行囊买卖 / 法装。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  ALCHEMY_RECIPES,
  ARTIFACT_TIER_NAMES,
  DHARMA_GEAR_CATALOG,
  HERB_GARDENS_CATALOG,
  ITEMS_CATALOG,
  REALM_STAGES,
} from "../data/cultivationData";
import {
  PlayerState,
  ARTIFACT_TIER_INDEX_REFINE_CAP,
} from "../types/game";
import {
  MAX_ALCHEMY_LEVEL,
  alchemySuccessRate,
} from "../utils/gameCalculations";
import { pillGradeOf } from "../utils/pillGrade";
import {
  FURNACE_TIERS,
  QUALITY_ORDER,
  addPillQualityCounts,
  furnaceTierOf,
  qualityPriceMultiplier,
  rollPillQuality,
  rollPillTribulation,
  takePillQuality,
} from "../utils/pillQuality";
import { withChronicle } from "../utils/chronicle";
import { inkAudio } from "../utils/sound";
import type { HandlerCtx } from "./types";

export const handleBrewPill = (ctx: HandlerCtx, recipeId: string): { success: boolean; message: string } => {
  const recipe = ALCHEMY_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { success: false, message: "丹方有误。" };

  const rate = alchemySuccessRate(recipe.baseSuccessRate, ctx.derived.alchemySuccessBonus);
  const success = Math.random() * 100 <= rate;
  const doubleYield = success && ctx.derived.isAlchemyPath && Math.random() < 0.25;
  const qty = success ? (doubleYield ? 2 : 1) : 0;

  // 炼成掷品质（2026-12-07）：丹道等级 + 炼丹炉品级决定下/中/上/极品；一炉同批同品质。
  const pill = ITEMS_CATALOG[recipe.pillId];
  const pillGrade = pill ? pillGradeOf(pill) : 1;
  // 审计 2-高-1c：配方按境界分段解锁——丹药品阶（1–9 品）须 ≤ 玩家境界档
  // （炼气 1 档 … 渡劫 9 档，真仙 10 档可炼全部）；开局仅 1 品丹方可用。
  if (pillGrade > ctx.derived.currentRealm.tier) {
    const needMajor =
      REALM_STAGES.find((s) => s.tier === pillGrade)?.major ?? `第 ${pillGrade} 档境界`;
    return {
      success: false,
      message: `【${recipe.name}】乃 ${pillGrade}品丹方，需境界达到【${needMajor}】方可参悟炼制。`,
    };
  }
  const quality = success
    ? rollPillQuality(ctx.state.alchemyLevel, recipe.minAlchemyLevel, ctx.state.furnaceTierIndex)
    : "中品";
  // 审计 1-H2：成丹前校验丹道等级、材料数量、灵石余额，任一不满足即拒绝（不扣材料/灵石）。
  if (ctx.state.alchemyLevel < recipe.minAlchemyLevel) {
    return {
      success: false,
      message: `【${recipe.name}】需丹道 ${recipe.minAlchemyLevel} 阶方可炼制，当前丹道 ${ctx.state.alchemyLevel} 阶。`,
    };
  }
  const missingIng = recipe.ingredients.find(
    (ing) => (ctx.state.inventory[ing.itemId] ?? 0) < ing.count
  );
  if (missingIng) {
    const itemName = ITEMS_CATALOG[missingIng.itemId]?.name ?? missingIng.itemId;
    return {
      success: false,
      message: `炼制【${recipe.name}】缺【${itemName}】（需 ${missingIng.count}，现有 ${ctx.state.inventory[missingIng.itemId] ?? 0}）。`,
    };
  }
  if (ctx.state.spiritStones < recipe.spiritStoneCost) {
    return {
      success: false,
      message: `炼制【${recipe.name}】需 ${recipe.spiritStoneCost} 枚灵石，当前灵石不足。`,
    };
  }
  // 丹雷劫（7 品及以上）：成丹后按境界档与品阶之差判定，失败则丹毁人伤。
  const tribulationHit = success && pillGrade >= 7;
  const tribulationPassed = tribulationHit
    ? rollPillTribulation(ctx.derived.currentRealm.tier, pillGrade)
    : true;
  const hpLoss = tribulationHit && !tribulationPassed
    ? Math.max(1, Math.floor(ctx.derived.effectiveMaxHp * 0.2))
    : 0;
  const finalQty = tribulationPassed ? qty : 0;

  let msg: string;
  if (!success) {
    msg = `火候微失，炉中传来一声闷响，【${recipe.name}】化作一捧焦灰。`;
  } else if (!tribulationPassed) {
    msg = `丹成之际丹雷劫骤降，九道雷火劈落丹鼎！未能扛过雷劫，【${recipe.name}】毁于雷火，气血 -${hpLoss}。`;
  } else if (doubleYield) {
    msg = tribulationHit
      ? `炉盖轻启，祥云绕鼎！触发【丹修】一炉双丹奇效，丹成之际丹雷劫降临，硬扛雷火而丹不毁，炼成【${recipe.name}】两枚（${quality}）！`
      : `炉盖轻启，祥云绕鼎！触发【丹修】一炉双丹奇效，炼成【${recipe.name}】两枚（${quality}）！`
  } else {
    msg = tribulationHit
      ? `炉盖轻启，丹香四溢！丹成之际丹雷劫降临，硬扛雷火而丹不毁，成功炼成【${recipe.name}】一枚（${quality}）。`
      : `炉盖轻启，丹香四溢！成功炼成【${recipe.name}】一枚（${quality}）。`
  }

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInv = { ...prev.inventory };
    for (const ing of recipe.ingredients) {
      nextInv[ing.itemId] = Math.max(0, (nextInv[ing.itemId] ?? 0) - ing.count);
    }

    // 第 7 步：丹道等级上限 30 级；到顶后不再涨经验（旧档超限由 migrateState 钳制）。
    let nextAlchExp = prev.alchemyExp + (success ? (doubleYield ? 50 : 35) : 15);
    let nextAlchLevel = prev.alchemyLevel;
    if (nextAlchLevel < MAX_ALCHEMY_LEVEL && nextAlchExp >= nextAlchLevel * 100) {
      nextAlchExp -= nextAlchLevel * 100;
      nextAlchLevel += 1;
    }
    if (nextAlchLevel >= MAX_ALCHEMY_LEVEL) nextAlchExp = 0;

    let nextQualityCounts = prev.pillQualityCounts;
    if (finalQty > 0) {
      nextInv[recipe.pillId] = (nextInv[recipe.pillId] ?? 0) + finalQty;
      nextQualityCounts = addPillQualityCounts(nextQualityCounts, recipe.pillId, quality, finalQty);
    }

    const updated: PlayerState = {
      ...prev,
      spiritStones: Math.max(0, prev.spiritStones - recipe.spiritStoneCost),
      inventory: nextInv,
      pillQualityCounts: nextQualityCounts,
      alchemyExp: nextAlchExp,
      alchemyLevel: nextAlchLevel,
      hp: tribulationHit && !tribulationPassed ? Math.max(15, prev.hp - hpLoss) : prev.hp,
    };
    return withChronicle(updated, "丹器", msg, tribulationHit && !tribulationPassed ? 1 : 0);
  });

  inkAudio.playChime(success && tribulationPassed ? 659.25 : 220, 0.25);
  return { success: success && tribulationPassed, message: msg };
};

/** 炼丹炉升级（2026-12-07）：法器→仙器共五档，灵石一次一档；炉子越好，炼成高品质的概率越高。 */
export const handleUpgradeFurnace = (ctx: HandlerCtx): string => {
  const cur = Math.min(FURNACE_TIERS.length - 1, Math.max(0, ctx.state.furnaceTierIndex ?? 0));
  if (cur >= FURNACE_TIERS.length - 1) return "丹鼎已至仙器极境，无可再升。";
  const next = FURNACE_TIERS[cur + 1];
  if (ctx.state.spiritStones < next.upgradeCost) {
    return `升鼎需 ${next.upgradeCost} 枚灵石，当前灵石不足。`;
  }
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - next.upgradeCost,
        furnaceTierIndex: cur + 1,
      },
      "丹器",
      `以灵石重铸丹鼎，【${furnaceTierOf(cur).name}】升为【${next.name}】（${next.tier}），成丹品质更上一层！`
    );
  });
  inkAudio.playPentatonicAscend();
  return `丹鼎升为【${next.name}】（${next.tier}）！`;
};

export const handleGatherHerbs = (ctx: HandlerCtx, gardenId: string): string => {
  const garden = HERB_GARDENS_CATALOG.find((g) => g.id === gardenId);
  if (!garden) return "未寻得该处药圃。";
  if (ctx.state.realmIndex < garden.minRealmIndex) {
    return `境界不足，需达到【${garden.regionLabel}】方可入内采撷。`;
  }
  const now = Date.now();
  const waitMs = 12_000 - (now - (ctx.state.lastGatherAt ?? 0));
  if (waitMs > 0) {
    return `山间灵草尚在吐露生息，请于 ${Math.ceil(waitMs / 1000)} 秒后再行采药。`;
  }
  if (ctx.state.spiritStones < garden.stoneCost) {
    return `需 ${garden.stoneCost} 枚灵石作向导/避瘴资费。`;
  }

  const extraAlchemyYield = ctx.derived.isAlchemyPath ? 1 : 0;
  const totalCount =
    garden.yieldMin +
    Math.floor(Math.random() * (garden.yieldMax - garden.yieldMin + 1)) +
    extraAlchemyYield;
  const totalWeight = garden.herbs.reduce((s, h) => s + h.weight, 0);
  const harvestedIds: string[] = [];

  for (let i = 0; i < totalCount; i++) {
    let roll = Math.random() * totalWeight;
    let picked = garden.herbs[0].itemId;
    for (const h of garden.herbs) {
      roll -= h.weight;
      if (roll <= 0) {
        picked = h.itemId;
        break;
      }
    }
    harvestedIds.push(picked);
  }

  const counts: Record<string, number> = {};
  for (const id of harvestedIds) {
    counts[id] = (counts[id] ?? 0) + 1;
  }
  const summaryParts = Object.entries(counts).map(
    ([id, c]) => `${ITEMS_CATALOG[id]?.name ?? id}×${c}`
  );
  const msg = `赴【${garden.name}】采药归来${
    extraAlchemyYield > 0 ? "（丹修灵觉额外采得 +1 株）" : ""
  }：收获 ${summaryParts.join("、")}！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInv = { ...prev.inventory };
    for (const id of harvestedIds) {
      nextInv[id] = (nextInv[id] ?? 0) + 1;
    }
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - garden.stoneCost,
        lastGatherAt: now,
        inventory: nextInv,
      },
      "采药",
      msg,
      0
    );
  });
  inkAudio.playChime(587.33, 0.2);
  return msg;
};

export const handleRefineArtifact = (ctx: HandlerCtx, 
  oreId: "ore_black_iron" | "ore_star_sand" | "ore_meteor_iron"
): { success: boolean; message: string } => {
  const costMap = {
    ore_black_iron: { stones: 30, atk: 12, def: 6, lvl: 1, ward: 0, tierUp: false },
    ore_star_sand: { stones: 80, atk: 28, def: 14, lvl: 2, ward: 2, tierUp: false },
    ore_meteor_iron: { stones: 180, atk: 65, def: 35, lvl: 3, ward: 4, tierUp: true },
  };
  const cfg = costMap[oreId];
  // 审计 1-H3：精炼前校验矿石与灵石，扣费后再结算（等级上限由精炼封顶一批做）。
  const oreName = ITEMS_CATALOG[oreId]?.name ?? oreId;
  if ((ctx.state.inventory[oreId] ?? 0) < 1) {
    return { success: false, message: `精炼需消耗 1 枚【${oreName}】，行囊中暂无。` };
  }
  if (ctx.state.spiritStones < cfg.stones) {
    return { success: false, message: `精炼需 ${cfg.stones} 枚灵石，当前灵石不足。` };
  }
  // 审计 2-中-6 / 3-L1：精炼按品阶封顶（凡器+3 / 灵器+5 / 法宝+7 / 古宝+9 / 仙器+12，
  // 见 ARTIFACT_TIER_INDEX_REFINE_CAP）。非晋升精炼不得超过本阶上限；陨铁晋升品阶时
  // 重数以新品阶上限为限（多余部分不累计）——否则在低阶练满后将永远无法晋升（新上限
  // 每阶只 +2，重数一次 +3）。到上限后拒绝并明示上限与晋升出路。
  const curTier = ctx.state.artifact.tierIndex;
  const nextTier = cfg.tierUp
    ? Math.min(ARTIFACT_TIER_NAMES.length - 1, curTier + 1)
    : curTier;
  const cap = ARTIFACT_TIER_INDEX_REFINE_CAP[nextTier] ?? 12;
  const curLevel = ctx.state.artifact.level;
  const isTierUp = cfg.tierUp && nextTier > curTier;
  if (!isTierUp && curLevel + cfg.lvl > cap) {
    const tierName = ARTIFACT_TIER_NAMES[curTier];
    return {
      success: false,
      message:
        curTier < ARTIFACT_TIER_NAMES.length - 1
          ? `【${ctx.state.artifact.name}】已至【${tierName}】+${cap} 重上限，无法再以此法精炼；以太乙陨铁重铸可晋升品阶、抬高上限。`
          : `【${ctx.state.artifact.name}】已至仙器 +${cap} 重极致，无法再精炼。`,
    };
  }
  const newLevel = isTierUp ? Math.min(curLevel + cfg.lvl, cap) : curLevel + cfg.lvl;
  const clampedNote =
    isTierUp && newLevel < curLevel + cfg.lvl
      ? `灵纹已臻新品阶 +${cap} 重上限。`
      : "";
  const msg = cfg.tierUp
    ? `地火融铸太乙陨铁，本命法宝【${ctx.state.artifact.name}】灵光暴涨，品阶晋升！${clampedNote}`
    : `本命法宝【${ctx.state.artifact.name}】吸纳矿精，攻伐与护体威能再进一层！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInv = { ...prev.inventory };
    nextInv[oreId] = Math.max(0, (nextInv[oreId] ?? 0) - 1);
    const prevNextTier = cfg.tierUp
      ? Math.min(ARTIFACT_TIER_NAMES.length - 1, prev.artifact.tierIndex + 1)
      : prev.artifact.tierIndex;
    const prevCap = ARTIFACT_TIER_INDEX_REFINE_CAP[prevNextTier] ?? 12;
    const prevIsTierUp = cfg.tierUp && prevNextTier > prev.artifact.tierIndex;
    // 写时复核上限（快照已校验，此处防 stale 快照越过上限）：非晋升精炼超限则不执行。
    if (!prevIsTierUp && prev.artifact.level + cfg.lvl > prevCap) return prev;

    const updated: PlayerState = {
      ...prev,
      spiritStones: Math.max(0, prev.spiritStones - cfg.stones),
      inventory: nextInv,
      artifact: {
        ...prev.artifact,
        tierIndex: prevNextTier,
        level: prevIsTierUp
          ? Math.min(prev.artifact.level + cfg.lvl, prevCap)
          : prev.artifact.level + cfg.lvl,
        attackBonus: prev.artifact.attackBonus + cfg.atk,
        defenseBonus: prev.artifact.defenseBonus + cfg.def,
        tribulationWard: prev.artifact.tribulationWard + cfg.ward,
      },
    };
    return withChronicle(updated, "丹器", msg, 0);
  });

  inkAudio.playPentatonicAscend();
  return { success: true, message: msg };
};

export const handleBuyItem = (ctx: HandlerCtx, itemId: string): { success: boolean; message: string } => {
  const item = ITEMS_CATALOG[itemId];
  if (!item) return { success: false, message: "未寻得此物。" };
  // 审计 4-中-12：购买失败须返回明确原因——旧实现灵石不足时静默 return prev，
  // 组件却照常显示“购买成功”（假成功文案）。此处先由快照校验，失败直接返回
  // 原因；成功文案同样由快照算出，不依赖 updater。
  if (ctx.state.spiritStones < item.price) {
    return {
      success: false,
      message: `灵石不足 ${item.price} 枚（当前 ${ctx.state.spiritStones} 枚），未能购得【${item.name}】。`,
    };
  }
  ctx.setGameState((prev) => {
    if (!prev || prev.spiritStones < item.price) return prev;
    return {
      ...prev,
      spiritStones: prev.spiritStones - item.price,
      inventory: {
        ...prev.inventory,
        [itemId]: (prev.inventory[itemId] ?? 0) + 1,
      },
    };
  });
  inkAudio.playChime(587.33, 0.16);
  return { success: true, message: `花费 ${item.price} 灵石购得【${item.name}】。` };
};

export const handleSellItem = (ctx: HandlerCtx, itemId: string, qty: number): string => {
  const item = ITEMS_CATALOG[itemId];
  const owned = ctx.state.inventory[itemId] ?? 0;
  const sellCount = Math.min(qty, owned);
  if (!item || sellCount <= 0) return "行囊中无此物可售。";
  // 审计 3-M4：典当结算须在 updater 外由快照算出（同 3-H2 根因）——旧实现把
  // 到账灵石 totalGain 与品质明细 soldNote 写在 updater 内再同步返回，
  // React 19 下返回文案里的到账恒为 0。takePillQuality 是纯函数，快照与
  // updater 内 prev 同值时结果一致；updater 内只按定案执行扣减与入账。
  // 丹药按品质结算：先卖低品质，单价 = 坊市价 × 品质价格倍率 × 0.6（下限 5 灵石）。
  let totalGain = 0;
  let soldNote = "";
  let nextQualityCounts = ctx.state.pillQualityCounts;
  if (item.category === "pill") {
    const { counts, taken } = takePillQuality(
      ctx.state.pillQualityCounts,
      ctx.state.inventory,
      itemId,
      sellCount,
      QUALITY_ORDER
    );
    nextQualityCounts = counts;
    for (const t of taken) {
      totalGain +=
        Math.max(5, Math.floor(item.price * qualityPriceMultiplier(t.quality) * 0.6)) * t.qty;
    }
    soldNote = taken.map((t) => `${t.quality}×${t.qty}`).join("、");
  } else {
    totalGain = Math.max(5, Math.floor(item.price * 0.6)) * sellCount;
  }
  const msg =
    item.category === "pill" && soldNote
      ? `典当【${item.name}】（${soldNote}），获灵石 +${totalGain} 枚。`
      : `典当【${item.name}】x${sellCount}，获灵石 +${totalGain} 枚。`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const curOwned = prev.inventory[itemId] ?? 0;
    const actual = Math.min(sellCount, curOwned);
    if (actual <= 0) return prev;
    return {
      ...prev,
      spiritStones: prev.spiritStones + totalGain,
      inventory: {
        ...prev.inventory,
        [itemId]: curOwned - actual,
      },
      pillQualityCounts: nextQualityCounts,
    };
  });
  inkAudio.playChime(659.25, 0.16);
  return msg;
};

export const handleEquipGear = (ctx: HandlerCtx, gearId: string): string => {
  const def = DHARMA_GEAR_CATALOG.find((g) => g.id === gearId);
  const owned = (ctx.state.gear ?? {})[gearId];
  if (!def || !owned) return "行囊中尚未拥有此护道法装。";

  const nextEquipped = !owned.equipped;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextGear = { ...(prev.gear ?? {}) };
    if (nextEquipped) {
      for (const [id, entry] of Object.entries(nextGear)) {
        const itemDef = DHARMA_GEAR_CATALOG.find((g) => g.id === id);
        if (itemDef?.slot === def.slot && entry.equipped) {
          nextGear[id] = { ...entry, equipped: false };
        }
      }
    }
    nextGear[gearId] = { ...owned, equipped: nextEquipped };
    return { ...prev, gear: nextGear };
  });
  inkAudio.playChime(587.33, 0.18);
  return nextEquipped ? `已穿戴【${def.name}】护身！` : `已卸下【${def.name}】。`;
};

export const handleUpgradeGear = (ctx: HandlerCtx, gearId: string): string => {
  const def = DHARMA_GEAR_CATALOG.find((g) => g.id === gearId);
  const owned = (ctx.state.gear ?? {})[gearId];
  if (!def || !owned) return "尚未拥有该法装。";
  if (owned.level >= 10) return `【${def.name}】已祭炼至十重圆满。`;

  const oreId = owned.level >= 5 ? "ore_star_sand" : "ore_black_iron";
  const oreName = ITEMS_CATALOG[oreId]?.name ?? "矿精";
  const stoneCost = owned.level * 45;
  if ((ctx.state.inventory[oreId] ?? 0) < 1) {
    return `祭炼需消耗 1 枚【${oreName}】。`;
  }
  if (ctx.state.spiritStones < stoneCost) {
    return `灵石不足 ${stoneCost} 枚。`;
  }

  const msg = `以${oreName}融铸法纹，【${def.name}】升至 ${owned.level + 1} 重！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const cur = (prev.gear ?? {})[gearId];
    if (!cur) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - stoneCost,
        inventory: {
          ...prev.inventory,
          [oreId]: Math.max(0, (prev.inventory[oreId] ?? 0) - 1),
        },
        gear: {
          ...(prev.gear ?? {}),
          [gearId]: { ...cur, level: Math.min(10, cur.level + 1) },
        },
      },
      "丹器",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleBuyGear = (ctx: HandlerCtx, gearId: string): string => {
  const def = DHARMA_GEAR_CATALOG.find((g) => g.id === gearId);
  if (!def) return "未寻得此法装。";
  if (ctx.state.spiritStones < def.price) return `灵石不足 ${def.price} 枚。`;

  const existing = (ctx.state.gear ?? {})[gearId];
  if (existing && existing.level >= 10) {
    return `【${def.name}】已达十重极境，无需重复购置。`;
  }

  const slotBusy = Object.entries(ctx.state.gear ?? {}).some(([id, entry]) => {
    if (!entry.equipped) return false;
    return DHARMA_GEAR_CATALOG.find((g) => g.id === id)?.slot === def.slot;
  });

  const msg = existing
    ? `再购【${def.name}】相融灵纹，法装晋升至 ${existing.level + 1} 重！`
    : `斥资 ${def.price} 灵石购入护道法装【${def.name}】${!slotBusy ? "（已自动穿戴）" : ""}！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const cur = (prev.gear ?? {})[gearId];
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - def.price,
        gear: {
          ...(prev.gear ?? {}),
          [gearId]: cur
            ? { ...cur, level: Math.min(10, cur.level + 1) }
            : { gearId, level: 1, equipped: !slotBusy },
        },
      },
      "丹器",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};
