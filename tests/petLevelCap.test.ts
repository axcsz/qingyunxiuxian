// 灵宠等级上限（审计 6-高-2 / 3-L4，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/petLevelCap.test.ts）。
// 覆盖：MAX_PET_LEVEL 口径、喂养到顶（经验清零）、到顶后再喂不消耗灵材、
// 异常超量经验不越级、化形丹 8→9 与到顶拒绝不消耗。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ITEMS_CATALOG,
  SPIRIT_PETS_CATALOG,
  createInitialPlayerState,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import { MAX_PET_LEVEL } from "../src/types/game";
import { computeDerivedStats } from "../src/utils/gameCalculations";
import { handleFeedPet, handleSummonPet } from "../src/handlers/combat";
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

const PET_ID = "pet_ink_fox";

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

/** 把初始灵宠调整到指定阶/经验，并给行囊放指定数量灵材。 */
function withPet(level: number, exp: number, food?: "core_beast" | "core_thunder" | "herb_dewgrass", count = 1) {
  const s = freshState();
  s.pets = { [PET_ID]: { petId: PET_ID, level, exp, active: true } };
  if (food) s.inventory[food] = count;
  return s;
}

describe("灵宠等级上限（6-高-2 / 3-L4）", () => {
  it("上限为 9 阶（与灵宝 +9、灵草 1–9 级同口径）", () => {
    assert.equal(MAX_PET_LEVEL, 9);
    assert.ok(ITEMS_CATALOG.pill_transform_form.petLevelUp, "化形丹仍在目录内");
  });

  it("7 阶 690 经验喂雷蛟丹（+140）→ 8 阶 130 经验，消耗 1 枚", () => {
    const s = withPet(7, 690, "core_thunder", 1);
    const { ctx, get } = makeCtx(s);
    const msg = handleFeedPet(ctx, PET_ID, "core_thunder");
    const pet = get().pets[PET_ID];
    assert.equal(pet.level, 8);
    assert.equal(pet.exp, 130);
    assert.equal(get().inventory.core_thunder, 0);
    assert.match(msg, /晋入 8 阶/);
  });

  it("8 阶 780 经验喂雷蛟丹 → 9 阶、经验清零并提示极致", () => {
    const s = withPet(8, 780, "core_thunder", 1);
    const { ctx, get } = makeCtx(s);
    const msg = handleFeedPet(ctx, PET_ID, "core_thunder");
    const pet = get().pets[PET_ID];
    assert.equal(pet.level, MAX_PET_LEVEL);
    assert.equal(pet.exp, 0, "到顶后经验清零");
    assert.match(msg, /晋入 9 阶/);
    assert.match(msg, /已至极致/);
  });

  it("异常超量经验不越级：8 阶经验 9999 + 140 仍封顶 9 阶", () => {
    const s = withPet(8, 9999, "core_thunder", 1);
    const { ctx, get } = makeCtx(s);
    handleFeedPet(ctx, PET_ID, "core_thunder");
    const pet = get().pets[PET_ID];
    assert.equal(pet.level, MAX_PET_LEVEL);
    assert.equal(pet.exp, 0);
  });

  it("到顶后再喂：等级不变、灵材不消耗、文案提示极致", () => {
    const s = withPet(MAX_PET_LEVEL, 0, "core_beast", 5);
    const { ctx, get } = makeCtx(s);
    const msg = handleFeedPet(ctx, PET_ID, "core_beast");
    assert.equal(get().pets[PET_ID].level, MAX_PET_LEVEL);
    assert.equal(get().inventory.core_beast, 5, "到顶喂养不消耗灵材");
    assert.match(msg, /9 阶极致/);
  });

  it("化形丹：8 阶服下升 9 阶，消耗 1 颗", () => {
    const s = withPet(8, 0);
    s.inventory.pill_transform_form = 1;
    const { ctx, get } = makeCtx(s);
    const msg = handleUseItem(ctx, "pill_transform_form");
    assert.equal(get().pets[PET_ID].level, MAX_PET_LEVEL);
    assert.equal(get().inventory.pill_transform_form, 0);
    assert.match(msg, /升至 9 阶/);
  });

  it("化形丹：已至 9 阶时拒绝服用，丹药与服用计数均不变", () => {
    const s = withPet(MAX_PET_LEVEL, 0);
    s.inventory.pill_transform_form = 1;
    const { ctx, get } = makeCtx(s);
    const msg = handleUseItem(ctx, "pill_transform_form");
    assert.match(msg, /9 阶极致/);
    assert.equal(get().pets[PET_ID].level, MAX_PET_LEVEL);
    assert.equal(get().inventory.pill_transform_form, 1, "到顶不消耗化形丹");
    assert.equal((get().pillUseCounts ?? {}).pill_transform_form ?? 0, 0, "不记终身次数");
  });

  it("召唤同族到顶：等级不变、不消耗灵石与内丹", () => {
    const petId = SPIRIT_PETS_CATALOG[3].id;
    const s = freshState();
    s.spiritStones = 1000;
    s.inventory.core_beast = 5;
    s.pets = { [petId]: { petId, level: MAX_PET_LEVEL, exp: 0, active: true } };
    const { ctx, get } = makeCtx(s);
    const origRandom = Math.random;
    Math.random = () => 0.01; // 命中 8% 最高档，固定为 catalog[3]
    try {
      const msg = handleSummonPet(ctx);
      assert.match(msg, /9 阶极致/);
    } finally {
      Math.random = origRandom;
    }
    assert.equal(get().spiritStones, 1000, "到顶不耗灵石");
    assert.equal(get().inventory.core_beast, 5, "到顶不耗内丹");
    assert.equal(get().pets[petId].level, MAX_PET_LEVEL);
    assert.equal(get().pets[petId].exp, 0);
  });

  it("召唤同族 8 阶 780 经验 +80 → 9 阶经验清零，正常扣 120 灵石 / 2 内丹", () => {
    const petId = SPIRIT_PETS_CATALOG[3].id;
    const s = freshState();
    s.spiritStones = 1000;
    s.inventory.core_beast = 5;
    s.pets = { [petId]: { petId, level: 8, exp: 780, active: true } };
    const { ctx, get } = makeCtx(s);
    const origRandom = Math.random;
    Math.random = () => 0.01;
    try {
      handleSummonPet(ctx);
    } finally {
      Math.random = origRandom;
    }
    assert.equal(get().pets[petId].level, MAX_PET_LEVEL);
    assert.equal(get().pets[petId].exp, 0);
    assert.equal(get().spiritStones, 880);
    assert.equal(get().inventory.core_beast, 3);
  });
});
