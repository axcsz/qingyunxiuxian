// 山海图志（64 处地名）的数据关联层：纯函数，不碰任何数值与存档。
// 地名只读 PLACES_CATALOG；妖兽 / 奇遇按地界从已有数据表关联，
// 不新增奖励、掉落、经济与境界公式。
// 注意：PlaceDef.auraRate 与 danger 均为图志展示用数据，不参与打坐 / 突破 / 掉落。
import {
  LOCAL_ENCOUNTERS,
  MONSTERS_CATALOG,
  PLACES_CATALOG,
  REALM_STAGES,
  REGION_REALM_GATES,
  REGIONS,
  regionUnlocked,
} from "../data/cultivationData";
import type { MonsterDef, PlaceDef } from "../types/game";

/** 危险从低到高：安全 < 低 < 中 < 高 < 极高 < 致命。表外文案排最后。 */
export const DANGER_ORDER: Record<string, number> = {
  "安全": 0,
  "低": 1,
  "中": 2,
  "高": 3,
  "极高": 4,
  "致命": 5,
};

export function dangerRank(danger: string): number {
  return DANGER_ORDER[danger] ?? 99;
}

/** 拆“、”分隔的表内文本字段；“—”与空串视为无内容。 */
export function splitListField(value: string): string[] {
  return value
    .split("、")
    .map((s) => s.trim())
    .filter((s) => s !== "" && s !== "—");
}

/** 地名自身的境界门槛文案，如“炼气期一层（初期）”“炼虚期初期”。 */
export function placeRealmLabel(place: PlaceDef): string {
  const stage = REALM_STAGES[place.minRealmIndex];
  return stage ? `${stage.major}${stage.minor}` : "炼气期一层";
}

/**
 * 地名是否可查阅关联内容：地界已开放，且自身 minRealmIndex 已达到。
 * 全表只有一处地名门槛高于所属地界门槛——飞升台（天机仙坊化神开，
 * 自身要炼虚初期 minRealmIndex 32），其余 63 处两者一致。
 */
export function placeUnlocked(
  place: PlaceDef,
  tier: number,
  realmIndex: number
): boolean {
  return regionUnlocked(place.region, tier) && realmIndex >= place.minRealmIndex;
}

/**
 * 组内从低到高：minRealmIndex → 危险 → 灵气倍率 → 名。
 * 全表 minRealmIndex 按地界取恒定值（青岚 0、太古 10、云梦 20、幽冥 24、
 * 天机 28，飞升台 32），故组内实际排序由危险与灵气倍率决定。
 */
export function sortPlaces(places: PlaceDef[]): PlaceDef[] {
  return [...places].sort(
    (a, b) =>
      a.minRealmIndex - b.minRealmIndex ||
      dangerRank(a.danger) - dangerRank(b.danger) ||
      a.auraRate - b.auraRate ||
      a.name.localeCompare(b.name, "zh")
  );
}

export interface RegionPlaceGroup {
  region: string;
  /** 地界开放门槛，如“化神期”。 */
  gateRealm: string;
  unlocked: boolean;
  places: PlaceDef[];
  /** 该地界可刷妖兽数（MONSTERS_CATALOG.region 归属）。 */
  monsterCount: number;
  /** 该地界奇遇数（LOCAL_ENCOUNTERS.region 归属）。 */
  encounterCount: number;
}

/** 五大地界按 REGIONS 顺序分组，组内已按从低到高排好。 */
export function placesByRegion(tier: number): RegionPlaceGroup[] {
  return REGIONS.map((region) => {
    const gate = REGION_REALM_GATES[region] ?? { minTier: 1, minRealm: "炼气期" };
    return {
      region,
      gateRealm: gate.minRealm,
      unlocked: regionUnlocked(region, tier),
      places: sortPlaces(PLACES_CATALOG.filter((p) => p.region === region)),
      monsterCount: MONSTERS_CATALOG.filter((m) => m.region === region).length,
      encounterCount: LOCAL_ENCOUNTERS.filter((e) => e.region === region).length,
    };
  });
}

export interface PlaceMonsters {
  /** 地名 monsters 字段按名匹配到的妖兽（按境界档 → 修为奖励 → 血量排）。 */
  matched: MonsterDef[];
  /** 字段里写了、但 MONSTERS_CATALOG 中没有的名字（现表为 0 处，防御性保留）。 */
  unmatched: string[];
}

/**
 * 地名记载的妖兽：只按名匹配，不改归属。
 * 注意 27 处跨地界记载（如深海龙渊记真龙幼体，其归属是天机仙坊），
 * 展示时须标明妖兽自身的出没地界，不可写成“此地可刷”。
 */
export function monstersForPlace(place: PlaceDef): PlaceMonsters {
  const names = splitListField(place.monsters);
  const byName = new Map(MONSTERS_CATALOG.map((m) => [m.name, m]));
  const matched: MonsterDef[] = [];
  const unmatched: string[] = [];
  for (const name of names) {
    const mon = byName.get(name);
    if (mon) matched.push(mon);
    else unmatched.push(name);
  }
  matched.sort(
    (a, b) =>
      a.recommendedTier - b.recommendedTier ||
      a.cultivationReward - b.cultivationReward ||
      a.hp - b.hp
  );
  return { matched, unmatched };
}

/** 某地界的奇遇（LOCAL_ENCOUNTERS.region），按 minRealmIndex 从低到高。 */
export function encountersForRegion(region: string) {
  return LOCAL_ENCOUNTERS.filter((e) => e.region === region).sort(
    (a, b) =>
      (a.minRealmIndex ?? 0) - (b.minRealmIndex ?? 0) ||
      a.title.localeCompare(b.title, "zh")
  );
}

/** 某地界可刷的妖兽（MONSTERS_CATALOG.region），与刷怪页同序。 */
export function monstersForRegion(region: string): MonsterDef[] {
  return MONSTERS_CATALOG.filter((m) => m.region === region).sort(
    (a, b) =>
      a.recommendedTier - b.recommendedTier ||
      a.cultivationReward - b.cultivationReward ||
      a.hp - b.hp
  );
}
