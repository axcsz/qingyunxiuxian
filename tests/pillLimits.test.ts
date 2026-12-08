// 服丹限制与丹毒拦截（审计 2-高-1、2-高-2、2-低-15，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/pillLimits.test.ts）。
// 覆盖：丹毒渐进惩罚边界、毒满拦截（解毒除外）、修为丹共用冷却与品阶时长、
// 配方境界档解锁、秘境/遗址 10 分钟冷却。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALCHEMY_RECIPES,
  createInitialPlayerState,
  ITEMS_CATALOG,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import {
  computeDerivedStats,
  cultivationPillCooldownMs,
  pillToxicityQiPenaltyPct,
  pillToxicitySteps,
  pillToxicityTribulationPenaltyPct,
} from "../src/utils/gameCalculations";
import { pillGradeOf } from "../src/utils/pillGrade";
import { handleUseItem } from "../src/handlers/cultivation";
import { handleBrewPill } from "../src/handlers/alchemy";
import {
  ANCIENT_RUIN_COOLDOWN_MS,
  formatCooldownWait,
  handleExploreAncientRuin,
  handleExploreSecretRealm,
  SECRET_REALM_COOLDOWN_MS,
} from "../src/handlers/combat";
import type { HandlerCtx } from "../src/handlers/types";

const BARE_ROOT: SpiritRoot = {
  id: "test_root",
  name: "测试灵根",
  rarity: "凡品",
  elements: ["金"],
  qiMultiplier: 1.0,
  tribulationBonus: 0,
  insightBonus: 0,
  description: "测试用灵根",
};

/** 裸体初始状态（炼气一层、人族、剑修、无宗门/功法/经脉）。 */
function freshState(): PlayerState {
  return createInitialPlayerState("测试道友", BARE_ROOT, 0, "human", "sword");
}

function makeCtx(s: PlayerState) {
  let cur: PlayerState | null = s;
  const ctx: HandlerCtx = {
    state: cur,
    derived: computeDerivedStats(cur),
    setGameState: (u) => {
      cur = typeof u === "function" ? (u as (p: PlayerState | null) => PlayerState | null)(cur) : u;
    },
    setLastBattle: () => {},
  };
  return { ctx, get: () => cur as PlayerState };
}

describe("丹毒渐进惩罚（2-低-15）", () => {
  it("档数与惩罚按每 50 毒一档递进：修炼 -10%/档、突破 -2%/档", () => {
    const cases: [number, number, number, number][] = [
      // [丹毒, 档数, 修炼惩罚%, 突破惩罚%]
      [0, 0, 0, 0],
      [49, 0, 0, 0],
      [50, 1, 10, 2],
      [99, 1, 10, 2],
      [100, 2, 20, 4],
      [149, 2, 20, 4],
      [150, 3, 30, 6],
      [199, 3, 30, 6],
      [200, 4, 40, 8],
    ];
    for (const [tox, steps, qiPct, tribPct] of cases) {
      assert.equal(pillToxicitySteps(tox), steps, `丹毒 ${tox} 档数`);
      assert.equal(pillToxicityQiPenaltyPct(tox), qiPct, `丹毒 ${tox} 修炼惩罚`);
      assert.equal(pillToxicityTribulationPenaltyPct(tox), tribPct, `丹毒 ${tox} 突破惩罚`);
    }
  });

  it("修炼速度按档折扣（非旧 ≥100 一刀 -30%），突破明细记 -2%/档", () => {
    const base = freshState();
    const qi0 = computeDerivedStats(base).qiPerSecond;
    for (const [tox, factor] of [
      [50, 0.9],
      [100, 0.8],
      [150, 0.7],
      [200, 0.6],
    ] as const) {
      const s = freshState();
      s.pillToxicity = tox;
      const d = computeDerivedStats(s);
      // qiPerSecond 四舍五入到 0.1，允许 0.02 的比值误差。
      assert.ok(
        Math.abs(d.qiPerSecond / qi0 - factor) < 0.02,
        `丹毒 ${tox} 修炼速度应为 ${factor} 倍，实测 ${d.qiPerSecond}/${qi0}`
      );
      const entry = d.tribulationBreakdown.find((b) => b.label.startsWith("丹毒渐滞"));
      assert.ok(entry, `丹毒 ${tox} 突破明细应有丹毒项`);
      assert.equal(entry.value, -(tox / 50) * 2, `丹毒 ${tox} 突破惩罚`);
    }
    // 50 毒以下无惩罚、无明细项。
    const clean = freshState();
    clean.pillToxicity = 49;
    const dClean = computeDerivedStats(clean);
    assert.equal(dClean.qiPerSecond, qi0);
    assert.equal(
      dClean.tribulationBreakdown.some((b) => b.label.startsWith("丹毒")),
      false
    );
  });
});

describe("服丹冷却（2-高-1a）", () => {
  it("冷却时长按品阶 10–26 分钟：1 品 10 分钟、5 品 18 分钟、9 品 26 分钟", () => {
    assert.equal(cultivationPillCooldownMs(1), 10 * 60_000);
    assert.equal(cultivationPillCooldownMs(5), 18 * 60_000);
    assert.equal(cultivationPillCooldownMs(9), 26 * 60_000);
    assert.equal(cultivationPillCooldownMs(0), 10 * 60_000);
    assert.equal(cultivationPillCooldownMs(99), 26 * 60_000);
  });

  it("修为丹共用冷却：服一颗后同丹与他丹均被拦截，非修为丹不受影响", () => {
    const s = freshState();
    s.inventory = { pill_cultivate_origin: 2, pill_gather_qi: 1, pill_shenxing: 1 };
    const h = makeCtx(s);
    const first = handleUseItem(h.ctx, "pill_cultivate_origin");
    assert.match(first, /服食炼化/);
    assert.equal(h.get().inventory.pill_cultivate_origin, 1);
    assert.ok((h.get().lastCultivationPillAt ?? 0) > 0, "服下修为丹应起冷却戳");

    // 同丹再服被拦截，不消耗。
    const h2 = makeCtx(h.get());
    assert.match(handleUseItem(h2.ctx, "pill_cultivate_origin"), /药力尚在炼化/);
    assert.equal(h2.get().inventory.pill_cultivate_origin, 1);

    // 换一味修为丹也绕不过（共用冷却戳）。
    const h3 = makeCtx(h2.get());
    assert.match(handleUseItem(h3.ctx, "pill_gather_qi"), /药力尚在炼化/);
    assert.equal(h3.get().inventory.pill_gather_qi, 1);

    // 非修为丹（神行丹·战斗增益）不受服丹冷却限制。
    const h4 = makeCtx(h3.get());
    assert.match(handleUseItem(h4.ctx, "pill_shenxing"), /增益/);
    assert.equal(h4.get().inventory.pill_shenxing, 0);
  });

  it("冷却到期后可再服；高品丹冷却更长（11 分钟后 5 品丹仍被拦截）", () => {
    // 1 品培元丹冷却 10 分钟：11 分钟前已可再服。
    const s1 = freshState();
    s1.inventory = { pill_cultivate_origin: 1 };
    s1.lastCultivationPillAt = Date.now() - 11 * 60_000;
    const h1 = makeCtx(s1);
    assert.match(handleUseItem(h1.ctx, "pill_cultivate_origin"), /服食炼化/);
    assert.equal(h1.get().inventory.pill_cultivate_origin, 0);

    // 5 品九转造化仙丹冷却 18 分钟：11 分钟后仍被拦截，27 分钟后可服。
    const s2 = freshState();
    s2.inventory = { pill_nine_turn_immortal: 2 };
    s2.lastCultivationPillAt = Date.now() - 11 * 60_000;
    const h2 = makeCtx(s2);
    assert.match(handleUseItem(h2.ctx, "pill_nine_turn_immortal"), /药力尚在炼化/);
    assert.equal(h2.get().inventory.pill_nine_turn_immortal, 2);

    const s3 = freshState();
    s3.inventory = { pill_nine_turn_immortal: 1 };
    s3.lastCultivationPillAt = Date.now() - 27 * 60_000;
    const h3 = makeCtx(s3);
    assert.match(handleUseItem(h3.ctx, "pill_nine_turn_immortal"), /服食炼化/);
    assert.equal(h3.get().inventory.pill_nine_turn_immortal, 0);
  });
});

describe("毒满拦截（2-高-1b）", () => {
  it("丹毒 200 时禁止服丹、不消耗；解毒丹是泄压阀，可服且降毒", () => {
    const s = freshState();
    s.pillToxicity = 200;
    s.inventory = { pill_cultivate_origin: 1, pill_detox: 1 };
    const h = makeCtx(s);
    assert.match(handleUseItem(h.ctx, "pill_cultivate_origin"), /丹毒已满/);
    assert.equal(h.get().inventory.pill_cultivate_origin, 1);
    assert.equal(h.get().pillToxicity, 200);

    const h2 = makeCtx(h.get());
    const detoxMsg = handleUseItem(h2.ctx, "pill_detox");
    assert.match(detoxMsg, /丹毒 -15/);
    assert.equal(h2.get().pillToxicity, 185);
    assert.equal(h2.get().inventory.pill_detox, 0);

    // 降到 200 以下后修为丹恢复可服（仍受服丹冷却约束，此处冷却戳为 0 故可服）。
    const h3 = makeCtx(h2.get());
    assert.match(handleUseItem(h3.ctx, "pill_cultivate_origin"), /服食炼化/);
  });

  it("丹毒 199 时不拦截", () => {
    const s = freshState();
    s.pillToxicity = 199;
    s.inventory = { pill_cultivate_origin: 1 };
    const h = makeCtx(s);
    assert.match(handleUseItem(h.ctx, "pill_cultivate_origin"), /服食炼化/);
  });
});

describe("配方境界档解锁（2-高-1c）", () => {
  it("炼气 1 档只能炼 1 品丹方：2 品真元丹被拦截且不扣材料，1 品聚气丹可炼", () => {
    const s = freshState();
    assert.equal(computeDerivedStats(s).currentRealm.tier, 1);
    s.spiritStones = 1000;
    s.inventory = {
      herb_zhenyuancao: 2,
      herb_lingzhi: 1,
      herb_julingcao: 2,
      herb_ganlu: 1,
    };
    const h = makeCtx(s);
    const locked = handleBrewPill(h.ctx, "recipe_pill_true_essence");
    assert.equal(locked.success, false);
    assert.match(locked.message, /需境界达到/);
    assert.equal(h.get().inventory.herb_zhenyuancao, 2, "被拦截的炼制不应扣材料");
    assert.equal(h.get().inventory.herb_lingzhi, 1);

    const h2 = makeCtx(h.get());
    const ok = handleBrewPill(h2.ctx, "recipe_pill_gather_qi");
    assert.doesNotMatch(ok.message, /需境界达到/);
    assert.equal(h2.get().inventory.herb_julingcao, 0, "1 品丹方炼制应扣材料");
    assert.equal(h2.get().inventory.herb_ganlu, 0);
  });

  it("筑基 2 档可炼 2 品丹方", () => {
    const s = freshState();
    s.realmIndex = 10; // 筑基一层，境界档 2
    assert.equal(computeDerivedStats(s).currentRealm.tier, 2);
    s.alchemyLevel = 2; // 真元丹需丹道 2 阶（B 批 1-H2 前置校验后须显式满足）
    s.spiritStones = 1000;
    s.inventory = { herb_zhenyuancao: 2, herb_lingzhi: 1 };
    const h = makeCtx(s);
    const res = handleBrewPill(h.ctx, "recipe_pill_true_essence");
    assert.doesNotMatch(res.message, /需境界达到/);
    assert.equal(h.get().inventory.herb_zhenyuancao, 0);
  });

  it("配方品阶分布：开局仅 18 张 1 品丹方可用（原 60 张全可用）", () => {
    const unlockedAtTier1 = ALCHEMY_RECIPES.filter(
      (r) => pillGradeOf(ITEMS_CATALOG[r.pillId]) <= 1
    ).length;
    assert.equal(ALCHEMY_RECIPES.length, 60);
    assert.equal(unlockedAtTier1, 18);
  });
});

describe("秘境/遗址冷却（2-高-2）", () => {
  it("秘境与遗址冷却均为 10 分钟（报告口径 5–15 分钟）", () => {
    assert.equal(SECRET_REALM_COOLDOWN_MS, 10 * 60_000);
    assert.equal(ANCIENT_RUIN_COOLDOWN_MS, 10 * 60_000);
    assert.equal(formatCooldownWait(45_000), "45 秒");
    assert.equal(formatCooldownWait(600_000), "10 分钟");
    assert.equal(formatCooldownWait(90_000), "1 分 30 秒");
  });

  it("秘境连探第二次被 10 分钟冷却拦截", () => {
    const s = freshState();
    s.realmIndex = 20; // 金丹初期，可入青莲古境
    s.spiritStones = 1000;
    const h1 = makeCtx(s);
    const first = handleExploreSecretRealm(h1.ctx, "realm_green_lotus");
    assert.doesNotMatch(first.summary, /余震/);
    assert.ok((h1.get().lastSecretRealmAt ?? 0) > 0, "首次探秘境应起冷却戳");

    const h2 = makeCtx(h1.get());
    const second = handleExploreSecretRealm(h2.ctx, "realm_green_lotus");
    assert.equal(second.result, null);
    assert.match(second.summary, /余震/);
    assert.match(second.summary, /10 分钟/);
  });

  it("遗址连探第二次被 10 分钟冷却拦截", () => {
    const s = freshState();
    s.realmIndex = 20; // 金丹初期，可探太初药王遗墟
    s.spiritStones = 1000;
    const h1 = makeCtx(s);
    const first = handleExploreAncientRuin(h1.ctx, "ruin_medicine_valley", "survey");
    assert.notEqual(first.result, null);
    assert.ok((h1.get().lastRuinAt ?? 0) > 0, "首次探遗址应起冷却戳");

    const h2 = makeCtx(h1.get());
    const second = handleExploreAncientRuin(h2.ctx, "ruin_medicine_valley", "survey");
    assert.equal(second.result, null);
    assert.match(second.summary, /波动未平/);
    assert.match(second.summary, /10 分钟/);
  });
});
