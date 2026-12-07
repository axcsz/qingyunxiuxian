// 炼丹 / 采药 / 法宝精炼 / 行囊买卖 / 法装。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  ALCHEMY_RECIPES,
  ARTIFACT_TIER_NAMES,
  DHARMA_GEAR_CATALOG,
  HERB_GARDENS_CATALOG,
  ITEMS_CATALOG,
} from "../data/cultivationData";
import {
  PlayerState,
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
  const quality = success
    ? rollPillQuality(ctx.state.alchemyLevel, recipe.minAlchemyLevel, ctx.state.furnaceTierIndex)
    : "中品";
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
  const msg = cfg.tierUp
    ? `地火融铸太乙陨铁，本命法宝【${ctx.state.artifact.name}】灵光暴涨，品阶晋升！`
    : `本命法宝【${ctx.state.artifact.name}】吸纳矿精，攻伐与护体威能再进一层！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInv = { ...prev.inventory };
    nextInv[oreId] = Math.max(0, (nextInv[oreId] ?? 0) - 1);
    const nextTier = cfg.tierUp
      ? Math.min(ARTIFACT_TIER_NAMES.length - 1, prev.artifact.tierIndex + 1)
      : prev.artifact.tierIndex;

    const updated: PlayerState = {
      ...prev,
      spiritStones: Math.max(0, prev.spiritStones - cfg.stones),
      inventory: nextInv,
      artifact: {
        ...prev.artifact,
        tierIndex: nextTier,
        level: prev.artifact.level + cfg.lvl,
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

export const handleBuyItem = (ctx: HandlerCtx, itemId: string) => {
  const item = ITEMS_CATALOG[itemId];
  if (!item) return;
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
};

export const handleSellItem = (ctx: HandlerCtx, itemId: string, qty: number): string => {
  const item = ITEMS_CATALOG[itemId];
  const owned = ctx.state.inventory[itemId] ?? 0;
  const sellCount = Math.min(qty, owned);
  if (!item || sellCount <= 0) return "行囊中无此物可售。";
  // 丹药按品质结算：先卖低品质，单价 = 坊市价 × 品质价格倍率 × 0.6（下限 5 灵石）。
  let totalGain = 0;
  let soldNote = "";
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const curOwned = prev.inventory[itemId] ?? 0;
    const actual = Math.min(sellCount, curOwned);
    if (actual <= 0) return prev;
    let gain = 0;
    let nextQualityCounts = prev.pillQualityCounts;
    if (item.category === "pill") {
      const { counts, taken } = takePillQuality(
        prev.pillQualityCounts,
        prev.inventory,
        itemId,
        actual,
        QUALITY_ORDER
      );
      nextQualityCounts = counts;
      for (const t of taken) {
        gain +=
          Math.max(5, Math.floor(item.price * qualityPriceMultiplier(t.quality) * 0.6)) * t.qty;
      }
      soldNote = taken.map((t) => `${t.quality}×${t.qty}`).join("、");
    } else {
      gain = Math.max(5, Math.floor(item.price * 0.6)) * actual;
    }
    totalGain = gain;
    return {
      ...prev,
      spiritStones: prev.spiritStones + gain,
      inventory: {
        ...prev.inventory,
        [itemId]: curOwned - actual,
      },
      pillQualityCounts: nextQualityCounts,
    };
  });
  inkAudio.playChime(659.25, 0.16);
  return item.category === "pill" && soldNote
    ? `典当【${item.name}】（${soldNote}），获灵石 +${totalGain} 枚。`
    : `典当【${item.name}】x${sellCount}，获灵石 +${totalGain} 枚。`;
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
