// 突破 / 渡劫：成率取自 derived，成功扣当前境界 required（溢出保留），失败扣 30% 修为。
// 由 App.tsx 逐字抽出，仅把 gameState/derived/setGameState/setLastBattle 改走 ctx；数值与文案未动。
import {
  PlayerState,
} from "../types/game";
import { withChronicle } from "../utils/chronicle";
import { inkAudio } from "../utils/sound";
import { takePillQuality } from "../utils/pillQuality";
import type { HandlerCtx } from "./types";

export const handleAttemptBreakthrough = (ctx: HandlerCtx, ): { success: boolean; message: string } => {
  const nextRealm = ctx.derived.nextRealm;
  const reqTrib = ctx.derived.requiresTribulation;

  if (!nextRealm) {
    return { success: false, message: "已至当前大道绝巅。" };
  }

  // 审计 1-H1：突破前校验修为已达本阶需求（修为 0 也能破境是探针已确认的漏洞）。
  const required = ctx.derived.currentRealm.requiredCultivation;
  if (ctx.state.cultivation < required) {
    return {
      success: false,
      message: `修为未满【${ctx.derived.currentRealm.major}·${ctx.derived.currentRealm.minor}】破境所需 ${required}（当前 ${ctx.state.cultivation}，尚缺 ${required - ctx.state.cultivation}），暂不可破境。`,
    };
  }

  const rate = ctx.derived.tribulationSuccessRate;
  const roll = Math.random() * 100;
  const success = roll <= rate;

  // 审计 3-H2：结果文案须在 updater 外由快照算出——React 19 下 setGameState
  // 的 updater 只排 microtask，不会同步执行；updater 内给闭包变量赋值再同步
  // 返回，message 恒为空串，突破/渡劫结果正文恒为空白。此处文案只依赖
  // nextRealm / reqTrib / 快照 maxLifespan（与 updater 内 prev.maxLifespan
  // 同值），可直接由快照算出；updater 内只负责写 chronicle，不再赋值。
  const nextIsInfinite = nextRealm.index >= 51;
  const lifespanText = nextIsInfinite
    ? "已证真仙长生道果，寿元无限！"
    : `寿元增至 ${ctx.state.maxLifespan + nextRealm.lifespanGain} 年！`;
  const resultMessage = success
    ? reqTrib
      ? `紫电淬体后归于虚无，你一举踏入【${nextRealm.major} · ${nextRealm.minor}】，${lifespanText}`
      : `灵气贯通周天瓶颈，你水到渠成突破至【${nextRealm.major} · ${nextRealm.minor}】，${lifespanText}`
    : reqTrib
      ? "劫雷余威震伤经脉，此次渡劫功亏一篑，损失三成修为与半数气血，还需温养调息再图后举。"
      : "灵气冲击境界瓶颈时散逸，此次破境功亏一篑，损失三成修为与半数气血，还需温养调息再图后举。";

  ctx.setGameState((prev) => {
    if (!prev) return prev;
    const nextInventory = { ...prev.inventory };

    // Consume armed realm-appropriate breakthrough/tribulation pill if used;
    // 渡劫丹按最高品质记账（突破成功率取持有最高品质的加成；无品质记录的旧档按中品计）。
    let nextQualityCounts = prev.pillQualityCounts;
    if (prev.tribulationPillArmed && ctx.derived.bestTribulationPill) {
      const pillId = ctx.derived.bestTribulationPill.itemId;
      const pillQuality = ctx.derived.bestTribulationPill.quality;
      if ((nextInventory[pillId] ?? 0) > 0) {
        nextInventory[pillId] -= 1;
        if (pillQuality) {
          nextQualityCounts = takePillQuality(
            prev.pillQualityCounts,
            prev.inventory,
            pillId,
            1,
            [pillQuality]
          ).counts;
        }
      }
    }

    if (success) {
      const updated: PlayerState = {
        ...prev,
        realmIndex: nextRealm.index,
        cultivation: Math.max(0, prev.cultivation - ctx.derived.currentRealm.requiredCultivation),
        maxHp: nextRealm.maxHpBonus,
        hp: nextRealm.maxHpBonus,
        attack: nextRealm.attackBonus,
        defense: nextRealm.defenseBonus,
        maxLifespan: prev.maxLifespan + nextRealm.lifespanGain,
        luck: prev.luck + 2,
        inventory: nextInventory,
        pillQualityCounts: nextQualityCounts,
        tribulationPillArmed: false,
      };
      return withChronicle(updated, reqTrib ? "渡劫" : "修行", resultMessage, 2);
    } else {
      const updated: PlayerState = {
        ...prev,
        cultivation: Math.floor(prev.cultivation * 0.7),
        hp: Math.max(15, Math.floor(prev.hp * 0.5)),
        inventory: nextInventory,
        pillQualityCounts: nextQualityCounts,
        tribulationPillArmed: false,
      };
      return withChronicle(updated, reqTrib ? "渡劫" : "修行", resultMessage, 1);
    }
  });

  return { success, message: resultMessage };
};
