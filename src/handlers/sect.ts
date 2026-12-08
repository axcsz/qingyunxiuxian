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

export const handleJoinSect = (ctx: HandlerCtx, sectId: string): { success: boolean; message: string } => {
  const sect = SECT_CATALOG.find((s) => s.id === sectId);
  if (!sect) return { success: false, message: "未寻得该宗门。" };
  // 审计 3-L14：拜入入口只在未入宗门时展示；handler 侧复核，入宗后不再重复拜入/重复发放入门贡献。
  // 审计 4-中-12：拜入须返回明确成功/失败结果供界面显示（旧实现返回 void，操作后无任何反馈）。
  if (ctx.state.sectId) return { success: false, message: "已拜入宗门，须先辞别当前宗门方可改投他门。" };
  // 审计 3-M3：入门贡献每宗仅首次，反复拜入/辞别不再白嫖（辞别本就会清空贡献，但已学功法保留）。
  const rewardedBefore = (ctx.state.sectJoinRewarded ?? []).includes(sectId);
  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const rewarded = (prev.sectJoinRewarded ?? []).includes(sectId);
    const nextRewarded = rewarded ? (prev.sectJoinRewarded ?? []) : [...(prev.sectJoinRewarded ?? []), sectId];
    return withChronicle(
      {
        ...prev,
        sectId,
        sectRankIndex: 0,
        sectContribution: prev.sectContribution + (rewarded ? 0 : 40),
        sectJoinRewarded: nextRewarded,
      },
      "宗门",
      `拜入【${sect.name}】，获赐记名弟子玉牌${rewarded ? "（入门贡献每宗仅首赐）" : "与 40 点初阶贡献"}。`
    );
  });
  inkAudio.playPentatonicAscend();
  return {
    success: true,
    message: `拜入【${sect.name}】，获赐记名弟子玉牌${rewardedBefore ? "（入门贡献每宗仅首赐，此次无新增）" : "与 40 点初阶贡献"}。`,
  };
};

export const handleLeaveSect = (ctx: HandlerCtx, ): { success: boolean; message: string } => {
  // 审计 3-L14：未拜入宗门时辞别无宗可辞。
  // 审计 4-中-12：辞别须返回明确成功/失败结果供界面显示（旧实现返回 void，操作后无任何反馈）。
  if (!ctx.state.sectId) return { success: false, message: "尚未拜入宗门，无宗可辞。" };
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
      "你交还宗门玉牌，再度成为自由散修（已修宗门功法仍归己有，不随辞别清空）。"
    );
  });
  return { success: true, message: "你交还宗门玉牌，再度成为自由散修（已修宗门功法仍归己有，不随辞别清空）。" };
};

/** 宗门庶务冷却（审计 2-中-9 / 3-M1：原无冷却，几分钟可刷满 500,000 贡献的顶阶功法）。 */
export const SECT_TASK_COOLDOWN_MS = 60_000;

export const handleSectTask = (ctx: HandlerCtx, ): string => {
  // 审计 3-M1：宗门庶务须已拜入宗门方可接取（不再只靠“入宗后才展示按钮”防误操作）。
  if (!ctx.state.sectId) return "尚未拜入宗门，无法接取宗门庶务。";
  // 审计 2-中-9 / 3-M1：庶务加 60 秒冷却，贡献-价格按“约每秒 1 点”重新对齐。
  const now = Date.now();
  const waitMs = SECT_TASK_COOLDOWN_MS - (now - (ctx.state.lastSectTaskAt ?? 0));
  if (waitMs > 0) {
    return `宗门庶务刚毕，须调息 ${Math.ceil(waitMs / 1000)} 秒方可再领。`;
  }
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
    // 审计 1-M5 同口径：写时以最新 state 复核冷却，同快照双调不重复发奖。
    if (SECT_TASK_COOLDOWN_MS - (now - (prev.lastSectTaskAt ?? 0)) > 0) return prev;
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
        lastSectTaskAt: now,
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
  // 审计 3-L14：晋升须已拜入宗门（UI 只在入宗后展示晋升按钮）。
  if (!ctx.state.sectId) return "尚未拜入宗门。";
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
  // 审计 3-L14：参悟须已拜入宗门、且未曾参悟（UI 对“已修习”禁用兑换按钮）。
  if (!ctx.state.sectId) return "尚未拜入宗门。";
  const sect = ctx.derived.sect;
  const tech = sect?.techniques.find((t) => t.id === techId);
  if (!tech || ctx.state.sectContribution < tech.costContribution) return "贡献不足。";
  if (ctx.state.learnedTechniques.includes(techId)) return `【${tech.name}】已参悟圆满。`;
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
