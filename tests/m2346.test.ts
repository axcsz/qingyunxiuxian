// 中危批次 M2346（审计 1-M2 / 1-M3 / 1-M4 / 1-M6 / 6-R1 / 6-低-16 / 2-低-12，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/m2346.test.ts）。
// 覆盖：败场 0 修为与平局 15% 补偿、扫荡灵石单次封顶、寿尽判定、
// 手动吐纳的挂机互斥/寿尽封锁/10 秒冷却，以及初始态与新存档字段。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createInitialPlayerState } from "../src/data/cultivationData";
import type { MonsterDef, PlayerState, SpiritRoot } from "../src/types/game";
import {
  SWEEP_STONES_CAP,
  capSweepStones,
  computeDerivedStats,
  isLifespanExhausted,
  simulateMonsterBattle,
} from "../src/utils/gameCalculations";
import { handleManualMeditate } from "../src/handlers/cultivation";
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

/** 裸体初始状态（炼气一层、人族、剑修）。 */
function freshState(): PlayerState {
  return createInitialPlayerState("测试道友", BARE_ROOT, 0, "human", "sword");
}

/** 血厚攻高的试炼傀儡：玩家 12 回合内打不死它，它的输出可秒杀初始状态，也可被超高气血硬扛。 */
const TOY_MONSTER: MonsterDef = {
  id: "test_dummy",
  name: "试炼石傀儡",
  realmLabel: "测试",
  recommendedTier: 0,
  region: "测试",
  hp: 10_000_000,
  attack: 1000,
  defense: 0,
  cultivationReward: 1000,
  stoneReward: 0,
  dropItems: [],
  description: "测试用傀儡",
};

/** 手动吐纳驱动：每次调用构造带最新 state/derived 的 ctx（handler 会读 lastManualMeditateAt）。 */
function makeDriver(s: PlayerState) {
  let cur: PlayerState | null = s;
  const run = () => {
    const ctx: HandlerCtx = {
      state: cur as PlayerState,
      derived: computeDerivedStats(cur as PlayerState),
      setGameState: (u) => {
        cur = typeof u === "function" ? (u as (p: PlayerState | null) => PlayerState | null)(cur) : u;
      },
      setLastBattle: () => {},
    };
    return handleManualMeditate(ctx);
  };
  return { run, get: () => cur as PlayerState };
}

describe("败场修为（1-M2 / 6-低-12）", () => {
  it("气血耗尽战败给 0 修为，不再给 15%", () => {
    const s = freshState();
    s.hp = 1;
    const result = simulateMonsterBattle(s, computeDerivedStats(s), TOY_MONSTER);
    assert.equal(result.report.victory, false);
    assert.equal(result.report.cultivationGained, 0);
  });

  it("平局（12 回合未分胜负）保留 15% 补偿", () => {
    const s = freshState();
    s.hp = 1_000_000;
    const result = simulateMonsterBattle(s, computeDerivedStats(s), TOY_MONSTER);
    assert.equal(result.report.victory, false);
    assert.equal(result.report.cultivationGained, Math.round(TOY_MONSTER.cultivationReward * 0.15));
  });
});

describe("扫荡灵石封顶（6-低-16 / 2-低-12）", () => {
  it("单次灵石上限与修为上限同为 4000", () => {
    assert.equal(SWEEP_STONES_CAP, 4000);
    assert.equal(capSweepStones(1200), 1200);
    assert.equal(capSweepStones(0), 0);
    assert.equal(capSweepStones(999_999), SWEEP_STONES_CAP);
  });
});

describe("寿元耗尽判定（1-M3 / 6-R1）", () => {
  it("年龄达到上限且非无限寿元才算耗尽", () => {
    const s = freshState();
    assert.equal(isLifespanExhausted(s, false), false);
    s.ageYears = s.maxLifespan - 1;
    assert.equal(isLifespanExhausted(s, false), false);
    s.ageYears = s.maxLifespan;
    assert.equal(isLifespanExhausted(s, false), true);
    assert.equal(isLifespanExhausted(s, true), false);
  });

  it("新存档 lastManualMeditateAt 默认为 0", () => {
    assert.equal(freshState().lastManualMeditateAt, 0);
  });
});

describe("手动吐纳（1-M4 / 1-M6 / 1-M3）", () => {
  it("首次吐纳给 4 秒修为，并记录时间戳", () => {
    const driver = makeDriver(freshState());
    const before = driver.get().cultivation;
    const msg = driver.run();
    assert.match(msg, /引灵吐纳/);
    assert.ok(driver.get().cultivation > before);
    assert.ok((driver.get().lastManualMeditateAt ?? 0) > 0);
  });

  it("10 秒冷却内再点被拒绝，且不重复加修为", () => {
    const driver = makeDriver(freshState());
    driver.run();
    const afterFirst = driver.get();
    const msg = driver.run();
    assert.match(msg, /气息未匀/);
    assert.equal(driver.get().cultivation, afterFirst.cultivation);
    assert.equal(driver.get().lastManualMeditateAt, afterFirst.lastManualMeditateAt);
  });

  it("冷却期满后可再次吐纳", () => {
    const s = freshState();
    s.lastManualMeditateAt = Date.now() - 11_000;
    const driver = makeDriver(s);
    assert.match(driver.run(), /引灵吐纳/);
  });

  it("挂机中拒绝手动吐纳（互斥不可绕过）", () => {
    const s = freshState();
    s.autoHunt = true;
    const before = s.cultivation;
    const msg = makeDriver(s).run();
    assert.match(msg, /挂机历练中无法手动吐纳/);
    assert.equal(s.cultivation, before);
  });

  it("寿元耗尽后拒绝手动吐纳", () => {
    const s = freshState();
    s.ageYears = s.maxLifespan;
    const msg = makeDriver(s).run();
    assert.match(msg, /寿元已尽/);
  });
});
