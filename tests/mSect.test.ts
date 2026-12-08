// M-sect 批（审计 2-中-9 / 3-M1 冷却面，2026-12-08）回归测试。
// 覆盖：宗门庶务 60 秒冷却（入口拒绝 + 写时复核）、贡献-功法价格对齐、
// 宗门修炼加成收敛（幽冥 +30% → +18%，全宗区间收窄到 10 个百分点）。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  REALM_STAGES,
  SECT_CATALOG,
  createInitialPlayerState,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import { computeDerivedStats } from "../src/utils/gameCalculations";
import { SECT_TASK_COOLDOWN_MS, handleSectTask } from "../src/handlers/sect";
import {
  COMPANION_INTERACT_COOLDOWN_MS,
  handleCoCultivate,
  handleQuickDiscuss,
  handleSparCompanion,
} from "../src/handlers/companions";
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

function freshState(): PlayerState {
  return createInitialPlayerState("测试道友", BARE_ROOT, 0, "human", "sword");
}

/** 已拜入青云剑宗、化神期、宗门大比的弟子。 */
function sectState(): PlayerState {
  const s = freshState();
  const idx = REALM_STAGES.findIndex((r) => r.major === "化神期");
  s.realmIndex = idx >= 0 ? idx : 0;
  s.sectId = "qingyun";
  s.sectRankIndex = 4;
  return s;
}

function makeCtx(s: PlayerState) {
  let cur: PlayerState = s;
  const ctx = (): HandlerCtx => ({
    state: cur,
    derived: computeDerivedStats(cur),
    setGameState: (u) => {
      const next =
        typeof u === "function"
          ? (u as (p: PlayerState | null) => PlayerState | null)(cur)
          : u;
      cur = next as PlayerState;
    },
    setLastBattle: () => {},
  });
  return { ctx, get: () => cur };
}

describe("宗门庶务冷却（2-中-9 / 3-M1）", () => {
  it("首次庶务发放贡献并写入冷却时间戳", () => {
    const driver = makeCtx(sectState());
    const before = driver.get().sectContribution;
    const msg = handleSectTask(driver.ctx());
    assert.match(msg, /宗门贡献/);
    assert.ok(driver.get().sectContribution > before);
    assert.ok((driver.get().lastSectTaskAt ?? 0) > 0);
  });

  it("60 秒内再领被拒绝，贡献不变", () => {
    const driver = makeCtx(sectState());
    handleSectTask(driver.ctx());
    const afterFirst = driver.get();
    const msg = handleSectTask(driver.ctx());
    assert.match(msg, /须调息/);
    assert.equal(driver.get().sectContribution, afterFirst.sectContribution);
    assert.equal(driver.get().lastSectTaskAt, afterFirst.lastSectTaskAt);
  });

  it("冷却期满后可再领", () => {
    const s = sectState();
    s.lastSectTaskAt = Date.now() - (SECT_TASK_COOLDOWN_MS + 1_000);
    const driver = makeCtx(s);
    assert.match(handleSectTask(driver.ctx()), /宗门贡献/);
  });

  it("同一快照双调：写时复核不重复发奖", () => {
    const snapshot = sectState();
    let latest: PlayerState = snapshot;
    const ctx = (): HandlerCtx => ({
      state: snapshot,
      derived: computeDerivedStats(snapshot),
      setGameState: (u) => {
        const next =
          typeof u === "function"
            ? (u as (p: PlayerState | null) => PlayerState | null)(latest)
            : u;
        latest = next as PlayerState;
      },
      setLastBattle: () => {},
    });
    handleSectTask(ctx());
    const once = latest;
    handleSectTask(ctx());
    assert.deepEqual(latest, once);
    assert.equal(latest.sectContribution, once.sectContribution);
  });

  it("初始态与新存档字段默认 0", () => {
    assert.equal(freshState().lastSectTaskAt, 0);
  });
});

describe("道友互动冷却（3-M2）", () => {
  it("切磋、双修、论道共享 30 秒冷却", () => {
    const s = sectState();
    s.companions.su_qinxin.affinity = 90;
    const driver = makeCtx(s);
    assert.match(handleSparCompanion(driver.ctx(), "su_qinxin"), /切磋十余合/);
    assert.match(handleCoCultivate(driver.ctx(), "su_qinxin"), /须调息/);
    assert.match(handleQuickDiscuss(driver.ctx(), "su_qinxin", "dao"), /须调息/);
  });

  it("冷却期满后可再互动", () => {
    const s = sectState();
    s.companions.su_qinxin.affinity = 90;
    s.lastCompanionInteractAt = Date.now() - (COMPANION_INTERACT_COOLDOWN_MS + 1_000);
    const driver = makeCtx(s);
    assert.match(handleSparCompanion(driver.ctx(), "su_qinxin"), /切磋十余合/);
  });

  it("同一快照双调：写时复核不重复发奖", () => {
    const snapshot = sectState();
    snapshot.companions.su_qinxin.affinity = 90;
    let latest: PlayerState = snapshot;
    const ctx = (): HandlerCtx => ({
      state: snapshot,
      derived: computeDerivedStats(snapshot),
      setGameState: (u) => {
        const next =
          typeof u === "function"
            ? (u as (p: PlayerState | null) => PlayerState | null)(latest)
            : u;
        latest = next as PlayerState;
      },
      setLastBattle: () => {},
    });
    handleSparCompanion(ctx(), "su_qinxin");
    const once = latest;
    handleSparCompanion(ctx(), "su_qinxin");
    assert.deepEqual(latest, once);
  });

  it("双修回血按五成封顶，不再免费回满", () => {
    const s = sectState();
    s.companions.su_qinxin.affinity = 90;
    s.hp = 10;
    const maxHp = computeDerivedStats(s).effectiveMaxHp;
    const driver = makeCtx(s);
    assert.match(handleCoCultivate(driver.ctx(), "su_qinxin"), /并肩调息/);
    assert.equal(driver.get().hp, Math.min(maxHp, 10 + Math.round(maxHp * 0.5)));
  });
});

describe("宗门修炼加成收敛（2-中-9）", () => {
  it("幽冥修炼加成 +18%（原 +30%），仍为全宗最高", () => {
    const youming = SECT_CATALOG.find((s) => s.id === "youming");
    assert.ok(youming);
    assert.equal(youming.qiBonus, 0.18);
    const max = Math.max(...SECT_CATALOG.map((s) => s.qiBonus ?? 0));
    assert.equal(max, youming.qiBonus);
  });

  it("全宗 qiBonus 区间收窄到 10 个百分点以内", () => {
    const values = SECT_CATALOG.map((s) => (s.qiBonus ?? 0) * 100);
    const spread = Math.max(...values) - Math.min(...values);
    assert.ok(spread <= 10, `qiBonus 区间 ${spread} 个百分点，应 ≤10`);
  });
});

describe("贡献-功法价格对齐（3-M1）", () => {
  it("化神 rank4 时，500,000 贡献的诛仙剑诀 ≤300 次庶务（60 秒/次 ≈ 5 小时内）", () => {
    const idx = REALM_STAGES.findIndex((r) => r.major === "化神期");
    assert.ok(idx >= 0);
    const tier = REALM_STAGES[idx].tier;
    const contribGain = (35 + 4 * 15) * tier * tier;
    const zhuXianCost = 500_000;
    const tasks = Math.ceil(zhuXianCost / contribGain);
    assert.ok(tasks <= 300, `需 ${tasks} 次庶务，应 ≤300`);
  });
});
