import { TrialGroundId } from "../../types/game";
import type { PlayerState } from "../../types/game";

// 已通关层数：镇魔塔兼容旧字段 towerFloor，其余试炼场读 trialFloors。
export function getClearedFloor(state: PlayerState, groundId: TrialGroundId): number {
  if (groundId === "demon_tower") {
    return state.trialFloors?.demon_tower ?? state.towerFloor ?? 0;
  }
  return state.trialFloors?.[groundId] ?? 0;
}
