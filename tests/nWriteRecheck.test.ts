// N 批 1-M5（2026-12-08）：防重领/冷却检查的写时复核回归测试。
// 场景：handler 读到的是渲染快照（同一次点击的旧 state），两次调用共享同一快照；
// 若只在入口检查快照，第二次会再发一次奖。修复后第二次在 setGameState 内被最新 state 拒绝。
// 断言口径：同一快照连续调用两次，最终 state 必须与只调用一次完全相同；返回文案允许仍显示成功
// （handler 返回字符串先于写入完成，文案属既有实现限制，不重复发奖才是修复目标）。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ANCIENT_RUINS_CATALOG,
  ITEMS_CATALOG,
  SECRET_REALMS_CATALOG,
  TRIAL_GROUNDS_CATALOG,
  createInitialPlayerState,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import { computeDerivedStats } from "../src/utils/gameCalculations";
import {
  handleExploreAncientRuin,
  handleExploreSecretRealm,
  handleSweepTrial,
} from "../src/handlers/combat";
import { handleClaimMainStory, handleUseItem } from "../src/handlers/cultivation";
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

/**
 * 模拟“同一次点击的旧快照”：ctx.state 永远是同一个渲染快照，
 * 而 setGameState 的 updater 收到的是最新 state（与 React 的行为一致）。
 */
function staleDriver(s: PlayerState) {
  const snapshot = s;
  let latest: PlayerState = s;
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
  return { ctx, get: () => latest };
}

describe("1-M5 写时复核：同一快照双调不重复发奖", () => {
  it("主线领奖 main_001：只入账一次", () => {
    const driver = staleDriver(freshState());
    handleClaimMainStory(driver.ctx(), "main_001");
    const once = driver.get();
    assert.deepEqual((once.mainStoryClaimed ?? []).filter((id) => id === "main_001"), ["main_001"]);

    handleClaimMainStory(driver.ctx(), "main_001");
    const twice = driver.get();
    assert.deepEqual(twice, once);
    assert.equal((twice.mainStoryClaimed ?? []).length, 1);
  });

  it("秘境探索：同一快照二次调用不再扣费/发奖", () => {
    const realm = [...SECRET_REALMS_CATALOG].sort((a, b) => a.minRealmIndex - b.minRealmIndex)[0];
    const s = freshState();
    s.realmIndex = Math.max(realm.minRealmIndex, 0);
    s.spiritStones = 10_000_000;
    s.hp = 1_000_000;
    const driver = staleDriver(s);
    handleExploreSecretRealm(driver.ctx(), realm.id);
    const once = driver.get();
    assert.equal(once.lastSecretRealmAt !== undefined, true);

    handleExploreSecretRealm(driver.ctx(), realm.id);
    assert.deepEqual(driver.get(), once);
  });

  it("古遗址勘探：同一快照二次调用不再扣费/发奖", () => {
    const ruin = [...ANCIENT_RUINS_CATALOG].sort((a, b) => a.minRealmIndex - b.minRealmIndex)[0];
    const s = freshState();
    s.realmIndex = Math.max(ruin.minRealmIndex, 0);
    s.spiritStones = 10_000_000;
    s.hp = 1_000_000;
    const driver = staleDriver(s);
    handleExploreAncientRuin(driver.ctx(), ruin.id, "survey");
    const once = driver.get();
    assert.equal(once.lastRuinAt !== undefined, true);

    handleExploreAncientRuin(driver.ctx(), ruin.id, "survey");
    assert.deepEqual(driver.get(), once);
  });

  it("扫荡试炼：同一快照二次调用不重复入账", () => {
    const ground = TRIAL_GROUNDS_CATALOG.find((g) => g.id === "demon_tower");
    assert.ok(ground, "需要镇魔古塔定义");
    const s = freshState();
    s.realmIndex = Math.max(ground.minRealmIndex, 0);
    s.towerFloor = 3;
    s.trialFloors = { ...(s.trialFloors ?? {}), demon_tower: 3 };
    const driver = staleDriver(s);
    handleSweepTrial(driver.ctx(), "demon_tower");
    const once = driver.get();
    assert.equal(once.lastTrialSweepAt?.demon_tower !== undefined, true);

    handleSweepTrial(driver.ctx(), "demon_tower");
    assert.deepEqual(driver.get(), once);
  });

  it("修为丹：同一快照二次调用不重复服丹", () => {
    const pill = Object.values(ITEMS_CATALOG).find(
      (i) => i.category === "pill" && (i.cultivationPct ?? 0) > 0
    );
    assert.ok(pill, "需要一个修为丹测试样本");
    const s = freshState();
    s.inventory[pill.id] = 2;
    const driver = staleDriver(s);
    handleUseItem(driver.ctx(), pill.id);
    const once = driver.get();
    assert.equal(once.lastCultivationPillAt !== undefined, true);
    assert.equal(once.inventory[pill.id], 1);

    handleUseItem(driver.ctx(), pill.id);
    const twice = driver.get();
    assert.deepEqual(twice, once);
    assert.equal(twice.inventory[pill.id], 1);
  });
});
