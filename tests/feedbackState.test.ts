// 反馈文案 state 化（审计根因 F：3-H2、3-M4、5-低-10、4-中-12，2026-12-08）回归测试。
// 跑法：npm test（即 npx tsx --test tests/feedbackState.test.ts）。
// 关键：本文件的 ctx 用“延迟执行 updater”模拟 React 19——setGameState 只把
// updater 排队，handler 同步返回时 updater 尚未执行（flush() 后才应用）。
// 旧实现在 updater 内给闭包变量赋值再同步返回，延迟 ctx 下返回的文案恒为
// 空串/0，本测试在 flush() 之前断言文案非空且内容完整，专防该根因回归。
// 覆盖：突破成功/失败正文、典当到账、奇遇奖励备注、试炼首通明细、
// 购买成功/失败、拜入/辞别宗门。
import { describe, it} from "node:test";
import assert from "node:assert/strict";
import {
ITEMS_CATALOG,
LOCAL_ENCOUNTERS,
createInitialPlayerState,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot} from "../src/types/game";
import { computeDerivedStats} from "../src/utils/gameCalculations";
import { qualityPriceMultiplier} from "../src/utils/pillQuality";
import { handleAttemptBreakthrough} from "../src/handlers/breakthrough";
import { handleBuyItem, handleSellItem} from "../src/handlers/alchemy";
import { handleJoinSect, handleLeaveSect} from "../src/handlers/sect";
import { handleResolveEncounter} from "../src/handlers/cultivation";
import { handleChallengeTrialFloor} from "../src/handlers/combat";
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

/**
* 模拟 React 19 的 setGameState：updater 不会同步执行，只排队；
* 调用 flush() 后才按序应用（相当于渲染提交后）。ctx.state 始终是
* handler 调用时的渲染快照，flush 后不自动更新（与 React 一致，
* 新快照须由调用方重建）。
*/
function makeDeferredCtx(s: PlayerState) {
let cur: PlayerState | null = s;
const pending: Array<(p: PlayerState | null) => PlayerState | null> = [];
const ctx: HandlerCtx = {
state: cur,
derived: computeDerivedStats(cur),
setGameState: (u) => {
if (typeof u === "function") {
pending.push(u as (p: PlayerState | null) => PlayerState | null);
} else {
cur = u;
}
},
setLastBattle: () => {},
};
return {
ctx,
get: () => cur as PlayerState,
flush: () => {
while (pending.length > 0) {
const u = pending.shift()!;
cur = u(cur);
}
},
};
}

describe("突破/渡劫结果正文（3-H2）", () => {
it("突破成功：updater 未执行时正文已非空且含新境界；flush 后境界推进", () => {
const s = freshState();
const required = computeDerivedStats(s).currentRealm.requiredCultivation;
s.cultivation = required;
const h = makeDeferredCtx(s);
const origRandom = Math.random;
Math.random = () => 0;
try {
const res = handleAttemptBreakthrough(h.ctx);
assert.equal(res.success, true);
assert.ok(res.message.length > 0, "成功正文在 updater 执行前就必须非空");
assert.match(res.message, /突破至/);
assert.equal(h.get().realmIndex, 0, "flush 前 state 不应已推进");
h.flush();
assert.equal(h.get().realmIndex, 1);
assert.equal(h.get().cultivation, 0);
} finally {
Math.random = origRandom;
}
});

it("突破失败：updater 未执行时正文已非空且含失败原因；flush 后修为扣三成", () => {
const s = freshState();
const required = computeDerivedStats(s).currentRealm.requiredCultivation;
s.cultivation = required;
const h = makeDeferredCtx(s);
const origRandom = Math.random;
Math.random = () => 0.999;
try {
const res = handleAttemptBreakthrough(h.ctx);
assert.equal(res.success, false);
assert.ok(res.message.length > 0, "失败正文在 updater 执行前就必须非空");
assert.match(res.message, /功亏一篑/);
h.flush();
assert.equal(h.get().realmIndex, 0);
assert.equal(h.get().cultivation, Math.floor(required * 0.7));
} finally {
Math.random = origRandom;
}
});
});

describe("典当反馈（3-M4）", () => {
it("典当丹药：updater 未执行时到账灵石已按品质算出，不为 0；flush 后灵石入账", () => {
const s = freshState();
s.inventory = { pill_gather_qi: 2};
s.pillQualityCounts = { pill_gather_qi: { "中品": 2}};
s.spiritStones = 100;
const h = makeDeferredCtx(s);
const price = ITEMS_CATALOG.pill_gather_qi.price;
const expectedGain = Math.max(5, Math.floor(price * qualityPriceMultiplier("中品") * 0.6));
const msg = handleSellItem(h.ctx, "pill_gather_qi", 1);
assert.ok(msg.includes("典当") && msg.includes("中品×1") && msg.includes("获灵石"));
assert.ok(msg.includes(`获灵石 +${expectedGain} 枚`), `到账应为 +${expectedGain} 枚，实为：${msg}`);
assert.ok(!msg.includes("获灵石 +0 枚"), "到账恒为 0 是 3-H2 同根 bug 的表现");
h.flush();
assert.equal(h.get().spiritStones, 100 + expectedGain);
assert.equal(h.get().inventory.pill_gather_qi, 1);
});

it("典当非丹药：updater 未执行时到账已算出；flush 后灵石与数量一致", () => {
const s = freshState();
s.inventory = { herb_dewgrass: 3};
s.spiritStones = 50;
const h = makeDeferredCtx(s);
const price = ITEMS_CATALOG.herb_dewgrass.price;
const expectedGain = Math.max(5, Math.floor(price * 0.6)) * 3;
const msg = handleSellItem(h.ctx, "herb_dewgrass", 3);
assert.ok(msg.includes(`获灵石 +${expectedGain} 枚`), `到账应为 +${expectedGain} 枚，实为：${msg}`);
h.flush();
assert.equal(h.get().spiritStones, 50 + expectedGain);
assert.equal(h.get().inventory.herb_dewgrass, 0);
});
});

describe("奇遇反馈（3-M4）", () => {
it("带物品奖励的奇遇：updater 未执行时返回文案已含获得备注；flush 后物品入袋", () => {
const base = LOCAL_ENCOUNTERS[0];
const encounter = {...base, id: "local-test-feedback"};
// choices[1]「掘碑下灵脉暗格」：rewardType herb、rewardName 紫猴花。
const choice = base.choices[1];
assert.equal(choice.rewardName, "紫猴花");
const herbId = Object.values(ITEMS_CATALOG).find((i) => i.name === "紫猴花")!.id;
const s = freshState();
const before = s.inventory[herbId] ?? 0;
const h = makeDeferredCtx(s);
const text = handleResolveEncounter(h.ctx, encounter, choice);
assert.ok(text.startsWith(choice.outcomeText), "正文应以分支 outcomeText 开头");
assert.ok(text.includes("紫猴花"), `奖励备注在 updater 执行前就必须在文案里，实为：${text}`);
assert.equal(h.get().inventory[herbId] ?? 0, before, "flush 前物品不应已入袋");
h.flush();
assert.equal(h.get().inventory[herbId], before + 1);
});
});

describe("试炼反馈（3-M4）", () => {
it("首通胜利：updater 未执行时 summary 已含首通丹药明细；flush 后层数推进", () => {
const s = freshState();
s.realmIndex = 10; // 筑基一层，镇魔古塔最低境界
s.artifact.attackBonus = 5000;
s.artifact.defenseBonus = 500;
const h = makeDeferredCtx(s);
const { report, summary} = handleChallengeTrialFloor(h.ctx, "demon_tower");
assert.equal(report.victory, true);
assert.ok(summary.length > 0, "首通 summary 在 updater 执行前就必须非空");
// 第一层首通物品为筑基丹（pill_foundation）；旧实现靠 updater 内赋值，
// 延迟 ctx 下只能走到兜底文案，丢掉该明细。
assert.match(summary, /筑基丹/);
assert.match(summary, /首通获灵石 \+110、修为 \+280/);
assert.equal(h.get().trialFloors?.demon_tower?? 0, 0, "flush 前层数不应已推进");
h.flush();
assert.equal(h.get().trialFloors?.demon_tower, 1);
assert.equal(h.get().inventory.pill_foundation, 1);
});
});

describe("购买反馈（4-中-12）", () => {
it("灵石不足：返回明确失败原因而非成功文案，flush 后 state 不动", () => {
const s = freshState();
s.spiritStones = 0;
const itemId = Object.values(ITEMS_CATALOG).find((i) => i.price > 0)!.id;
const before = s.inventory[itemId] ?? 0;
const h = makeDeferredCtx(s);
const res = handleBuyItem(h.ctx, itemId);
assert.equal(res.success, false);
assert.match(res.message, /灵石不足/);
assert.match(res.message, /未能购得/);
h.flush();
assert.equal(h.get().spiritStones, 0);
assert.equal(h.get().inventory[itemId] ?? 0, before);
});

it("购买成功：返回成功结果与购得文案；flush 后扣款入袋", () => {
const s = freshState();
const item = ITEMS_CATALOG.herb_dewgrass;
s.spiritStones = item.price;
const before = s.inventory.herb_dewgrass ?? 0;
const h = makeDeferredCtx(s);
const res = handleBuyItem(h.ctx, "herb_dewgrass");
assert.equal(res.success, true);
assert.match(res.message, /购得/);
h.flush();
assert.equal(h.get().spiritStones, 0);
assert.equal(h.get().inventory.herb_dewgrass, before + 1);
});
});

describe("拜入/辞别宗门反馈（4-中-12）", () => {
it("拜入成功：updater 未执行时已返回成功文案；flush 后入宗且贡献 +40", () => {
const s = freshState();
const h = makeDeferredCtx(s);
const res = handleJoinSect(h.ctx, "qingyun");
assert.equal(res.success, true);
assert.match(res.message, /拜入/);
assert.equal(h.get().sectId, null, "flush 前不应已入宗");
h.flush();
assert.equal(h.get().sectId, "qingyun");
assert.equal(h.get().sectContribution, 40);
});

it("辞别成功：返回成功文案；flush 后离宗且贡献清零；再辞返回失败", () => {
const s = freshState();
s.sectId = "qingyun";
s.sectContribution = 500;
const h = makeDeferredCtx(s);
const res = handleLeaveSect(h.ctx);
assert.equal(res.success, true);
assert.match(res.message, /自由散修/);
h.flush();
assert.equal(h.get().sectId, null);
assert.equal(h.get().sectContribution, 0);

const h2 = makeDeferredCtx(h.get());
const again = handleLeaveSect(h2.ctx);
assert.equal(again.success, false);
assert.match(again.message, /尚未拜入宗门/);
});
});
