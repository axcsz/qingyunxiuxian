import test from "node:test";
import assert from "node:assert/strict";
import { tierLabel } from "../src/utils/tierLabel";

test("1/5/10 阶映射到小说标准阶名", () => {
  assert.equal(tierLabel(1), "一阶");
  assert.equal(tierLabel(5), "五阶");
  assert.equal(tierLabel(10), "十阶");
});

test("1–10 阶全量映射", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(tierLabel),
    ["一阶", "二阶", "三阶", "四阶", "五阶", "六阶", "七阶", "八阶", "九阶", "十阶"]
  );
});

test("越界与非整数返回占位符，不静默错标", () => {
  for (const bad of [0, 11, -1, 1.5, NaN]) {
    assert.equal(tierLabel(bad), "—");
  }
});
