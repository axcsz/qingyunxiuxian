import { REALM_STAGES } from "../data/cultivationData";
import { ChronicleEntry, PlayerState } from "../types/game";

// 追加一条仙途纪事；yearBump>0 时道友有概率随之破境（寿元只随游戏时间推进）。
// 由 App.tsx 逐字抽出，行为不变。
export function withChronicle(
  prev: PlayerState,
  category: ChronicleEntry["category"],
  text: string,
  yearBump = 0
): PlayerState {
  const currentAgeFloor = Math.floor(prev.ageYears);
  const nextCompanions = { ...prev.companions };
  const extraEntries: ChronicleEntry[] = [];

  if (yearBump > 0) {
    const realmCap = Math.min(REALM_STAGES.length - 1, prev.realmIndex + 1);
    for (const [id, rel] of Object.entries(nextCompanions)) {
      const curRealmIdx = rel.realmIndex ?? 0;
      if (curRealmIdx < realmCap && Math.random() < 0.32 * yearBump) {
        const nextIdx = curRealmIdx + 1;
        const stage = REALM_STAGES[nextIdx];
        const compName = prev.companionProfiles?.[id]?.name ?? "道友";
        nextCompanions[id] = {
          ...rel,
          realmIndex: nextIdx,
          lastMood: "精进",
        };
        if (stage) {
          extraEntries.push({
            id: `comp-up-${Date.now()}-${id}`,
            yearText: `修仙历 · 第 ${Math.max(1, currentAgeFloor - 15)} 年`,
            category: "道侣",
            text: `道友【${compName}】苦修有成，悄然破境踏入【${stage.major}·${stage.minor}】！`,
          });
        }
      }
    }
  }

  const entry: ChronicleEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    yearText: `修仙历 · 第 ${Math.max(1, currentAgeFloor - 15)} 年`,
    category,
    text,
  };
  return {
    ...prev,
    companions: nextCompanions,
    chronicles: [entry, ...extraEntries, ...prev.chronicles].slice(0, 60),
  };
}
