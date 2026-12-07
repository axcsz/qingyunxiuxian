// 奇遇分支均匀随机抽取（点奇遇直接随机事件，A/B/C 分支随机结算，不出选项）。
import test from "node:test";
import assert from "node:assert/strict";
import { pickRandomEncounterChoice } from "../src/utils/encounterRandom";
import type { EncounterChoice } from "../src/types/game";

const choice = (label: string): EncounterChoice => ({
  label,
  riskHint: "",
  outcomeText: label,
  cultivationDelta: 0,
  spiritStonesDelta: 0,
  hpDelta: 0,
  insightDelta: 0,
  karmaDelta: 0,
  rewardType: "none",
});

test("单分支直接返回该分支", () => {
  assert.equal(pickRandomEncounterChoice([choice("甲")]).label, "甲");
});

test("抽取结果恒为分支之一", () => {
  const choices = [choice("甲"), choice("乙"), choice("丙")];
  for (let i = 0; i < 200; i++) {
    assert.ok(choices.includes(pickRandomEncounterChoice(choices)));
  }
});

test("三分支均匀随机：3000 次抽取每支占比均在 25%–42% 内", () => {
  const choices = [choice("甲"), choice("乙"), choice("丙")];
  const counts = [0, 0, 0];
  for (let i = 0; i < 3000; i++) {
    counts[choices.indexOf(pickRandomEncounterChoice(choices))]++;
  }
  for (const c of counts) {
    assert.ok(c > 750 && c < 1260, `分支抽中 ${c} 次，偏离均匀分布`);
  }
});
