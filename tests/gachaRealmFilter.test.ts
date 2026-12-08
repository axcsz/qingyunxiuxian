// 法宝抽奖境界过滤（审计 3-H3，2026-12-08）回归测试。
// 跑法：npx tsx --test tests/gachaRealmFilter.test.ts（不接入 package.json，见任务说明）。
// 覆盖：54 件灵宝全部有 minRealmIndex（器阶→境界：法器炼气 0 / 灵器筑基 10 /
// 法宝金丹 20 / 灵宝元婴 24 / 仙器化神 28 / 神器 28 / 圣器 32 / 道器 36，
// 后三档沿用 FB049–054 已有值）；rollSpiritTreasure(realmIndex) 只抽
// minRealmIndex ≤ 境界的灵宝，权重按过滤后池子重归一化（单件权重不动）；
// handleDrawTreasure 按玩家境界过滤，+9 已满不耗灵石逻辑在过滤下保留。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SPIRIT_TREASURES_CATALOG,
  TREASURE_GACHA_WEIGHTS,
  createInitialPlayerState,
  maxDrawableTreasureTier,
  rollSpiritTreasure,
} from "../src/data/cultivationData";
import type { ArtifactTier, PlayerState, SpiritRoot } from "../src/types/game";
import { handleDrawTreasure } from "../src/handlers/combat";
import { computeDerivedStats } from "../src/utils/gameCalculations";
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

const TIER_MIN_REALM: Record<ArtifactTier, number> = {
  "法器": 0,
  "灵器": 10,
  "法宝": 20,
  "灵宝": 24,
  "仙器": 28,
  "神器": 28,
  "圣器": 32,
  "道器": 36,
};

const defById = new Map(SPIRIT_TREASURES_CATALOG.map((t) => [t.id, t]));

/** 某境界可抽的权重池（与 rollSpiritTreasure 内的过滤同口径）。 */
function filteredPool(realmIndex: number) {
  return TREASURE_GACHA_WEIGHTS.filter((w) => (defById.get(w.id)?.minRealmIndex ?? 0) <= realmIndex);
}

/** 把 Math.random 定到恰好抽中指定灵宝的区间（按给定池子重归一化后的权重顺序扣减）。 */
function stubRandomForTreasureInPool(id: string, realmIndex?: number) {
  const pool = realmIndex === undefined ? TREASURE_GACHA_WEIGHTS : filteredPool(realmIndex);
  const total = pool.reduce((a, w) => a + w.weight, 0);
  let cum = 0;
  for (const w of pool) {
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

/** 以固定网格扫过 [0,1)，收集 rollSpiritTreasure 在某境界下的全部抽中结果。 */
function sweepDraws(realmIndex: number, steps: number): Set<string> {
  const seen = new Set<string>();
  const orig = Math.random;
  try {
    for (let i = 0; i < steps; i++) {
      const v = i / steps;
      Math.random = () => v;
      seen.add(rollSpiritTreasure(realmIndex).id);
    }
  } finally {
    Math.random = orig;
  }
  return seen;
}

describe("灵宝 minRealmIndex 数据（3-H3）", () => {
  it("54 件灵宝全部有 minRealmIndex，且与器阶对应（法器 0 / 灵器 10 / 法宝 20 / 灵宝 24 / 仙器 28 / 神器 28 / 圣器 32 / 道器 36）", () => {
    assert.equal(SPIRIT_TREASURES_CATALOG.length, 54);
    for (const t of SPIRIT_TREASURES_CATALOG) {
      assert.equal(
        t.minRealmIndex,
        TIER_MIN_REALM[t.tier],
        `${t.id}（${t.name}，${t.tier}）minRealmIndex 应为 ${TIER_MIN_REALM[t.tier]}，实为 ${t.minRealmIndex}`
      );
    }
  });

  it("FB049–054 沿用已有值：神器 28 / 圣器 32 / 道器 36（诛仙剑/玄黄宝塔/聚灵仙葫 28，太极图/盘古斧 32，混沌珠 36）", () => {
    const expect: Record<string, number> = {
      tr_fb049: 28,
      tr_fb050: 28,
      tr_fb051: 28,
      tr_fb052: 32,
      tr_fb053: 32,
      tr_fb054: 36,
    };
    for (const [id, v] of Object.entries(expect)) {
      assert.equal(defById.get(id)?.minRealmIndex, v, `${id} minRealmIndex 应为 ${v}`);
    }
  });

  it("maxDrawableTreasureTier：炼气法器 / 筑基灵器 / 金丹法宝 / 元婴灵宝 / 化神神器 / 炼虚圣器 / 合体及以上道器", () => {
    assert.equal(maxDrawableTreasureTier(0), "法器");
    assert.equal(maxDrawableTreasureTier(9), "法器");
    assert.equal(maxDrawableTreasureTier(10), "灵器");
    assert.equal(maxDrawableTreasureTier(20), "法宝");
    assert.equal(maxDrawableTreasureTier(24), "灵宝");
    assert.equal(maxDrawableTreasureTier(28), "神器");
    assert.equal(maxDrawableTreasureTier(32), "圣器");
    assert.equal(maxDrawableTreasureTier(36), "道器");
    assert.equal(maxDrawableTreasureTier(51), "道器");
  });
});

describe("rollSpiritTreasure 按境界过滤（3-H3）", () => {
  it("不传境界时沿用旧行为：全池 54 件，混沌珠仍可抽中（秘境/试炼免费感召口径不变）", () => {
    const restore = stubRandomForTreasureInPool("tr_fb054");
    try {
      assert.equal(rollSpiritTreasure().id, "tr_fb054");
    } finally {
      restore();
    }
  });

  it("各境界档：池内每件都可抽中，池外每件都抽不到（7 档 × 54 件定向抽取）", () => {
    for (const realmIndex of [0, 10, 20, 24, 28, 32, 36]) {
      for (const t of SPIRIT_TREASURES_CATALOG) {
        if ((t.minRealmIndex ?? 0) <= realmIndex) {
          // 池内：按过滤后池子定点抽取，必须抽中该件。
          const restore = stubRandomForTreasureInPool(t.id, realmIndex);
          try {
            assert.equal(
              rollSpiritTreasure(realmIndex).id,
              t.id,
              `境界 ${realmIndex} 应能抽中 ${t.id}`
            );
          } finally {
            restore();
          }
        } else {
          // 池外：按全池定点抽取该件的位置，过滤后必须落到另一件池内灵宝。
          const restore = stubRandomForTreasureInPool(t.id);
          try {
            const got = rollSpiritTreasure(realmIndex);
            assert.notEqual(got.id, t.id, `境界 ${realmIndex} 不应抽中 ${t.id}`);
            assert.ok(
              (got.minRealmIndex ?? 0) <= realmIndex,
              `境界 ${realmIndex} 抽中的 ${got.id} 应在池内`
            );
          } finally {
            restore();
          }
        }
      }
    }
  });

  it("炼气（0）网格扫描：只抽中 10 件法器，且 10 件全部可抽中", () => {
    const seen = sweepDraws(0, 2000);
    const expected = new Set(
      SPIRIT_TREASURES_CATALOG.filter((t) => (t.minRealmIndex ?? 0) <= 0).map((t) => t.id)
    );
    assert.equal(expected.size, 10);
    assert.deepEqual(seen, expected);
  });

  it("化神（28）网格扫描：抽不到圣器/道器（太极图/盘古斧/混沌珠），抽得到神器（诛仙剑）", () => {
    const seen = sweepDraws(28, 20000);
    assert.ok(!seen.has("tr_fb052"), "化神不应抽中太极图（圣器，32）");
    assert.ok(!seen.has("tr_fb053"), "化神不应抽中盘古斧（圣器，32）");
    assert.ok(!seen.has("tr_fb054"), "化神不应抽中混沌珠（道器，36）");
    assert.ok(seen.has("tr_fb049"), "化神应能抽中诛仙剑（神器，28）");
    assert.ok(seen.has("tr_chaos_lotus"), "化神应能抽中十二品混沌青莲（仙器，28）");
  });

  it("权重按过滤后池子重归一化（单件权重不动）：炼气池内 fb001/fb002 抽中比 ≈ 权重比", () => {
    const counts = new Map<string, number>();
    const orig = Math.random;
    const steps = 20000;
    try {
      for (let i = 0; i < steps; i++) {
        const v = i / steps;
        Math.random = () => v;
        const id = rollSpiritTreasure(0).id;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    } finally {
      Math.random = orig;
    }
    const w1 = TREASURE_GACHA_WEIGHTS.find((w) => w.id === "tr_fb001")!.weight;
    const w2 = TREASURE_GACHA_WEIGHTS.find((w) => w.id === "tr_fb002")!.weight;
    const ratio = (counts.get("tr_fb001") ?? 0) / (counts.get("tr_fb002") ?? 1);
    const expected = w1 / w2;
    assert.ok(
      Math.abs(ratio - expected) / expected < 0.05,
      `fb001/fb002 抽中比 ${ratio.toFixed(3)} 应≈权重比 ${expected.toFixed(3)}`
    );
  });

  it("权重值本身未动：总权重仍为 1000，混沌珠权重仍为 0.01125", () => {
    const total = TREASURE_GACHA_WEIGHTS.reduce((a, w) => a + w.weight, 0);
    assert.ok(Math.abs(total - 1000) < 0.01, `总权重应为 1000，实为 ${total}`);
    assert.equal(TREASURE_GACHA_WEIGHTS.find((w) => w.id === "tr_fb054")?.weight, 0.01125);
  });
});

describe("handleDrawTreasure 按玩家境界过滤（3-H3）", () => {
  it("炼气期定点抽混沌珠位置：抽不到道器，改为法器，照常扣 90 灵石", () => {
    const s = freshState();
    s.treasures = {}; // 初始自带清风镇魂铃（灵器），先清空以便只断言本次抽中
    s.spiritStones = 1000;
    const h = makeCtx(s);
    const restore = stubRandomForTreasureInPool("tr_fb054");
    try {
      const msg = handleDrawTreasure(h.ctx);
      assert.ok(!msg.includes("混沌珠"), `炼气抽宝不应出混沌珠：${msg}`);
    } finally {
      restore();
    }
    assert.equal(h.get().spiritStones, 910);
    const gotIds = Object.keys(h.get().treasures);
    assert.equal(gotIds.length, 1);
    assert.equal(defById.get(gotIds[0])?.tier, "法器");
    assert.equal(h.get().treasures[gotIds[0]].level, 1);
    assert.equal(h.get().treasures[gotIds[0]].equipped, true);
  });

  it("化神期可抽诛仙剑、仍抽不到混沌珠；合体期可抽混沌珠", () => {
    const s = freshState();
    s.realmIndex = 28;
    s.spiritStones = 1000;
    const h = makeCtx(s);
    const r1 = stubRandomForTreasureInPool("tr_fb049", 28);
    try {
      const msg = handleDrawTreasure(h.ctx);
      assert.match(msg, /诛仙剑/);
    } finally {
      r1();
    }
    assert.equal(h.get().spiritStones, 910);
    assert.ok(h.get().treasures["tr_fb049"]);

    const s2 = freshState();
    s2.realmIndex = 28;
    s2.spiritStones = 1000;
    const h2 = makeCtx(s2);
    const r2 = stubRandomForTreasureInPool("tr_fb054");
    try {
      const msg = handleDrawTreasure(h2.ctx);
      assert.ok(!msg.includes("混沌珠"), `化神抽宝不应出混沌珠：${msg}`);
    } finally {
      r2();
    }
    assert.equal(h2.get().spiritStones, 910);
    assert.ok(!h2.get().treasures["tr_fb054"]);

    const s3 = freshState();
    s3.realmIndex = 36;
    s3.spiritStones = 1000;
    const h3 = makeCtx(s3);
    const r3 = stubRandomForTreasureInPool("tr_fb054", 36);
    try {
      const msg = handleDrawTreasure(h3.ctx);
      assert.match(msg, /混沌珠/);
    } finally {
      r3();
    }
    assert.equal(h3.get().spiritStones, 910);
    assert.ok(h3.get().treasures["tr_fb054"]);
  });

  it("过滤下 +9 已满逻辑保留：炼气期抽中已满 +9 的法器，本次不耗灵石、不升重", () => {
    const s = freshState();
    s.treasures = { tr_fb001: { treasureId: "tr_fb001", level: 9, equipped: true } };
    s.spiritStones = 1000;
    const h = makeCtx(s);
    const restore = stubRandomForTreasureInPool("tr_fb001", 0);
    try {
      const msg = handleDrawTreasure(h.ctx);
      assert.match(msg, /\+9 重极致/);
      assert.match(msg, /不耗灵石/);
    } finally {
      restore();
    }
    assert.equal(h.get().spiritStones, 1000);
    assert.equal(h.get().treasures["tr_fb001"].level, 9);
  });

  it("灵石不足 90 仍拒绝（价格与单抽逻辑不动）", () => {
    const s = freshState();
    s.spiritStones = 89;
    const h = makeCtx(s);
    assert.equal(handleDrawTreasure(h.ctx), "灵石不足 90 枚。");
    assert.equal(h.get().spiritStones, 89);
  });
});
