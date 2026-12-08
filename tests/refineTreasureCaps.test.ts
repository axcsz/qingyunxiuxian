// 精炼 / 灵宝封顶（审计根因 E：2-中-6、3-L1、1-H3 等级上限一面，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/refineTreasureCaps.test.ts）。
// 覆盖：精炼按品阶封顶（凡器+3 / 灵器+5 / 法宝+7 / 古宝+9 / 仙器+12，陨铁晋升钳制）、
// 最优路径星砂+4 陨铁到仙器 +12（攻 296 / 防 158 / 护佑 20）、灵宝 +9 封顶（温养/抽宝重复升重）、
// 抽宝权重按表格价重标（法宝阶及以上期望成本 = 表格价，混沌珠 88,889 抽 = 8,000,000 灵石）。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SPIRIT_TREASURES_CATALOG,
  TREASURE_GACHA_TABLE_PRICES,
  TREASURE_GACHA_WEIGHTS,
  createInitialPlayerState,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import {
  ARTIFACT_TIER_INDEX_REFINE_CAP,
  ARTIFACT_TIER_REFINE_CAP,
  MAX_TREASURE_LEVEL,
} from "../src/types/game";
import { computeDerivedStats } from "../src/utils/gameCalculations";
import { handleRefineArtifact } from "../src/handlers/alchemy";
import { handleDrawTreasure, handleUpgradeTreasure } from "../src/handlers/combat";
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

/** 裸体初始状态（炼气一层、人族、剑修、无宗门/功法/经脉；本命法宝 1 重、攻 8、防 4、护佑 2）。 */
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

function giveOres(s: PlayerState, n = 9) {
  s.inventory.ore_black_iron = n;
  s.inventory.ore_star_sand = n;
  s.inventory.ore_meteor_iron = n;
  s.spiritStones = 100_000;
}

function setArtifact(
  s: PlayerState,
  tierIndex: number,
  level: number,
  attackBonus = 8,
  defenseBonus = 4,
  tribulationWard = 2
) {
  s.artifact = { ...s.artifact, tierIndex, level, attackBonus, defenseBonus, tribulationWard };
}

/** 把 Math.random 定到恰好抽中指定灵宝的区间（rollSpiritTreasure 按权重顺序扣减）。 */
function stubRandomForTreasure(id: string) {
  const total = TREASURE_GACHA_WEIGHTS.reduce((a, w) => a + w.weight, 0);
  let cum = 0;
  for (const w of TREASURE_GACHA_WEIGHTS) {
    if (w.id === id) {
      const target = (cum + w.weight / 2) / total;
      const orig = Math.random;
      Math.random = () => target;
      return () => {
        Math.random = orig;
      };
    }
    cum += w.weight;
  }
  throw new Error(`抽池中无 ${id}`);
}

describe("精炼按品阶封顶（2-中-6 / 3-L1）", () => {
  it("封顶表与展示一致：下标 [3,5,7,9,12]，器阶表法器+3…仙器+12", () => {
    assert.deepEqual([...ARTIFACT_TIER_INDEX_REFINE_CAP], [3, 5, 7, 9, 12]);
    assert.deepEqual(ARTIFACT_TIER_REFINE_CAP, {
      "法器": 3,
      "灵器": 5,
      "法宝": 7,
      "灵宝": 9,
      "仙器": 12,
      "神器": 15,
      "圣器": 18,
      "道器": 21,
    });
    assert.equal(MAX_TREASURE_LEVEL, 9);
  });

  it("凡器 +3 上限：玄铁/星砂被拒且不扣费，陨铁可晋升、重数钳制到新上限 5", () => {
    const s = freshState();
    setArtifact(s, 0, 3);
    giveOres(s);
    const h = makeCtx(s);

    const r1 = handleRefineArtifact(h.ctx, "ore_black_iron");
    assert.equal(r1.success, false);
    assert.match(r1.message, /\+3 重上限/);
    assert.equal(h.get().artifact.level, 3);
    assert.equal(h.get().inventory.ore_black_iron, 9);
    assert.equal(h.get().spiritStones, 100_000);

    const r2 = handleRefineArtifact(h.ctx, "ore_star_sand");
    assert.equal(r2.success, false);
    assert.match(r2.message, /\+3 重上限/);
    assert.equal(h.get().inventory.ore_star_sand, 9);

    // 陨铁晋升：3+3=6 超新上限 5，钳制到 5（不是 6），品阶升到灵器。
    const r3 = handleRefineArtifact(h.ctx, "ore_meteor_iron");
    assert.equal(r3.success, true);
    assert.match(r3.message, /品阶晋升/);
    assert.match(r3.message, /\+5 重上限/);
    assert.equal(h.get().artifact.tierIndex, 1);
    assert.equal(h.get().artifact.level, 5);
    assert.equal(h.get().artifact.attackBonus, 8 + 65);
    assert.equal(h.get().artifact.defenseBonus, 4 + 35);
    assert.equal(h.get().artifact.tribulationWard, 2 + 4);
    assert.equal(h.get().inventory.ore_meteor_iron, 8);
    assert.equal(h.get().spiritStones, 100_000 - 180);
  });

  it("法宝 +7 上限：陨铁晋升到古宝，重数钳制到 +9", () => {
    const s = freshState();
    setArtifact(s, 2, 7);
    giveOres(s);
    const h = makeCtx(s);

    assert.equal(handleRefineArtifact(h.ctx, "ore_black_iron").success, false);
    assert.equal(handleRefineArtifact(h.ctx, "ore_star_sand").success, false);
    const r = handleRefineArtifact(h.ctx, "ore_meteor_iron");
    assert.equal(r.success, true);
    assert.equal(h.get().artifact.tierIndex, 3);
    assert.equal(h.get().artifact.level, 9); // 7+3=10 钳制到 9
  });

  it("最优路径星砂+4 陨铁到仙器 +12：攻 296 / 防 158 / 护佑 20", () => {
    const s = freshState();
    giveOres(s);
    const h = makeCtx(s);
    // 初始 1 重：星砂 → 3 重（凡器满），再 4 次陨铁逐阶晋升到仙器 12 重。
    assert.equal(handleRefineArtifact(h.ctx, "ore_star_sand").success, true);
    assert.equal(h.get().artifact.level, 3);
    for (let i = 0; i < 4; i++) {
      const r = handleRefineArtifact(h.ctx, "ore_meteor_iron");
      assert.equal(r.success, true, `第 ${i + 1} 次陨铁应成功：${r.message}`);
    }
    assert.equal(h.get().artifact.tierIndex, 4);
    assert.equal(h.get().artifact.level, 12);
    assert.equal(h.get().artifact.attackBonus, 296);
    assert.equal(h.get().artifact.defenseBonus, 158);
    assert.equal(h.get().artifact.tribulationWard, 20);
  });

  it("仙器 +12 极致：三种矿石全部被拒，矿石与灵石均不动", () => {
    const s = freshState();
    setArtifact(s, 4, 12, 296, 158, 20);
    giveOres(s);
    const h = makeCtx(s);
    for (const ore of ["ore_black_iron", "ore_star_sand", "ore_meteor_iron"] as const) {
      const r = handleRefineArtifact(h.ctx, ore);
      assert.equal(r.success, false, `${ore} 在 +12 应被拒`);
      assert.match(r.message, /极致/);
    }
    assert.equal(h.get().artifact.level, 12);
    assert.equal(h.get().artifact.attackBonus, 296);
    assert.equal(h.get().inventory.ore_black_iron, 9);
    assert.equal(h.get().inventory.ore_meteor_iron, 9);
    assert.equal(h.get().spiritStones, 100_000);
  });

  it("仙器 9 重：陨铁可到 12；11 重时星砂/陨铁被拒、玄铁可到 12", () => {
    const s = freshState();
    setArtifact(s, 4, 9);
    giveOres(s);
    const h = makeCtx(s);
    assert.equal(handleRefineArtifact(h.ctx, "ore_meteor_iron").success, true);
    assert.equal(h.get().artifact.level, 12);

    const s2 = freshState();
    setArtifact(s2, 4, 11);
    giveOres(s2);
    const h2 = makeCtx(s2);
    assert.equal(handleRefineArtifact(h2.ctx, "ore_star_sand").success, false);
    assert.equal(handleRefineArtifact(h2.ctx, "ore_meteor_iron").success, false);
    assert.equal(handleRefineArtifact(h2.ctx, "ore_black_iron").success, true);
    assert.equal(h2.get().artifact.level, 12);
  });
});

describe("灵宝 +9 封顶（2-中-6）", () => {
  it("温养到 +9 被拒，不扣灵石；8 重温养到 9 重扣 520 灵石", () => {
    const s = freshState();
    s.treasures = { tr_chaos_lotus: { treasureId: "tr_chaos_lotus", level: 9, equipped: true } };
    s.spiritStones = 100_000;
    const h = makeCtx(s);
    const r = handleUpgradeTreasure(h.ctx, "tr_chaos_lotus");
    assert.match(r, /\+9 重极致/);
    assert.equal(h.get().spiritStones, 100_000);
    assert.equal(h.get().treasures["tr_chaos_lotus"].level, 9);

    const s2 = freshState();
    s2.treasures = { tr_chaos_lotus: { treasureId: "tr_chaos_lotus", level: 8, equipped: true } };
    s2.spiritStones = 100_000;
    const h2 = makeCtx(s2);
    const r2 = handleUpgradeTreasure(h2.ctx, "tr_chaos_lotus");
    assert.match(r2, /升至 9 重/);
    assert.equal(h2.get().treasures["tr_chaos_lotus"].level, 9);
    assert.equal(h2.get().spiritStones, 100_000 - 8 * 65);
  });

  it("抽宝重复得宝已至 +9：本次不耗灵石、不升重", () => {
    const s = freshState();
    // 审计 3-H3：抽池按境界过滤，十二品混沌青莲（仙器）须化神（28）方可抽到。
    s.realmIndex = 28;
    s.treasures = { tr_chaos_lotus: { treasureId: "tr_chaos_lotus", level: 9, equipped: true } };
    s.spiritStones = 1000;
    const h = makeCtx(s);
    const restore = stubRandomForTreasure("tr_chaos_lotus");
    try {
      const msg = handleDrawTreasure(h.ctx);
      assert.match(msg, /\+9 重极致/);
      assert.match(msg, /不耗灵石/);
    } finally {
      restore();
    }
    assert.equal(h.get().spiritStones, 1000);
    assert.equal(h.get().treasures["tr_chaos_lotus"].level, 9);
  });

  it("抽宝重复得宝 8 重 → 9 重，扣 90 灵石", () => {
    const s = freshState();
    // 审计 3-H3：同上，化神方可抽到仙器。
    s.realmIndex = 28;
    s.treasures = { tr_chaos_lotus: { treasureId: "tr_chaos_lotus", level: 8, equipped: true } };
    s.spiritStones = 1000;
    const h = makeCtx(s);
    const restore = stubRandomForTreasure("tr_chaos_lotus");
    try {
      const msg = handleDrawTreasure(h.ctx);
      assert.match(msg, /升至 9 重/);
    } finally {
      restore();
    }
    assert.equal(h.get().spiritStones, 910);
    assert.equal(h.get().treasures["tr_chaos_lotus"].level, 9);
  });

  it("抽宝新得灵宝为 1 重，扣 90 灵石并自动佩戴", () => {
    const s = freshState();
    // 审计 3-H3：同上，化神方可抽到仙器。
    s.realmIndex = 28;
    s.treasures = {};
    s.spiritStones = 1000;
    const h = makeCtx(s);
    const restore = stubRandomForTreasure("tr_chaos_lotus");
    try {
      const msg = handleDrawTreasure(h.ctx);
      assert.match(msg, /十二品混沌青莲/);
    } finally {
      restore();
    }
    assert.equal(h.get().spiritStones, 910);
    assert.equal(h.get().treasures["tr_chaos_lotus"].level, 1);
    assert.equal(h.get().treasures["tr_chaos_lotus"].equipped, true);
  });
});

describe("抽宝权重按表格价重标（2-中-6）", () => {
  const total = TREASURE_GACHA_WEIGHTS.reduce((a, w) => a + w.weight, 0);
  const expectedCost = (id: string) => {
    const w = TREASURE_GACHA_WEIGHTS.find((x) => x.id === id)?.weight ?? 0;
    return (90 * total) / w;
  };

  it("权重覆盖全部 54 件灵宝，总权重 1000", () => {
    assert.equal(TREASURE_GACHA_WEIGHTS.length, SPIRIT_TREASURES_CATALOG.length);
    assert.equal(TREASURE_GACHA_WEIGHTS.length, 54);
    assert.deepEqual(
      new Set(TREASURE_GACHA_WEIGHTS.map((w) => w.id)),
      new Set(SPIRIT_TREASURES_CATALOG.map((t) => t.id))
    );
    assert.ok(Math.abs(total - 1000) < 0.01, `总权重应为 1000，实为 ${total}`);
  });

  it("法宝阶及以上：期望灵石成本 = 表格价（误差 <1%）", () => {
    for (const [id, price] of Object.entries(TREASURE_GACHA_TABLE_PRICES)) {
      if (price < 11_000) continue;
      const cost = expectedCost(id);
      assert.ok(
        Math.abs(cost - price) / price < 0.01,
        `${id} 期望成本 ${cost.toFixed(0)} 应≈表格价 ${price}`
      );
    }
  });

  it("混沌珠：期望约 88,889 抽 = 8,000,000 灵石（旧权重仅 356 抽 = 32,040 灵石）", () => {
    const w = TREASURE_GACHA_WEIGHTS.find((x) => x.id === "tr_fb054")?.weight ?? 0;
    const draws = total / w;
    assert.ok(Math.abs(draws - 88_888.9) / 88_888.9 < 0.01, `期望抽数 ${draws}`);
    assert.ok(
      Math.abs(expectedCost("tr_fb054") - 8_000_000) / 8_000_000 < 0.01,
      `期望成本 ${expectedCost("tr_fb054")}`
    );
  });

  it("十二品混沌青莲 / 山河社稷墨卷：期望成本 = 同品阶中位数计价 575,000 灵石", () => {
    for (const id of ["tr_chaos_lotus", "tr_shanhe_scroll"]) {
      assert.ok(
        Math.abs(expectedCost(id) - 575_000) / 575_000 < 0.01,
        `${id} 期望成本 ${expectedCost(id)}`
      );
    }
  });

  it("法器/灵器阶：期望成本高于表格价（无低于表格价的套利口），且不超过 9.5 倍", () => {
    for (const [id, price] of Object.entries(TREASURE_GACHA_TABLE_PRICES)) {
      if (price >= 11_000) continue;
      const ratio = expectedCost(id) / price;
      assert.ok(ratio > 1, `${id} 期望成本不应低于表格价（ratio ${ratio.toFixed(3)}）`);
      assert.ok(ratio < 9.5, `${id} 期望成本不应超过表格价 9.5 倍（ratio ${ratio.toFixed(3)}）`);
    }
  });
});
