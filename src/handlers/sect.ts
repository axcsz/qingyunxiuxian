// 宗门：拜入、退出、庶务、晋升、参悟功法。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  ITEMS_CATALOG,
  REALM_STAGES,
  SECT_CATALOG,
  SECT_RANKS,
} from "../data/cultivationData";
import { withChronicle } from "../utils/chronicle";
import { inkAudio } from "../utils/sound";
import type { HandlerCtx } from "./types";

export const handleJoinSect = (ctx: HandlerCtx, sectId: string) => {
  const sect = SECT_CATALOG.find((s) => s.id === sectId);
  if (!sect) return;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        sectId,
        sectRankIndex: 0,
        sectContribution: prev.sectContribution + 40,
      },
      "宗门",
      `拜入【${sect.name}】，获赐记名弟子玉牌与 40 点初阶贡献。`
    );
  });
  inkAudio.playPentatonicAscend();
};

export const handleLeaveSect = (ctx: HandlerCtx, ) => {
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        sectId: null,
        sectRankIndex: 0,
        sectContribution: 0,
      },
      "宗门",
      "你交还宗门玉牌，再度成为自由散修。"
    );
  });
};

export const handleSectTask = (ctx: HandlerCtx, ): string => {
  // 表格假设灵石与贡献 1:1，但功法价是表格原价（80–500,000），固定 35–95/次
  // 需数千次任务才能换顶阶功法。改为按境界档位平方缩放：同境界功法约需
  // 数十至两百次任务（化神 rank4：95×25=2375/次，诛仙剑诀 500,000 约 211 次）。
  const tier = (REALM_STAGES[ctx.state.realmIndex] ?? REALM_STAGES[0]).tier;
  const contribGain = (35 + ctx.state.sectRankIndex * 15) * tier * tier;
  const stoneGain = 25 + ctx.state.sectRankIndex * 12;
  const sectHerbPool = ["herb_dewgrass", "herb_blood_ginseng", "herb_purple_flower", "herb_azure_vine"];
  const bonusHerbId =
    Math.random() < 0.5
      ? sectHerbPool[Math.floor(Math.random() * sectHerbPool.length)]
      : null;
  const bonusHerbName = bonusHerbId ? ITEMS_CATALOG[bonusHerbId]?.name : null;
  const msg = `完成宗门巡山与药园照看庶务，获宗门贡献 +${contribGain}，灵石 +${stoneGain}${
    bonusHerbName ? `，药园顺手采得【${bonusHerbName}】×1` : ""
  }。`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInv = { ...prev.inventory };
    if (bonusHerbId) {
      nextInv[bonusHerbId] = (nextInv[bonusHerbId] ?? 0) + 1;
    }
    return withChronicle(
      {
        ...prev,
        sectContribution: prev.sectContribution + contribGain,
        spiritStones: prev.spiritStones + stoneGain,
        inventory: nextInv,
      },
      "宗门",
      msg,
      1
    );
  });
  inkAudio.playChime(523.25, 0.18);
  return msg;
};

export const handlePromoteSectRank = (ctx: HandlerCtx, ): string => {
  const cost = (ctx.state.sectRankIndex + 1) * 120;
  const nextRank = SECT_RANKS[ctx.state.sectRankIndex + 1];
  if (!nextRank || ctx.state.sectContribution < cost) return "宗门贡献尚不足以晋升。";
  const msg = `宗门长老亲自授印，你正式晋升为【${nextRank}】！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        sectContribution: prev.sectContribution - cost,
        sectRankIndex: prev.sectRankIndex + 1,
      },
      "宗门",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};

export const handleLearnTechnique = (ctx: HandlerCtx, techId: string): string => {
  const sect = ctx.derived.sect;
  const tech = sect?.techniques.find((t) => t.id === techId);
  if (!tech || ctx.state.sectContribution < tech.costContribution) return "贡献不足。";
  const msg = `于藏经阁参悟【${tech.name}】圆满，灵气吐纳与攻伐之道大进！`;
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    return withChronicle(
      {
        ...prev,
        sectContribution: prev.sectContribution - tech.costContribution,
        learnedTechniques: [...prev.learnedTechniques, tech.id],
      },
      "宗门",
      msg
    );
  });
  inkAudio.playPentatonicAscend();
  return msg;
};
