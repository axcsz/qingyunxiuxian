// 修为入账 1.25× 境界上限统一（审计 1-M1、2-中-4、3-M2、6-低-17，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/realmCultivationCap.test.ts）。
// 覆盖：服丹 / 奇遇 / 主线 / 道侣切磋 / 道侣双修五处入账点，修为接近上限时发放被钳制在
// 本阶 required × 1.25（炼气一层：5580 × 1.25 = 6975），不再超限囤积。
// 秘境 / 遗址 / 试炼首通走同一 capCultivationToRealm 调用，入账口径与此相同。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  REALM_STAGES,
  createInitialPlayerState,
  generateDynamicCompanion,
} from "../src/data/cultivationData";
import type {
  ActiveEncounter,
  EncounterChoice,
  PlayerState,
  SpiritRoot,
} from "../src/types/game";
import {
  computeDerivedStats,
  meditationSecondsCultivation,
} from "../src/utils/gameCalculations";
import {
  handleClaimMainStory,
  handleResolveEncounter,
  handleUseItem,
} from "../src/handlers/cultivation";
import {
  handleCoCultivate,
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

/** 炼气一层本阶 required 与 1.25× 上限。 */
const REQUIRED = REALM_STAGES[0].requiredCultivation;
const CAP = REQUIRED * 1.25;

describe("修为入账 1.25× 境界上限", () => {
  it("服丹：聚气丹（+5% 本阶）接近上限时被钳制在 1.25× required", () => {
    assert.equal(REQUIRED, 5580);
    const s = freshState();
    s.cultivation = 6800;
    s.inventory = { pill_gather_qi: 1 };
    const { ctx, get } = makeCtx(s);
    // 旧行为：6800 + 279 = 7079（超限囤积）；现行为：钳制在 6975。
    handleUseItem(ctx, "pill_gather_qi", "中品");
    assert.equal(get().cultivation, CAP);
  });

  it("奇遇：大额修为分支接近上限时被钳制在 1.25× required", () => {
    const s = freshState();
    s.cultivation = 6950;
    const { ctx, get } = makeCtx(s);
    const choice: EncounterChoice = {
      label: "天命",
      riskHint: "",
      outcomeText: "天命所归",
      cultivationDelta: 3200,
      spiritStonesDelta: 0,
      hpDelta: 0,
      insightDelta: 0,
      karmaDelta: 0,
      rewardType: "none",
    };
    const encounter: ActiveEncounter = {
      id: "test_encounter",
      title: "测试奇遇",
      region: "青岚山脉",
      narrative: "测试",
      choices: [choice],
    };
    // 先确认此分支的等值修为确实会把修为推过上限（否则断言是空心的）。
    const expectedGain = meditationSecondsCultivation(
      computeDerivedStats(s).qiPerSecond,
      45
    );
    assert.ok(expectedGain > 0, "奇遇等值修为应大于 0");
    assert.ok(6950 + expectedGain > CAP, `奇遇应超限：6950 + ${expectedGain} <= ${CAP}`);
    handleResolveEncounter(ctx, encounter, choice);
    assert.equal(get().cultivation, CAP);
  });

  it("主线：首节点奖励（+5% 本阶）接近上限时被钳制在 1.25× required", () => {
    const s = freshState();
    s.cultivation = 6800;
    const { ctx, get } = makeCtx(s);
    // 旧行为：6800 + 279 = 7079（超限囤积）；现行为：钳制在 6975。
    handleClaimMainStory(ctx, "main_001");
    assert.equal(get().cultivation, CAP);
    assert.ok(get().mainStoryClaimed?.includes("main_001"));
  });

  it("道侣切磋：修为奖励接近上限时被钳制在 1.25× required", () => {
    const s = freshState();
    s.cultivation = 6900;
    const { profile } = generateDynamicCompanion(0, "青岚山脉", new Set());
    s.companionProfiles = { [profile.id]: profile };
    s.companions = {
      [profile.id]: {
        companionId: profile.id,
        affinity: 0,
        realmIndex: 0,
        isDaoPartner: false,
        lastMood: "初识",
        history: [],
      },
    };
    const { ctx, get } = makeCtx(s);
    // 切磋固定 +100（65 + tier1 × 35）；旧行为：6900 + 100 = 7000（超限）。
    handleSparCompanion(ctx, profile.id);
    assert.equal(get().cultivation, CAP);
  });

  it("道侣双修：修为奖励接近上限时被钳制在 1.25× required", () => {
    const s = freshState();
    s.cultivation = 6900;
    const { profile } = generateDynamicCompanion(0, "青岚山脉", new Set());
    s.companionProfiles = { [profile.id]: profile };
    s.companions = {
      [profile.id]: {
        companionId: profile.id,
        affinity: 80,
        realmIndex: 0,
        isDaoPartner: false,
        lastMood: "温存",
        history: [],
      },
    };
    const { ctx, get } = makeCtx(s);
    // 双修固定 +215（140 + tier1 × 75）；旧行为：6900 + 215 = 7115（超限）。
    handleCoCultivate(ctx, profile.id);
    assert.equal(get().cultivation, CAP);
  });
});
