// 审计 3-M3：入门贡献每宗仅首次；辞别清零贡献、保留已修功法（不再循环拜入白嫖）。
import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import { createInitialPlayerState } from "../src/data/cultivationData";
import { computeDerivedStats } from "../src/utils/gameCalculations";
import { handleJoinSect, handleLeaveSect } from "../src/handlers/sect";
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

const driver = (): { ctx: () => HandlerCtx; get: () => PlayerState } => {
  let latest = createInitialPlayerState("测试道友", BARE_ROOT, 0, "human", "sword");
  const ctx = (): HandlerCtx => ({
    state: latest,
    derived: computeDerivedStats(latest),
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
};

test("首次拜入发放 40 贡献并记录宗门", () => {
  const d = driver();
  const res = handleJoinSect(d.ctx(), "qingyun");
  assert.equal(res.success, true);
  assert.match(res.message, /40 点初阶贡献/);
  assert.equal(d.get().sectContribution, 40);
  assert.deepEqual(d.get().sectJoinRewarded, ["qingyun"]);
});

test("辞别后贡献清零，再次拜入不再发放入门贡献（不可循环白嫖）", () => {
  const d = driver();
  handleJoinSect(d.ctx(), "qingyun");
  handleLeaveSect(d.ctx());
  assert.equal(d.get().sectId, null);
  assert.equal(d.get().sectContribution, 0);
  assert.match(handleJoinSect(d.ctx(), "qingyun").message, /仅首赐，此次无新增/);
  assert.equal(d.get().sectContribution, 0);
  assert.deepEqual(d.get().sectJoinRewarded, ["qingyun"]);
});

test("换宗拜入仍可领该宗首赐", () => {
  const d = driver();
  handleJoinSect(d.ctx(), "qingyun");
  handleLeaveSect(d.ctx());
  handleJoinSect(d.ctx(), "danding");
  assert.equal(d.get().sectContribution, 40);
  assert.deepEqual([...(d.get().sectJoinRewarded ?? [])].sort(), ["danding", "qingyun"]);
});

test("迁移默认字段为空数组", async () => {
  const { migrateState } = await import("../src/utils/migrateState");
  const state = migrateState({} as never);
  assert.deepEqual(state.sectJoinRewarded, []);
});
