// 余下 5 颗丹（2026-12-08 导入：神行丹 / 辟谷丹 / 断肠丹 / 化功散 / 定颜丹）单测。
// 跑法：npm test（即 npx tsx --test tests/fivePills.test.ts）。
// 战斗模拟含 Math.random，以下断言只依赖确定性边界（封印 0 伤、断肠毒按百分比扣血、
// 闪避派生值）或统计上不可能落空的计数（30 场 × 12 回合的闪避出现次数）。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALCHEMY_RECIPES,
  createInitialPlayerState,
  HERB_GARDENS_CATALOG,
  ITEMS_CATALOG,
  MONSTERS_CATALOG,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import { computeDerivedStats, simulateMonsterBattle } from "../src/utils/gameCalculations";
import { handleUseItem } from "../src/handlers/cultivation";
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

/** 攻击 0、气血 1000 的弱体：裸伤每回合 4 点，12 回合 48 点，打不死任何 hp > 48 的怪。 */
function weakState(): PlayerState {
  const s = freshState();
  s.attack = 0;
  s.defense = 0;
  s.hp = 1000;
  s.maxHp = 1000;
  return s;
}

/** 战报 rounds 是日志行数组；回合数按“第X合”行计数。 */
function roundCount(report: { rounds: string[] }): number {
  return report.rounds.filter((l) => /^第\d+合/.test(l)).length;
}

describe("5 颗丹数据落点（表格原文）", () => {
  it("5 颗丹在物品表内，品阶/坊市价/丹毒与表格一致", () => {
    const want: Record<string, { name: string; rarity: string; price: number; toxicity: number }> = {
      pill_shenxing: { name: "神行丹", rarity: "凡品", price: 35, toxicity: 6 },
      pill_bigu: { name: "辟谷丹", rarity: "凡品", price: 10, toxicity: 2 },
      pill_duanchang: { name: "断肠丹", rarity: "凡品", price: 60, toxicity: 0 },
      pill_huagong: { name: "化功散", rarity: "灵品", price: 400, toxicity: 0 },
      pill_dingyan: { name: "定颜丹", rarity: "灵品", price: 1000, toxicity: 5 },
    };
    for (const [id, w] of Object.entries(want)) {
      const item = ITEMS_CATALOG[id];
      assert.ok(item, `丹药存在: ${id}`);
      assert.equal(item.name, w.name);
      assert.equal(item.category, "pill");
      assert.equal(item.rarity, w.rarity);
      assert.equal(item.price, w.price);
      assert.equal(item.toxicity, w.toxicity);
      assert.ok(!("cultivationPct" in item), `${w.name} 不带 cultivationPct（25 味计数不变）`);
    }
    assert.equal(ITEMS_CATALOG.pill_shenxing.combatBuff?.dodgePct, 5);
    assert.equal(ITEMS_CATALOG.pill_shenxing.combatBuff?.attackPct, 20);
    assert.equal(ITEMS_CATALOG.pill_bigu.hpRestorePct, 0.2);
    assert.equal(ITEMS_CATALOG.pill_duanchang.poisonKind, "dot");
    assert.equal(ITEMS_CATALOG.pill_duanchang.poisonDotPct, 5);
    assert.equal(ITEMS_CATALOG.pill_huagong.poisonKind, "seal");
    assert.equal(ITEMS_CATALOG.pill_dingyan.faceFreeze, true);
    assert.equal(ITEMS_CATALOG.pill_dingyan.lifetimeLimit, 1);
  });

  it("7 味新材料在物品表内，价格与表格一致", () => {
    const want: Record<string, number> = {
      herb_shenxingcao: 6,
      herb_gulingcao: 2,
      herb_duanchangcao: 8,
      core_dunang: 10,
      herb_huagongcao: 50,
      herb_fuxinhua: 60,
      herb_dingyanhua: 300,
    };
    for (const [id, price] of Object.entries(want)) {
      assert.ok(ITEMS_CATALOG[id], `材料存在: ${id}`);
      assert.equal(ITEMS_CATALOG[id].price, price);
    }
  });

  it("5 张丹方：成功率取表格原文，材料都在物品表内", () => {
    const want: Record<string, { rate: number; ings: [string, number][] }> = {
      recipe_pill_shenxing: { rate: 80, ings: [["herb_shenxingcao", 2], ["herb_ganlu", 1]] },
      recipe_pill_bigu: { rate: 90, ings: [["herb_gulingcao", 2], ["herb_ganlu", 1]] },
      recipe_pill_duanchang: { rate: 70, ings: [["herb_duanchangcao", 1], ["core_dunang", 1]] },
      recipe_pill_huagong: { rate: 60, ings: [["herb_huagongcao", 2], ["herb_fuxinhua", 1]] },
      recipe_pill_dingyan: { rate: 60, ings: [["herb_dingyanhua", 1], ["herb_lingzhi", 1]] },
    };
    for (const [rid, w] of Object.entries(want)) {
      const r = ALCHEMY_RECIPES.find((x) => x.id === rid);
      assert.ok(r, `丹方存在: ${rid}`);
      assert.equal(r.baseSuccessRate, w.rate);
      assert.equal(r.spiritStoneCost, 8);
      assert.deepEqual(
        r.ingredients.map((i) => [i.itemId, i.count]),
        w.ings
      );
      for (const [itemId] of w.ings) assert.ok(ITEMS_CATALOG[itemId], `材料在物品表内: ${itemId}`);
    }
  });

  it("新材料进药圃，毒囊由毒系怪掉落", () => {
    const slope = HERB_GARDENS_CATALOG.find((g) => g.id === "garden_green_slope");
    const pool = HERB_GARDENS_CATALOG.find((g) => g.id === "garden_cold_pool");
    assert.ok(slope?.herbs.some((h) => h.itemId === "herb_shenxingcao"));
    assert.ok(slope?.herbs.some((h) => h.itemId === "herb_gulingcao"));
    assert.ok(slope?.herbs.some((h) => h.itemId === "herb_duanchangcao"));
    assert.ok(pool?.herbs.some((h) => h.itemId === "herb_huagongcao"));
    assert.ok(pool?.herbs.some((h) => h.itemId === "herb_fuxinhua"));
    assert.ok(pool?.herbs.some((h) => h.itemId === "herb_dingyanhua"));
    for (const monId of ["mon_ys004", "mon_ys005"]) {
      const mon = MONSTERS_CATALOG.find((m) => m.id === monId);
      assert.ok(mon?.dropItems?.some((d) => d.itemId === "core_dunang"), `毒囊掉落: ${monId}`);
    }
  });
});

describe("神行丹闪避", () => {
  it("战斗增益 dodgePct 进入派生：神行 +5，无增益为 0", () => {
    const s = freshState();
    s.activeCombatBuff = {
      attackPct: 20,
      dodgePct: 5,
      expiresAt: Date.now() + 600000,
      label: "神行",
    };
    assert.equal(computeDerivedStats(s).dodgeChancePct, 5);
    assert.equal(computeDerivedStats(freshState()).dodgeChancePct, 0);
  });

  it("闪避 50 时 30 场战斗必有反扑落空（对照：无闪避 0 次）", () => {
    const monster = MONSTERS_CATALOG.find((m) => m.name === "岩甲穿山兽");
    assert.ok(monster, "岩甲穿山兽存在");
    assert.ok(monster.hp > 48, "裸伤 12 回合打不死，战斗打满");
    const countDodges = (withDodge: boolean) => {
      let n = 0;
      for (let i = 0; i < 30; i++) {
        const s = weakState();
        if (withDodge) {
          s.activeCombatBuff = {
            dodgePct: 50,
            expiresAt: Date.now() + 600000,
            label: "神行",
          };
        }
        const d = computeDerivedStats(s);
        const { report } = simulateMonsterBattle(s, d, monster);
        assert.equal(roundCount(report), 12, "战斗打满 12 回合");
        n += report.rounds.filter((l) => l.includes("身法如风")).length;
      }
      return n;
    };
    assert.equal(countDodges(false), 0);
    assert.ok(countDodges(true) > 0, "30 场 × 12 回合，闪避 50% 应多次落空");
  });
});

describe("断肠丹 / 化功散（涂毒备战）", () => {
  it("行囊中毒丹：中品断肠毒 5%，极品 9%；化功散封印", () => {
    const s = freshState();
    s.inventory = { pill_duanchang: 2, pill_huagong: 1 };
    const { ctx, get } = makeCtx(s);
    const msg1 = handleUseItem(ctx, "pill_duanchang", "中品");
    assert.match(msg1, /涂毒备战/);
    assert.equal(get().armedPoison?.kind, "dot");
    assert.equal(get().armedPoison?.dotPct, 5);
    assert.equal(get().inventory.pill_duanchang, 1);
    const msg2 = handleUseItem(ctx, "pill_duanchang", "极品");
    assert.match(msg2, /涂毒备战/);
    assert.equal(get().armedPoison?.dotPct, 9);
    const msg3 = handleUseItem(ctx, "pill_huagong", "中品");
    assert.match(msg3, /涂毒备战/);
    assert.equal(get().armedPoison?.kind, "seal");
    assert.equal(get().inventory.pill_huagong, 0);
  });

  it("断肠毒 50%：弱体两回合毒死岩甲穿山兽（无毒则 12 回合打不死）", () => {
    const monster = MONSTERS_CATALOG.find((m) => m.name === "岩甲穿山兽");
    assert.ok(monster, "岩甲穿山兽存在");
    const s = weakState();
    const d = computeDerivedStats(s);
    const plain = simulateMonsterBattle(s, d, monster);
    assert.equal(plain.report.victory, false);
    assert.equal(roundCount(plain.report), 12);
    const poisoned = simulateMonsterBattle(s, d, monster, {
      kind: "dot",
      dotPct: 50,
      label: "断肠丹",
    });
    assert.equal(poisoned.report.victory, true);
    assert.ok(roundCount(poisoned.report) <= 2, "毒伤两回合内致死");
    assert.ok(poisoned.report.rounds.some((l) => l.includes("断肠毒发作")));
  });

  it("化功散封印：顶阶怪反扑 0 伤、打满 12 回合；无封印则第一回合即死", () => {
    const monster = [...MONSTERS_CATALOG].sort((a, b) => b.attack - a.attack)[0];
    assert.ok(monster.attack >= 2000, "顶阶怪一击必杀 1000 气血弱体");
    const s = weakState();
    const d = computeDerivedStats(s);
    const plain = simulateMonsterBattle(s, d, monster);
    assert.equal(plain.report.victory, false);
    assert.equal(plain.report.hpRemaining, 10, "败场气血下限 10");
    const sealed = simulateMonsterBattle(s, d, monster, { kind: "seal", label: "化功散" });
    assert.equal(sealed.report.victory, false);
    assert.equal(sealed.report.hpRemaining, 1000);
    assert.equal(roundCount(sealed.report), 12);
    assert.ok(sealed.report.rounds.some((l) => l.includes("化功散封住妖兽灵力")));
  });
});

describe("辟谷丹 / 定颜丹", () => {
  it("辟谷丹回复 20% 最大气血（中品），丹毒 2", () => {
    const s = freshState();
    s.hp = 100;
    s.maxHp = 1000;
    s.inventory = { pill_bigu: 1 };
    const { ctx, get } = makeCtx(s);
    const expectHeal = Math.round(0.2 * ctx.derived.effectiveMaxHp);
    const msg = handleUseItem(ctx, "pill_bigu", "中品");
    assert.match(msg, new RegExp(`气血回复 ${expectHeal}`));
    assert.equal(get().hp, 100 + expectHeal);
    assert.equal(get().pillToxicity, 2);
  });

  it("定颜丹：服下定格年龄，终身仅 1 颗，再服拒绝", () => {
    const s = freshState();
    s.ageYears = 123;
    s.inventory = { pill_dingyan: 2 };
    const { ctx, get } = makeCtx(s);
    const msg = handleUseItem(ctx, "pill_dingyan", "中品");
    assert.match(msg, /容颜定格在 123 岁/);
    assert.equal(get().faceFixedAge, 123);
    assert.equal(get().inventory.pill_dingyan, 1);
    assert.equal((get().pillUseCounts ?? {}).pill_dingyan, 1);
    // 寿元本身不受影响：年龄与上限照常
    assert.equal(get().ageYears, 123);
    // 终身 1 颗：第二颗须用新状态重建 ctx（真实 App 每渲染重建 ctx），再服应拒绝且不消耗
    const { ctx: ctx2, get: get2 } = makeCtx(get());
    const msg2 = handleUseItem(ctx2, "pill_dingyan", "中品");
    assert.match(msg2, /一生仅可服用1颗/);
    assert.equal(get2().faceFixedAge, 123);
    assert.equal(get2().inventory.pill_dingyan, 1);
  });
});
