// 山海图志 placeAtlas 单测（Node 原生 test + assert，经 tsx 运行）。
// 覆盖：64 处分组计数、id/名无重复、组内从低到高、
// 地界门槛与地名自身门槛（飞升台高于所属地界）、
// 地名 monsters 字段全部对上妖兽名录、奇遇与妖兽按地界归属计数。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PLACES_CATALOG,
  REGIONS,
} from "../src/data/cultivationData";
import {
  dangerRank,
  encountersForRegion,
  monstersForPlace,
  monstersForRegion,
  placeRealmLabel,
  placeUnlocked,
  placesByRegion,
  sortPlaces,
  splitListField,
} from "../src/utils/placeAtlas";

const byRegion = (region: string) =>
  PLACES_CATALOG.filter((p) => p.region === region);

describe("PLACES_CATALOG 分组", () => {
  it("总数 64，按地界分 23 / 16 / 8 / 11 / 5 / 1 / 0 / 0 / 0 / 0", () => {
    assert.equal(PLACES_CATALOG.length, 64);
    assert.deepEqual(
      REGIONS.map((r) => byRegion(r).length),
      [23, 16, 8, 11, 5, 1, 0, 0, 0, 0]
    );
  });

  it("id 与名无重复，地界合法，minRealmIndex 在 0..51", () => {
    assert.equal(new Set(PLACES_CATALOG.map((p) => p.id)).size, 64);
    assert.equal(new Set(PLACES_CATALOG.map((p) => p.name)).size, 64);
    for (const p of PLACES_CATALOG) {
      assert.ok(REGIONS.includes(p.region as (typeof REGIONS)[number]), p.name);
      assert.ok(p.minRealmIndex >= 0 && p.minRealmIndex <= 51, p.name);
      assert.ok(p.auraRate > 0, p.name);
    }
  });

  it("placesByRegion 按 REGIONS 顺序，门槛文案与 REGION_REALM_GATES 一致", () => {
    const groups = placesByRegion(1);
    assert.deepEqual(groups.map((g) => g.region), [...REGIONS]);
    assert.deepEqual(groups.map((g) => g.gateRealm), [
      "炼气期",
      "筑基期",
      "金丹期",
      "元婴期",
      "化神期",
      "炼虚期",
      "合体期",
      "大乘期",
      "渡劫期",
      "真仙境",
    ]);
    assert.deepEqual(groups.map((g) => g.unlocked), [
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe("组内从低到高", () => {
  it("危险从低到高：安全 < 低 < 中 < 高 < 极高 < 致命", () => {
    const order = ["安全", "低", "中", "高", "极高", "致命"];
    const ranks = order.map(dangerRank);
    assert.deepEqual(ranks, [0, 1, 2, 3, 4, 5]);
    assert.equal(dangerRank("未知"), 99);
  });

  it("每组按 minRealmIndex → 危险 → 灵气倍率升序", () => {
    for (const region of REGIONS) {
      const sorted = sortPlaces(byRegion(region));
      assert.equal(sorted.length, byRegion(region).length);
      for (let i = 1; i < sorted.length; i++) {
        const a = sorted[i - 1];
        const b = sorted[i];
        const cmp =
          a.minRealmIndex - b.minRealmIndex ||
          dangerRank(a.danger) - dangerRank(b.danger) ||
          a.auraRate - b.auraRate;
        assert.ok(cmp <= 0, region + ": " + a.name + " 应在 " + b.name + " 之前");
      }
    }
  });

  it("飞升台是星陨组唯一一处（minRealmIndex 32，危险致命）", () => {
    const sorted = sortPlaces(byRegion("星陨荒原"));
    assert.equal(sorted.length, 1);
    assert.equal(sorted[0].name, "飞升台");
    assert.equal(sorted[0].minRealmIndex, 32);
  });
});

describe("门槛", () => {
  it("青云宗炼气即可查阅；太古地名筑基前锁定", () => {
    const qingyun = PLACES_CATALOG.find((p) => p.name === "青云宗")!;
    assert.equal(placeUnlocked(qingyun, 1, 0), true);
    assert.equal(placeRealmLabel(qingyun), "炼气期一层（初期）");
    const taigu = byRegion("太古剑冢")[0];
    assert.equal(placeUnlocked(taigu, 1, 0), false);
    assert.equal(placeUnlocked(taigu, 2, 10), true);
  });

  it("飞升台归属星陨荒原：化神开了天机仍锁定，炼虚才开", () => {
    const feisheng = PLACES_CATALOG.find((p) => p.name === "飞升台")!;
    assert.equal(feisheng.region, "星陨荒原");
    assert.equal(placeUnlocked(feisheng, 5, 28), false);
    assert.equal(placeUnlocked(feisheng, 6, 32), true);
  });
});

describe("关联数据", () => {
  it("全部 64 处地名的 monsters 字段都对得上妖兽名录，无未匹配", () => {
    let mentions = 0;
    for (const p of PLACES_CATALOG) {
      const { matched, unmatched } = monstersForPlace(p);
      assert.deepEqual(unmatched, [], p.name);
      assert.equal(matched.length, splitListField(p.monsters).length, p.name);
      mentions += matched.length;
    }
    assert.equal(mentions, 70);
  });

  it("青云秘境记载的两只妖兽都能匹配到", () => {
    const place = PLACES_CATALOG.find((p) => p.name === "青云秘境")!;
    const { matched } = monstersForPlace(place);
    assert.deepEqual(matched.map((m) => m.name), ["食灵蚁群", "噬灵藤兽"]);
  });

  it("奇遇按地界分 31 / 22 / 11 / 10 / 8 / 0 / 0 / 0 / 0 / 0，且按 minRealmIndex 升序", () => {
    assert.deepEqual(
      REGIONS.map((r) => encountersForRegion(r).length),
      [31, 22, 11, 10, 8, 0, 0, 0, 0, 0]
    );
    for (const region of REGIONS) {
      const list = encountersForRegion(region);
      for (let i = 1; i < list.length; i++) {
        assert.ok(
          (list[i - 1].minRealmIndex ?? 0) <= (list[i].minRealmIndex ?? 0),
          region
        );
      }
    }
  });

  it("可刷妖兽按地界分 17 / 16 / 9 / 11 / 6 / 6 / 4 / 5 / 5 / 5，且按境界档升序", () => {
    assert.deepEqual(
      REGIONS.map((r) => monstersForRegion(r).length),
      [17, 16, 9, 11, 6, 6, 4, 5, 5, 5]
    );
    for (const region of REGIONS) {
      const list = monstersForRegion(region);
      for (let i = 1; i < list.length; i++) {
        assert.ok(
          list[i - 1].recommendedTier <= list[i].recommendedTier,
          region
        );
      }
    }
  });

  it("splitListField：'—' 与空串视为无内容", () => {
    assert.deepEqual(splitListField("—"), []);
    assert.deepEqual(splitListField(""), []);
    assert.deepEqual(splitListField("灵芝、聚灵草"), ["灵芝", "聚灵草"]);
  });
});
