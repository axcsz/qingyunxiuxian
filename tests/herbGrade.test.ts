import test from "node:test";
import assert from "node:assert/strict";
import { herbGradeLabel, isValidHerbLevel, isValidHerbYears } from "../src/utils/herbGrade";
import { itemGradeLabel } from "../src/utils/pillGrade";

test("灵草标签：年份·等级，如“十年·1级”“百年·9级”", () => {
  assert.equal(
    herbGradeLabel({ category: "herb", rarity: "凡品", herbYears: "十年", herbLevel: 1 }),
    "十年·1级"
  );
  assert.equal(
    herbGradeLabel({ category: "herb", rarity: "仙品", herbYears: "百年", herbLevel: 9 }),
    "百年·9级"
  );
  assert.equal(
    herbGradeLabel({ category: "herb", rarity: "天品", herbYears: "万年", herbLevel: 5 }),
    "万年·5级"
  );
});

test("字段缺失时回落到原品级，不静默错标", () => {
  assert.equal(herbGradeLabel({ category: "herb", rarity: "凡品" }), "凡品");
  assert.equal(
    herbGradeLabel({ category: "herb", rarity: "灵品", herbYears: "十年" }),
    "灵品"
  );
  assert.equal(
    herbGradeLabel({ category: "herb", rarity: "宝品", herbLevel: 3 }),
    "宝品"
  );
});

test("非灵草不受影响：丹药/矿石仍显示原品级", () => {
  assert.equal(herbGradeLabel({ category: "pill", rarity: "仙品" }), "仙品");
  assert.equal(herbGradeLabel({ category: "ore", rarity: "灵品" }), "灵品");
});

test("itemGradeLabel：灵草走年份·等级，丹药与矿石不变", () => {
  assert.equal(
    itemGradeLabel({ category: "herb", rarity: "凡品", herbYears: "十年", herbLevel: 1 }),
    "十年·1级"
  );
  assert.equal(
    itemGradeLabel({ category: "pill", rarity: "凡品" }, "中品"),
    "1品·中品"
  );
  assert.equal(itemGradeLabel({ category: "ore", rarity: "地品" }), "地品");
});

test("等级/年份合法性校验：1–9 整数与五档年份", () => {
  for (const good of [1, 5, 9]) assert.equal(isValidHerbLevel(good), true);
  for (const bad of [0, 10, -1, 1.5, NaN, "3", undefined]) {
    assert.equal(isValidHerbLevel(bad), false);
  }
  for (const good of ["十年", "百年", "千年", "万年", "十万年"]) {
    assert.equal(isValidHerbYears(good), true);
  }
  for (const bad of ["一年生", "百年份", "", undefined]) {
    assert.equal(isValidHerbYears(bad), false);
  }
});
