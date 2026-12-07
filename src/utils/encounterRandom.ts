// 奇遇分支随机抽取（用户 2026-12-07 23:05 定向：点奇遇直接随机事件，不需要选择）。
// 点奇遇 → 随机抽一个事件（权重只用于抽事件本身，见 ArenaExplore 的 65% 当前地界偏好）
// → 再从该事件的 A/B/C 分支里均匀随机抽一个当场结算。分支不加权。
import type { EncounterChoice } from "../types/game";

export function pickRandomEncounterChoice(choices: EncounterChoice[]): EncounterChoice {
  return choices[Math.floor(Math.random() * choices.length)];
}
