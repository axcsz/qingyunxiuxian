import type { Dispatch, SetStateAction } from "react";
import type { BattleReport, PlayerState } from "../types/game";
import type { DerivedStats } from "../utils/gameCalculations";

// Handlers 不再直接闭包 App 的 state：调用方（App）每渲染构造一份 ctx，
// 传入当前 gameState / derived 快照与 setState；handler 内部的 setGameState
// updater 仍以 prev 为准，与原实现语义一致。
export interface HandlerCtx {
  state: PlayerState;
  derived: DerivedStats;
  setGameState: Dispatch<SetStateAction<PlayerState | null>>;
  setLastBattle: (report: BattleReport | null) => void;
}
