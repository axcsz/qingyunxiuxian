// pillQuality.ts 单测（Node 原生 test + assert，经 tsx 运行）。
// 跑法：npm test
// 覆盖：品质掷骰概率表（注入 rand，确定性）、极品封顶、期望倍率 ≈ 1.0（2000h 平衡锚）、
// 丹雷劫公式上下限、品质记账的旧档兜底/截断/取用顺序、渡劫丹按品质加成。
// 注意：qualityRollChances/rollPillQuality/expectedQualityEffectMultiplier 的签名均为
// (alchemyLevel, minAlchemyLevel, furnaceTierIndex)，余量 M = 丹道 − 需阶 + 炉子加成，
// 且 M 在实现内以 max(0, …) 钳制——负余量与 M=0 同分布，品阶难度由“需丹道阶”门槛体现。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addPillQualityCounts,
  effectivePillQualityCounts,
  expectedQualityEffectMultiplier,
  FURNACE_TIERS,
  pillTribulationRate,
  QUALITY_ORDER,
  qualityRollChances,
  rollPillQuality,
  rollPillTribulation,
  takePillQuality,
} from "../src/utils/pillQuality";
import { getBestTribulationPill } from "../src/utils/gameCalculations";
import type { PillQuality } from "../src/types/game";

const approx = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// 掷骰分布用近似比较：mid 由 1 − 极 − 上 − 下算出，带浮点尘（如 0.5800000000000001），
// deepStrictEqual 会误报；各档误差 < 1e-9 即视为一致。
function assertChances(
  actual: { low: number; mid: number; high: number; extreme: number },
  expected: { low: number; mid: number; high: number; extreme: number }
) {
  for (const k of ["low", "mid", "high", "extreme"] as const) {
    assert.ok(approx(actual[k], expected[k]), `${k}: 实得 ${actual[k]}，期望 ${expected[k]}`);
  }
}

// M=0 分布：下 30% / 中 58% / 上 10% / 极 2%。
const M0 = { low: 0.3, mid: 0.58, high: 0.1, extreme: 0.02 };

describe("品质掷骰表", () => {
  it("M=0（丹道 1 阶炼 1 品丹、青铜古鼎）：下 30% / 中 58% / 上 10% / 极 2%", () => {
    assertChances(qualityRollChances(1, 1, 0), M0);
  });

  it("注入 rand 时掷骰落在对应区间（M=0：下 <0.3 ≤ 中 <0.88 ≤ 上 <0.98 ≤ 极；边界取邻近值避浮点尘）", () => {
    assert.equal(rollPillQuality(1, 1, 0, () => 0.299), "下品");
    assert.equal(rollPillQuality(1, 1, 0, () => 0.301), "中品");
    assert.equal(rollPillQuality(1, 1, 0, () => 0.879), "中品");
    assert.equal(rollPillQuality(1, 1, 0, () => 0.881), "上品");
    assert.equal(rollPillQuality(1, 1, 0, () => 0.979), "上品");
    assert.equal(rollPillQuality(1, 1, 0, () => 0.981), "极品");
  });

  it("M=10（丹道 11 阶炼 1 品丹）：下 22% / 中 50% / 上 18% / 极 10%", () => {
    assertChances(qualityRollChances(11, 1, 0), {
      low: 0.22,
      mid: 0.5,
      high: 0.18,
      extreme: 0.1,
    });
  });

  it("M=35 时极品封顶 30%、下品下限 5%：下 5% / 中 27% / 上 38% / 极 30%", () => {
    assertChances(qualityRollChances(36, 1, 0), {
      low: 0.05,
      mid: 0.27,
      high: 0.38,
      extreme: 0.3,
    });
  });

  it("M=100 时三档全部封顶：下 5% / 中 25% / 上 40% / 极 30%", () => {
    assertChances(qualityRollChances(101, 1, 0), {
      low: 0.05,
      mid: 0.25,
      high: 0.4,
      extreme: 0.3,
    });
  });

  it("品阶越高越难出高品质：同丹道 8 阶，1 品丹 M=7，9 品丹 M=0", () => {
    const low = qualityRollChances(8, 1, 0);
    const high = qualityRollChances(8, 8, 0);
    assertChances(high, M0);
    assertChances(low, { low: 0.244, mid: 0.524, high: 0.156, extreme: 0.076 });
    assert.ok(low.extreme > high.extreme);
    assert.ok(low.high > high.high);
    assert.ok(low.low < high.low);
  });

  it("负余量钳制为 0，与 M=0 同分布（难度由需丹道阶门槛体现）", () => {
    assertChances(qualityRollChances(1, 9, 0), M0);
    assertChances(qualityRollChances(1, 1, undefined), M0);
  });

  it("仙器炉（+8）能把同一次掷骰从中品抬到上品", () => {
    // r=0.86：青铜古鼎 M=0 时 0.86 < 0.88 → 中品；仙器炉 M=8 时区间为下 <0.236 ≤ 中 <0.752 ≤ 上 <0.916 → 上品。
    assert.equal(rollPillQuality(1, 1, 0, () => 0.86), "中品");
    assert.equal(rollPillQuality(1, 1, 4, () => 0.86), "上品");
  });

  it("炼丹炉五档：名称/器阶/升级费/品质加成", () => {
    assert.equal(FURNACE_TIERS.length, 5);
    assert.deepEqual(
      FURNACE_TIERS.map((f) => f.name),
      ["青铜古鼎", "紫金丹鼎", "九转玄鼎", "太清仙鼎", "混元造化鼎"]
    );
    assert.deepEqual(
      FURNACE_TIERS.map((f) => f.tier),
      ["法器", "灵器", "法宝", "灵宝", "仙器"]
    );
    assert.deepEqual(
      FURNACE_TIERS.map((f) => f.upgradeCost),
      [0, 500, 2000, 8000, 30000]
    );
    assert.deepEqual(
      FURNACE_TIERS.map((f) => f.rollBonus),
      [0, 2, 4, 6, 8]
    );
  });
});

describe("期望效果倍率 ≈ 1.0（2000h 平衡锚）", () => {
  it("M=0 时 E≈0.986，M=5 时 E≈1.038，M=10 时 E≈1.09", () => {
    assert.ok(approx(expectedQualityEffectMultiplier(1, 1, 0), 0.986));
    assert.ok(approx(expectedQualityEffectMultiplier(6, 1, 0), 1.038));
    assert.ok(approx(expectedQualityEffectMultiplier(11, 1, 0), 1.09));
  });
  it("M=20 时 E≈1.194，M=35 时 E≈1.344，封顶 1.35（M≥37.5）", () => {
    assert.ok(approx(expectedQualityEffectMultiplier(21, 1, 0), 1.194));
    assert.ok(approx(expectedQualityEffectMultiplier(36, 1, 0), 1.344));
    assert.ok(approx(expectedQualityEffectMultiplier(101, 1, 0), 1.35));
  });
  it("模拟不消费丹药：掷骰期望倍率只影响丹药收益，不拉动混合 B 时长", () => {
    // 模拟器（scripts/simulate-balance.mjs）不建模丹药消费，故掷骰表不改变模拟结果；
    // 此处仅锁定 M=0 期望倍率与 1.0 的偏差在 ±2% 内。
    assert.ok(Math.abs(expectedQualityEffectMultiplier(1, 1, 0) - 1) < 0.02);
  });
});

describe("丹雷劫", () => {
  it("基础 60% +（境界档 − 品阶）×10%，夹在 20%–90%", () => {
    assert.equal(pillTribulationRate(7, 7), 60);
    assert.equal(pillTribulationRate(10, 7), 90); // 60 + 30 = 90（上限）
    assert.equal(pillTribulationRate(10, 9), 70);
    assert.equal(pillTribulationRate(7, 9), 40);
    assert.equal(pillTribulationRate(1, 9), 20); // 60 − 80 → 下限 20
    assert.equal(pillTribulationRate(3, 8), 20); // 60 − 50 → 下限 20
  });

  it("注入 rand 时判定落在对应区间", () => {
    assert.equal(rollPillTribulation(7, 7, () => 0.59), true);
    assert.equal(rollPillTribulation(7, 7, () => 0.6), false);
    assert.equal(rollPillTribulation(10, 9, () => 0.69), true);
    assert.equal(rollPillTribulation(10, 9, () => 0.7), false);
  });
});

describe("品质记账", () => {
  const inv = { pill_gather_qi: 3 };
  it("无记账的旧档：全部按中品计", () => {
    assert.deepEqual(effectivePillQualityCounts(inv, undefined, "pill_gather_qi"), {
      下品: 0,
      中品: 3,
      上品: 0,
      极品: 0,
    });
  });

  it("记账多于持有：从低品质截断（下品先扣）", () => {
    const counts = { pill_gather_qi: { 下品: 2, 中品: 2, 上品: 1 } };
    assert.deepEqual(effectivePillQualityCounts(inv, counts, "pill_gather_qi"), {
      下品: 0,
      中品: 2,
      上品: 1,
      极品: 0,
    });
  });

  it("记账少于持有：不足按中品补齐", () => {
    const counts = { pill_gather_qi: { 极品: 1 } };
    assert.deepEqual(effectivePillQualityCounts(inv, counts, "pill_gather_qi"), {
      下品: 0,
      中品: 2,
      上品: 0,
      极品: 1,
    });
  });

  it("addPillQualityCounts 累加并清理零值", () => {
    const c1 = addPillQualityCounts(undefined, "pill_gather_qi", "上品", 2);
    assert.deepEqual(c1, { pill_gather_qi: { 上品: 2 } });
    const c2 = addPillQualityCounts(c1, "pill_gather_qi", "极品", 1);
    assert.deepEqual(c2, { pill_gather_qi: { 上品: 2, 极品: 1 } });
  });

  it("takePillQuality：按指定顺序取用（出售先低、突破取最高）", () => {
    const inv5 = { pill_gather_qi: 5 };
    const counts = {
      pill_gather_qi: { 下品: 1, 中品: 2, 上品: 1, 极品: 1 },
    };
    // 出售：最低优先
    const sell = takePillQuality(counts, inv5, "pill_gather_qi", 2, QUALITY_ORDER);
    assert.deepEqual(sell.taken, [
      { quality: "下品", qty: 1 },
      { quality: "中品", qty: 1 },
    ]);
    // 服用指定品质
    const use = takePillQuality(counts, inv5, "pill_gather_qi", 1, ["极品"]);
    assert.deepEqual(use.taken, [{ quality: "极品", qty: 1 }]);
    // 取用超过持有：按有效数量封顶
    const over = takePillQuality(counts, inv5, "pill_gather_qi", 99, QUALITY_ORDER);
    assert.equal(
      over.taken.reduce((s, t) => s + t.qty, 0),
      5
    );
  });

  it("takePillQuality：旧档无记账时按中品取用", () => {
    const r = takePillQuality(undefined, inv, "pill_gather_qi", 2, QUALITY_ORDER);
    assert.deepEqual(r.taken, [{ quality: "中品", qty: 2 }]);
    assert.deepEqual(r.counts, { pill_gather_qi: { 中品: 1 } });
  });
});

describe("渡劫丹按品质加成", () => {
  it("无记账的旧档：按中品（倍率 1.0）计，与旧版行为一致", () => {
    const inv2 = { pill_form_gold_core: 1 };
    const best = getBestTribulationPill(inv2, 3);
    assert.ok(best);
    assert.equal(best.quality, "中品");
    assert.equal(best.boost, 30);
  });

  it("持有极品渡劫丹：加成 ×1.8", () => {
    const inv2 = { pill_form_gold_core: 1 };
    const counts = { pill_form_gold_core: { 极品: 1 } as Partial<Record<PillQuality, number>> };
    const best = getBestTribulationPill(inv2, 3, counts);
    assert.ok(best);
    assert.equal(best.quality, "极品");
    assert.equal(best.boost, 54); // 30 × 1.8
  });

  it("持有下品渡劫丹：加成 ×0.8；有中品时取最高品质", () => {
    const inv2 = { pill_form_gold_core: 2 };
    const counts = {
      pill_form_gold_core: { 下品: 1, 中品: 1 } as Partial<Record<PillQuality, number>>,
    };
    const best = getBestTribulationPill(inv2, 3, counts);
    assert.ok(best);
    assert.equal(best.quality, "中品"); // 取最高品质
    assert.equal(best.boost, 30);
    const onlyLow = getBestTribulationPill(
      { pill_form_gold_core: 1 },
      3,
      { pill_form_gold_core: { 下品: 1 } as Partial<Record<PillQuality, number>> }
    );
    assert.ok(onlyLow);
    assert.equal(onlyLow.quality, "下品");
    assert.equal(onlyLow.boost, 24); // 30 × 0.8
  });

  it("跨阶衰减在品质缩放之后：极品跨阶丹加成 = round(30×1.8×0.4)=22", () => {
    const inv2 = { pill_form_gold_core: 1 };
    const counts = { pill_form_gold_core: { 极品: 1 } as Partial<Record<PillQuality, number>> };
    const best = getBestTribulationPill(inv2, 5, counts); // tier 5 用金丹丹，跨阶
    assert.ok(best);
    assert.equal(best.quality, "极品");
    assert.equal(best.boost, 22);
  });
});
