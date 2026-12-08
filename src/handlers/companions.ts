// 道友：结识、赠礼、切磋、双修、论道、聊天。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  ITEMS_CATALOG,
  REALM_STAGES,
  generateDynamicCompanion,
} from "../data/cultivationData";
import {
  CompanionRelation,
} from "../types/game";
import { withChronicle } from "../utils/chronicle";
import { capCultivationToRealm } from "../utils/gameCalculations";
import { inkAudio } from "../utils/sound";
import type { HandlerCtx } from "./types";

/** 道友互动（切磋/双修/论道）共享冷却（审计 3-M2：原无冷却无消耗可无限刷）。 */
export const COMPANION_INTERACT_COOLDOWN_MS = 30_000;

/** 互动冷却剩余毫秒（≤0 表示可互动）。 */
const companionCooldownRemaining = (lastAt: number | undefined, now: number): number =>
  COMPANION_INTERACT_COOLDOWN_MS - (now - (lastAt ?? 0));

export const handleSeekCompanion = (ctx: HandlerCtx, ): string => {
  if (ctx.state.spiritStones < 35) return "灵石不足 35 枚。";
  const existingProfiles = ctx.state.companionProfiles ?? {};
  const existingNames = new Set(Object.values(existingProfiles).map((c) => c.name));

  if (Object.keys(existingProfiles).length >= 16) {
    const msg = "道友遍天下！你设茶宴款待旧友，诸位道友羁绊齐升 +6。";
    ctx.setGameState((prev) => {
      if (!prev) return prev;
      const nextCompanions: Record<string, CompanionRelation> = {};
      for (const [id, rel] of Object.entries(prev.companions)) {
        const nextAff = rel.affinity + 6;
        nextCompanions[id] = {
          ...rel,
          affinity: nextAff,
          isDaoPartner: nextAff >= 150,
        };
      }
      return withChronicle(
        {
          ...prev,
          spiritStones: prev.spiritStones - 35,
          companions: nextCompanions,
        },
        "道侣",
        msg
      );
    });
    inkAudio.playChime(587.33, 0.2);
    return msg;
  }

  const created = generateDynamicCompanion(
    ctx.state.realmIndex,
    ctx.state.currentRegion,
    existingNames
  );
  const stage = REALM_STAGES[created.initialRealmIndex] ?? REALM_STAGES[0];
  const msg = `于【${ctx.state.currentRegion}】云游访道，喜逢【${created.profile.name}】（${stage.major}${stage.minor} · ${created.profile.title}），互换传音玉简！`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        spiritStones: prev.spiritStones - 35,
        companionProfiles: {
          ...(prev.companionProfiles ?? {}),
          [created.profile.id]: created.profile,
        },
        companions: {
          ...prev.companions,
          [created.profile.id]: {
            companionId: created.profile.id,
            affinity: 24,
            realmIndex: created.initialRealmIndex,
            isDaoPartner: false,
            lastMood: "投契",
            history: [
              {
                role: "companion" as const,
                text: `初逢${prev.name}道友，见君神华内敛，今后不妨常相往来论道。`,
              },
            ],
          },
        },
      },
      "道侣",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleGiftCompanion = (ctx: HandlerCtx, companionId: string, itemId: string): string => {
  const comp = ctx.state.companionProfiles?.[companionId];
  const item = ITEMS_CATALOG[itemId];
  if (!comp || !item) return "赠礼有误。";
  // 审计 3-L14：赠礼须行囊中确有此物（UI 只列出余量 > 0 的灵物）。
  if ((ctx.state.inventory[itemId] ?? 0) < 1) return `行囊中已无【${item.name}】可赠。`;
  const isFavored = item.category === comp.favoredCategory;
  const gain = (item.affinityBoost ?? 10) + (isFavored ? 12 : 0);
  const msg = `向${comp.name}赠予【${item.name}】${isFavored ? "（正合心意！）" : ""}，羁绊 +${gain}。`;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInv = { ...prev.inventory };
    nextInv[itemId] = Math.max(0, (nextInv[itemId] ?? 0) - 1);
    const rel = prev.companions[companionId];
    const nextAff = (rel?.affinity ?? 0) + gain;
    return withChronicle(
      {
        ...prev,
        inventory: nextInv,
        companions: {
          ...prev.companions,
          [companionId]: {
            ...rel,
            affinity: nextAff,
            isDaoPartner: nextAff >= 150,
            lastMood: isFavored ? "甚喜" : "欣然",
          },
        },
      },
      "道侣",
      msg
    );
  });
  inkAudio.playChime(659.25, 0.2);
  return msg;
};

export const handleSparCompanion = (ctx: HandlerCtx, companionId: string): string => {
  const comp = ctx.state.companionProfiles?.[companionId];
  // 审计 3-L14：无此道友时给明确反馈（原返回空串，界面无任何提示）。
  if (!comp) return "未寻得该道友。";
  // 审计 3-M2：切磋/双修/论道共享 30 秒互动冷却。
  const interactNow = Date.now();
  const interactWait = companionCooldownRemaining(ctx.state.lastCompanionInteractAt, interactNow);
  if (interactWait > 0) {
    return `道友间互动刚毕，须调息 ${Math.ceil(interactWait / 1000)} 秒方可再叙。`;
  }
  const rel = ctx.state.companions[companionId];
  const curCompRealm = rel?.realmIndex ?? 0;
  const canCompLevelUp =
    curCompRealm < Math.min(REALM_STAGES.length - 1, ctx.state.realmIndex + 1) &&
    Math.random() < 0.38;
  const nextCompRealmIdx = canCompLevelUp ? curCompRealm + 1 : curCompRealm;
  const nextCompStage = REALM_STAGES[nextCompRealmIdx];

  const cultGain = 65 + ctx.derived.currentRealm.tier * 35;
  const msg = `与${comp.name}切磋十余合，彼此印证招式，修为 +${cultGain}，羁绊 +8${
    canCompLevelUp && nextCompStage
      ? `；${comp.name}亦乘势破境至【${nextCompStage.major}·${nextCompStage.minor}】！`
      : "。"
  }`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5 同口径：写时复核互动冷却，同快照双调不重复发奖。
    if (companionCooldownRemaining(prev.lastCompanionInteractAt, interactNow) > 0) return prev;
    const prevRel = prev.companions[companionId];
    return withChronicle(
      {
        ...prev,
        // 审计 3-M2：切磋修为同样过 1.25× 境界上限。
        cultivation: capCultivationToRealm(
          prev.cultivation + cultGain,
          REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0
        ),
        insight: prev.insight + 1,
        lastCompanionInteractAt: interactNow,
        companions: {
          ...prev.companions,
          [companionId]: {
            ...prevRel,
            affinity: (prevRel?.affinity ?? 0) + 8,
            realmIndex: nextCompRealmIdx,
            lastMood: canCompLevelUp ? "畅快" : "赞许",
          },
        },
      },
      "道侣",
      msg
    );
  });
  inkAudio.playChime(523.25, 0.2);
  return msg;
};

export const handleCoCultivate = (ctx: HandlerCtx, companionId: string): string => {
  const comp = ctx.state.companionProfiles?.[companionId];
  // 审计 3-L14：无此道友时给明确反馈（原返回空串）。
  if (!comp) return "未寻得该道友。";
  // 审计 3-M2：与切磋/论道共享互动冷却。
  const interactNow = Date.now();
  const interactWait = companionCooldownRemaining(ctx.state.lastCompanionInteractAt, interactNow);
  if (interactWait > 0) {
    return `道友间互动刚毕，须调息 ${Math.ceil(interactWait / 1000)} 秒方可再叙。`;
  }
  const rel = ctx.state.companions[companionId];
  // 审计 3-M2：双修须羁绊 ≥ 80（UI 按钮在羁绊 < 80 时禁用，handler 侧复核；冷却另批）。
  const affinity = rel?.affinity ?? 0;
  if (affinity < 80) {
    return `与${comp.name}羁绊未满 80（当前 ${affinity}），尚不可并肩双修。`;
  }
  const curCompRealm = rel?.realmIndex ?? 0;
  const canCompLevelUp =
    curCompRealm < Math.min(REALM_STAGES.length - 1, ctx.state.realmIndex + 1) &&
    Math.random() < 0.55;
  const nextCompRealmIdx = canCompLevelUp ? curCompRealm + 1 : curCompRealm;
  const nextCompStage = REALM_STAGES[nextCompRealmIdx];

  const cultGain = 140 + ctx.derived.currentRealm.tier * 75;
  const msg = `与${comp.name}并肩调息同修周天，灵息交融，修为 +${cultGain}，气血恢复五成，羁绊 +15${
    canCompLevelUp && nextCompStage
      ? `，${comp.name}修为大进，迈入【${nextCompStage.major}·${nextCompStage.minor}】！`
      : "。"
  }`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5 同口径：写时复核互动冷却，同快照双调不重复发奖。
    if (companionCooldownRemaining(prev.lastCompanionInteractAt, interactNow) > 0) return prev;
    const prevRel = prev.companions[companionId];
    const nextAff = (prevRel?.affinity ?? 0) + 15;
    return withChronicle(
      {
        ...prev,
        // 审计 3-M2：双修修为同样过 1.25× 境界上限。
        cultivation: capCultivationToRealm(
          prev.cultivation + cultGain,
          REALM_STAGES[prev.realmIndex]?.requiredCultivation ?? 0
        ),
        // 审计 3-M2：双修免费回满气血改为按比例回五成，杜绝无限刷满。
        hp: Math.min(
          ctx.derived.effectiveMaxHp,
          prev.hp + Math.round(ctx.derived.effectiveMaxHp * 0.5)
        ),
        lastCompanionInteractAt: interactNow,
        companions: {
          ...prev.companions,
          [companionId]: {
            ...prevRel,
            affinity: nextAff,
            realmIndex: nextCompRealmIdx,
            isDaoPartner: nextAff >= 150,
            lastMood: "温存",
          },
        },
      },
      "道侣",
      msg,
      1
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleQuickDiscuss = (ctx: HandlerCtx, 
  companionId: string,
  topic: "dao" | "alchemy" | "rumor"
): string => {
  const comp = ctx.state.companionProfiles?.[companionId];
  // 审计 3-L14：无此道友时给明确反馈（原返回空串）。
  if (!comp) return "未寻得该道友。";
  // 审计 3-M2：与切磋/双修共享互动冷却。
  const interactNow = Date.now();
  const interactWait = companionCooldownRemaining(ctx.state.lastCompanionInteractAt, interactNow);
  if (interactWait > 0) {
    return `道友间互动刚毕，须调息 ${Math.ceil(interactWait / 1000)} 秒方可再叙。`;
  }
  const rel = ctx.state.companions[companionId];
  const compStage = REALM_STAGES[rel?.realmIndex ?? 0] ?? REALM_STAGES[0];

  const topicTextMap = {
    dao: {
      player: `请教${comp.name}：方才行功至灵台时微有滞涩，该如何化开？`,
      reply: `${comp.name}（${compStage.major}${compStage.minor}）凝神片刻道：「${comp.sect}心法讲究气随念转，莫强行冲关，随我引灵半周天自当豁然。」`,
      mood: "倾心",
      aff: 6,
      ins: 2,
    },
    alchemy: {
      player: `与${comp.name}闲话近来所得丹方与灵器祭炼火候。`,
      reply: `${comp.name}微微颔首：「文武火候最忌急躁。若得合适灵材，下回可一并为你护法开炉。」`,
      mood: "兴致",
      aff: 5,
      ins: 1,
    },
    rumor: {
      player: `向${comp.name}打听${ctx.state.currentRegion}近来有何妖兽异动或秘闻。`,
      reply: `${comp.name}轻声道：「近来地脉灵潮暗涌，山深处偶现高阶灵材与古修遗迹，切记量力而行。」`,
      mood: "关切",
      aff: 5,
      ins: 1,
    },
  };

  const chosen = topicTextMap[topic];
  const canAdvance =
    (rel?.realmIndex ?? 0) < Math.min(REALM_STAGES.length - 1, ctx.state.realmIndex + 1) &&
    Math.random() < 0.25;
  const nextRealmIdx = canAdvance ? (rel?.realmIndex ?? 0) + 1 : rel?.realmIndex ?? 0;

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    // 审计 1-M5 同口径：写时复核互动冷却，同快照双调不重复发奖。
    if (companionCooldownRemaining(prev.lastCompanionInteractAt, interactNow) > 0) return prev;
    const prevRel = prev.companions[companionId];
    const nextAff = (prevRel?.affinity ?? 0) + chosen.aff;
    return {
      ...prev,
      insight: prev.insight + chosen.ins,
      lastCompanionInteractAt: interactNow,
      companions: {
        ...prev.companions,
        [companionId]: {
          ...prevRel,
          affinity: nextAff,
          realmIndex: nextRealmIdx,
          isDaoPartner: nextAff >= 150,
          lastMood: chosen.mood,
          history: [
            ...(prevRel?.history ?? []),
            { role: "player" as const, text: chosen.player },
            { role: "companion" as const, text: chosen.reply },
          ].slice(-20),
        },
      },
    };
  });
  inkAudio.playChime(587.33, 0.18);
  return `与${comp.name}论道一番，羁绊 +${chosen.aff}，悟性 +${chosen.ins}${
    canAdvance ? `（对方亦趁此破境！）` : "。"
  }`;
};

export const handleUpdateCompanionChat = (ctx: HandlerCtx, 
  companionId: string,
  playerText: string,
  replyText: string,
  mood: string,
  affinityDelta: number,
  insightGain: number
) => {
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const rel = prev.companions[companionId];
    const nextAff = Math.max(0, (rel?.affinity ?? 0) + affinityDelta);
    return {
      ...prev,
      insight: prev.insight + Math.max(0, insightGain),
      companions: {
        ...prev.companions,
        [companionId]: {
          ...rel,
          affinity: nextAff,
          isDaoPartner: nextAff >= 150,
          lastMood: mood,
          history: [
            ...(rel?.history ?? []),
            { role: "player" as const, text: playerText },
            { role: "companion" as const, text: replyText },
          ].slice(-20),
        },
      },
    };
  });
  inkAudio.playChime(587.33, 0.2);
};
