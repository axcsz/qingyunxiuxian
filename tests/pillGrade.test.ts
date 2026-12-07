// pillGrade.ts 单测（Node 原生 test + assert，经 tsx 运行）。
// 跑法：npm test
// 覆盖：成品极品丹丹纹（纹数 = 品数：1品一纹 … 9品九纹）、非极品不显示丹纹、
// 配方卡 pillGradeOnlyLabel 仍只显示品阶、丹纹越界返回空串。
import test from "node:test";
import assert from "node:assert/strict";
import {
  itemGradeLabel,
  pillDanwenLabel,
  pillGradeLabel,
  pillGradeOnlyLabel,
} from "../src/utils/pillGrade";

test("成品极品丹显示丹纹：纹数 = 品数（1/5/9 品）", () => {
  assert.equal(pillGradeLabel({ grade: 1, rarity: "凡品" }, "极品"), "1品·极品·一纹");
  assert.equal(pillGradeLabel({ grade: 5, rarity: "天品" }, "极品"), "5品·极品·五纹");
  assert.equal(pillGradeLabel({ grade: 9, rarity: "仙品" }, "极品"), "9品·极品·九纹");
});

test("成品极品丹 1–9 品全量丹纹映射", () => {
  const labels = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) =>
    pillGradeLabel({ grade: g, rarity: "仙品" }, "极品")
  );
  assert.deepEqual(labels, [
    "1品·极品·一纹",
    "2品·极品·二纹",
    "3品·极品·三纹",
    "4品·极品·四纹",
    "5品·极品·五纹",
    "6品·极品·六纹",
    "7品·极品·七纹",
    "8品·极品·八纹",
    "9品·极品·九纹",
  ]);
});

test("下/中/上品不显示丹纹", () => {
  assert.equal(pillGradeLabel({ grade: 3, rarity: "宝品" }, "下品"), "3品·下品");
  assert.equal(pillGradeLabel({ grade: 3, rarity: "宝品" }, "中品"), "3品·中品");
  assert.equal(pillGradeLabel({ grade: 3, rarity: "宝品" }, "上品"), "3品·上品");
  // 无品质参数时默认中品，同样不显示丹纹。
  assert.equal(pillGradeLabel({ grade: 3, rarity: "宝品" }), "3品·中品");
});

test("品阶由 rarity 映射时极品丹同样带丹纹（天品 = 5品）", () => {
  assert.equal(pillGradeLabel({ rarity: "天品" }, "极品"), "5品·极品·五纹");
  assert.equal(itemGradeLabel({ category: "pill", rarity: "天品" }, "极品"), "5品·极品·五纹");
  // 非丹药仍显示原品级，不带丹纹。
  assert.equal(itemGradeLabel({ category: "herb", rarity: "天品" }), "天品");
});

test("配方卡仍只显示品阶，不显示丹纹", () => {
  assert.equal(pillGradeOnlyLabel({ grade: 9, rarity: "仙品" }), "9品");
  assert.equal(pillGradeOnlyLabel({ rarity: "宝品" }), "3品");
});

test("丹纹越界返回空串，不静默错标", () => {
  for (const bad of [0, 10, -1, 1.5, NaN]) {
    assert.equal(pillDanwenLabel(bad), "");
  }
});
