// Handler 前置校验（审计根因 B：1-H1、1-H2、1-H3、3-M1、3-M2、3-L14、6-中-7、6-R2，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/handlerPreconditions.test.ts）。
// 覆盖：突破修为门槛边界、炼丹三项前置、精炼矿石/灵石、宗门庶务与宗门操作前置、
// 道侣双修羁绊 80 与赠礼余量、奇遇 90 秒 handler 冷却、还魂丹寿尽校验、讨伐未知怪物。
import { describe, it} from "node:test";
import assert from "node:assert/strict";
import {
LOCAL_ENCOUNTERS,
SECT_CATALOG,
createInitialPlayerState,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot} from "../src/types/game";
import { computeDerivedStats} from "../src/utils/gameCalculations";
import { handleAttemptBreakthrough} from "../src/handlers/breakthrough";
import { handleBrewPill, handleRefineArtifact} from "../src/handlers/alchemy";
import {
handleJoinSect,
handleLearnTechnique,
handleLeaveSect,
handlePromoteSectRank,
handleSectTask,
} from "../src/handlers/sect";
import {
handleCoCultivate,
handleGiftCompanion,
handleSparCompanion,
} from "../src/handlers/companions";
import {
ENCOUNTER_COOLDOWN_MS,
handleResolveEncounter,
handleUseRevivePill,
} from "../src/handlers/cultivation";
import { handleFightMonster} from "../src/handlers/combat";
import type { HandlerCtx} from "../src/handlers/types";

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
cur = typeof u === "function"? (u as (p: PlayerState | null) => PlayerState | null)(cur): u;
},
setLastBattle: () => {},
};
return { ctx, get: () => cur as PlayerState};
}

/** 审计探针复现（修为 0 破境 200 次成功 189 次）现应被拒：修为 0 时一次也不许成功。 */
describe("突破修为门槛（1-H1）", () => {
it("修为 0 被拒，境界与修为均不动", () => {
const s = freshState();
s.cultivation = 0;
const h = makeCtx(s);
const res = handleAttemptBreakthrough(h.ctx);
assert.equal(res.success, false);
assert.match(res.message, /修为未满/);
assert.equal(h.get().realmIndex, 0);
assert.equal(h.get().cultivation, 0);
});

it("差 1 点被拒，修为不动", () => {
const s = freshState();
const required = computeDerivedStats(s).currentRealm.requiredCultivation;
s.cultivation = required - 1;
const h = makeCtx(s);
const res = handleAttemptBreakthrough(h.ctx);
assert.equal(res.success, false);
assert.match(res.message, /尚缺 1/);
assert.equal(h.get().realmIndex, 0);
assert.equal(h.get().cultivation, required - 1);
});

it("刚好达标放行（掷骰置 0 必成）：破境成功并扣足本阶需求", () => {
const s = freshState();
const required = computeDerivedStats(s).currentRealm.requiredCultivation;
s.cultivation = required;
const h = makeCtx(s);
const origRandom = Math.random;
Math.random = () => 0;
try {
const res = handleAttemptBreakthrough(h.ctx);
assert.equal(res.success, true);
assert.equal(h.get().realmIndex, 1);
assert.equal(h.get().cultivation, 0);
} finally {
Math.random = origRandom;
}
});
});

describe("炼丹前置校验（1-H2）", () => {
it("零材料被拒且不扣灵石（审计探针：零材料零灵石第 1 次即成丹）", () => {
const s = freshState();
s.alchemyLevel = 1;
s.spiritStones = 1000;
s.inventory = {};
const h = makeCtx(s);
const res = handleBrewPill(h.ctx, "recipe_pill_gather_qi");
assert.equal(res.success, false);
assert.match(res.message, /缺【/);
assert.equal(h.get().spiritStones, 1000);
assert.deepEqual(h.get().inventory, {});
});

it("材料只差 1 株也被拒", () => {
const s = freshState();
s.alchemyLevel = 1;
s.spiritStones = 1000;
s.inventory = { herb_julingcao: 1, herb_ganlu: 1}; // 聚气丹需聚灵草×2
const h = makeCtx(s);
const res = handleBrewPill(h.ctx, "recipe_pill_gather_qi");
assert.equal(res.success, false);
assert.match(res.message, /需 2，现有 1/);
assert.equal(h.get().inventory.herb_julingcao, 1);
});

it("零灵石被拒且不扣材料", () => {
const s = freshState();
s.alchemyLevel = 1;
s.spiritStones = 0;
s.inventory = { herb_julingcao: 2, herb_ganlu: 1};
const h = makeCtx(s);
const res = handleBrewPill(h.ctx, "recipe_pill_gather_qi");
assert.equal(res.success, false);
assert.match(res.message, /灵石不足/);
assert.equal(h.get().inventory.herb_julingcao, 2);
assert.equal(h.get().inventory.herb_ganlu, 1);
});

it("低丹道阶被拒：真元丹需丹道 2 阶，1 阶炼不得", () => {
const s = freshState();
s.realmIndex = 10; // 筑基一层，境界档 2，品阶门槛已过
s.alchemyLevel = 1;
s.spiritStones = 1000;
s.inventory = { herb_zhenyuancao: 2, herb_lingzhi: 1};
const h = makeCtx(s);
const res = handleBrewPill(h.ctx, "recipe_pill_true_essence");
assert.equal(res.success, false);
assert.match(res.message, /需丹道 2 阶/);
assert.equal(h.get().inventory.herb_zhenyuancao, 2);
});

it("三项齐备时放行：成败皆按规则扣材料与灵石", () => {
const s = freshState();
s.alchemyLevel = 1;
s.spiritStones = 1000;
s.inventory = { herb_julingcao: 2, herb_ganlu: 1};
const h = makeCtx(s);
const res = handleBrewPill(h.ctx, "recipe_pill_gather_qi");
assert.doesNotMatch(res.message, /缺【|灵石不足|需丹道/);
assert.equal(h.get().inventory.herb_julingcao, 0);
assert.equal(h.get().inventory.herb_ganlu, 0);
assert.equal(h.get().spiritStones, 992);
});
});

describe("精炼前置校验（1-H3）", () => {
it("零矿石被拒，本命法宝攻击不动（审计探针：零矿石零灵石攻击 8→73）", () => {
const s = freshState();
s.spiritStones = 1000;
s.inventory = {};
const before = s.artifact.attackBonus;
const h = makeCtx(s);
const res = handleRefineArtifact(h.ctx, "ore_black_iron");
assert.equal(res.success, false);
assert.match(res.message, /暂无/);
assert.equal(h.get().artifact.attackBonus, before);
assert.equal(h.get().spiritStones, 1000);
});

it("零灵石被拒，矿石不扣", () => {
const s = freshState();
s.spiritStones = 0;
s.inventory = { ore_black_iron: 1};
const h = makeCtx(s);
const res = handleRefineArtifact(h.ctx, "ore_black_iron");
assert.equal(res.success, false);
assert.match(res.message, /灵石不足/);
assert.equal(h.get().inventory.ore_black_iron, 1);
});

it("矿石与灵石齐备时放行：扣 1 矿石 30 灵石，攻击 +12", () => {
const s = freshState();
s.spiritStones = 1000;
s.inventory = { ore_black_iron: 2};
const before = s.artifact.attackBonus;
const h = makeCtx(s);
const res = handleRefineArtifact(h.ctx, "ore_black_iron");
assert.equal(res.success, true);
assert.equal(h.get().inventory.ore_black_iron, 1);
assert.equal(h.get().spiritStones, 970);
assert.equal(h.get().artifact.attackBonus, before + 12);
});
});

describe("宗门庶务与宗门操作前置（3-M1、3-L14）", () => {
it("未拜入宗门时庶务被拒，贡献不动", () => {
const s = freshState();
assert.equal(s.sectId, null);
const h = makeCtx(s);
assert.match(handleSectTask(h.ctx), /尚未拜入宗门/);
assert.equal(h.get().sectContribution, 0);
});

it("已拜入宗门时庶务放行，贡献与灵石入账", () => {
const s = freshState();
s.sectId = "qingyun";
s.sectContribution = 0;
s.spiritStones = 100;
const h = makeCtx(s);
const msg = handleSectTask(h.ctx);
assert.match(msg, /宗门贡献 \+/);
assert.ok(h.get().sectContribution > 0);
assert.ok(h.get().spiritStones > 100);
});

it("重复拜入本门不再发放入门贡献", () => {
const s = freshState();
s.sectId = "qingyun";
s.sectContribution = 100;
const h = makeCtx(s);
handleJoinSect(h.ctx, "qingyun");
assert.equal(h.get().sectContribution, 100);
assert.equal(h.get().sectRankIndex, 0);
});

it("未拜入宗门时辞别、晋升均无动作", () => {
const s = freshState();
s.sectContribution = 500;
const h = makeCtx(s);
handleLeaveSect(h.ctx);
assert.equal(h.get().sectId, null);
assert.equal(h.get().sectContribution, 500);
assert.match(handlePromoteSectRank(h.ctx), /尚未拜入宗门/);
assert.equal(h.get().sectContribution, 500);
});

it("已参悟的功法不可重复兑换扣贡献", () => {
const s = freshState();
s.sectId = "qingyun";
s.sectContribution = 3000;
s.learnedTechniques = ["tech_gf002"]; // 青元剑诀，3000 贡献
assert.ok(SECT_CATALOG.find((x) => x.id === "qingyun"));
const h = makeCtx(s);
assert.match(handleLearnTechnique(h.ctx, "tech_gf002"), /已参悟圆满/);
assert.equal(h.get().sectContribution, 3000);
});

it("未参悟且贡献足够时兑换放行，扣贡献并入账", () => {
const s = freshState();
s.sectId = "qingyun";
s.sectContribution = 3000;
s.learnedTechniques = [];
const h = makeCtx(s);
assert.match(handleLearnTechnique(h.ctx, "tech_gf002"), /参悟/);
assert.equal(h.get().sectContribution, 0);
assert.ok(h.get().learnedTechniques.includes("tech_gf002"));
});
});

describe("道侣互动前置（3-M2、3-L14）", () => {
it("双修羁绊未满 80 被拒，修为不动（UI 按钮在羁绊 < 80 时禁用）", () => {
const s = freshState();
assert.equal(s.companions.su_qinxin.affinity, 25);
const before = s.cultivation;
const h = makeCtx(s);
assert.match(handleCoCultivate(h.ctx, "su_qinxin"), /羁绊未满 80/);
assert.equal(h.get().cultivation, before);
});

it("双修羁绊 80 放行：修为与羁绊入账", () => {
const s = freshState();
s.companions.su_qinxin.affinity = 80;
const before = s.cultivation;
const h = makeCtx(s);
assert.match(handleCoCultivate(h.ctx, "su_qinxin"), /并肩调息/);
assert.ok(h.get().cultivation > before);
assert.equal(h.get().companions.su_qinxin.affinity, 95);
});

it("切磋/论道遇未知道友给明确反馈，不再返回空串", () => {
const s = freshState();
const h = makeCtx(s);
assert.equal(handleSparCompanion(h.ctx, "no_such_companion"), "未寻得该道友。");
assert.equal(
handleCoCultivate(makeCtx(freshState()).ctx, "no_such_companion"),
"未寻得该道友。"
);
});

it("赠礼须行囊确有此物：零余量被拒", () => {
const s = freshState();
s.inventory.gift_tea = 0;
const h = makeCtx(s);
    assert.match(handleGiftCompanion(h.ctx, "su_qinxin", "gift_tea"), /已无.*可赠/);
assert.equal(h.get().companions.su_qinxin.affinity, 25);
});

it("赠礼余量足够时放行：扣 1 件，羁绊入账", () => {
const s = freshState();
s.inventory.gift_tea = 1;
const h = makeCtx(s);
assert.match(handleGiftCompanion(h.ctx, "su_qinxin", "gift_tea"), /羁绊 \+/);
assert.equal(h.get().inventory.gift_tea, 0);
assert.ok(h.get().companions.su_qinxin.affinity > 25);
});
});

describe("奇遇 handler 冷却（6-中-7）", () => {
it("冷却常量为 90 秒，与 UI 按钮同一口径", () => {
assert.equal(ENCOUNTER_COOLDOWN_MS, 90_000);
});

it("冷却期内重复调用被拒，修为不动；冷却过后放行", () => {
const base = LOCAL_ENCOUNTERS[0];
const encounter = {...base, id: "local-test-1"};
const choice = base.choices[0];

const s = freshState();
const h1 = makeCtx(s);
const first = handleResolveEncounter(h1.ctx, encounter, choice);
assert.equal(first, choice.outcomeText);
assert.ok((h1.get().lastEncounterAt?? 0) > 0, "首次结算应起冷却戳");
const cultAfterFirst = h1.get().cultivation;

// 冷却期内立即再调：被拒。
const h2 = makeCtx(h1.get());
assert.match(handleResolveEncounter(h2.ctx, encounter, choice), /余韵未散/);
assert.match(handleResolveEncounter(h2.ctx, encounter, choice), /秒后/);
assert.equal(h2.get().cultivation, cultAfterFirst);
assert.equal(h2.get().lastEncounterAt, h1.get().lastEncounterAt);

// 91 秒后放行。
const s3 = h1.get();
s3.lastEncounterAt = Date.now() - 91_000;
const h3 = makeCtx(s3);
assert.equal(handleResolveEncounter(h3.ctx, encounter, choice), choice.outcomeText);
});
});

describe("还魂丹寿尽校验（6-R2）", () => {
it("未寿尽时拒绝使用，丹药不消耗（风险已验证：原 handler 无此校验）", () => {
const s = freshState();
assert.ok(s.ageYears < s.maxLifespan, "初始状态应未寿尽");
s.inventory = { pill_nine_turn_revival: 1};
const h = makeCtx(s);
assert.match(handleUseRevivePill(h.ctx), /寿元未尽/);
assert.equal(h.get().inventory.pill_nine_turn_revival, 1);
assert.equal(h.get().maxLifespan, s.maxLifespan);
});

it("确实寿尽时放行：寿元 +50 年、气血回半、丹药消耗 1 颗", () => {
const s = freshState();
s.ageYears = s.maxLifespan;
s.inventory = { pill_nine_turn_revival: 1};
const lifespanBefore = s.maxLifespan;
const h = makeCtx(s);
assert.match(handleUseRevivePill(h.ctx), /九转还魂/);
assert.equal(h.get().inventory.pill_nine_turn_revival, 0);
assert.equal(h.get().maxLifespan, lifespanBefore + 50);
assert.equal((h.get().pillUseCounts?? {}).pill_nine_turn_revival, 1);
});
});

describe("讨伐未知怪物（3-L14）", () => {
it("未知怪物 id 不再回退到首只怪：无状态变化", () => {
const s = freshState();
const before = { cult: s.cultivation, hp: s.hp, stones: s.spiritStones};
const h = makeCtx(s);
handleFightMonster(h.ctx, "no_such_monster");
assert.equal(h.get().cultivation, before.cult);
assert.equal(h.get().hp, before.hp);
assert.equal(h.get().spiritStones, before.stones);
});
});
