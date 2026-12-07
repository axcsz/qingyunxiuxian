import React, { useState } from "react";
import {
  ActiveEncounter,
  AncientRuinResult,
  BattleReport,
  EncounterChoice,
  PlayerState,
  SecretRealmResult,
  TrialGroundId,
} from "../types/game";
import { DerivedStats } from "../utils/gameCalculations";
import { MONSTERS_CATALOG } from "../data/cultivationData";
import {
  Activity,
  BookOpen,
  Compass,
  Landmark,
  Layers,
  MapPin,
  Mountain,
  Swords,
  Wind,
} from "lucide-react";
import { ArenaExplore } from "./arena/ArenaExplore";
import { ArenaHunt } from "./arena/ArenaHunt";
import { ArenaPlaces } from "./arena/ArenaPlaces";
import { ArenaMeridians } from "./arena/ArenaMeridians";
import { ArenaRuins } from "./arena/ArenaRuins";
import { ArenaSecretRealms } from "./arena/ArenaSecretRealms";
import { ArenaTrials } from "./arena/ArenaTrials";
import { ChronicleLog } from "./arena/ChronicleLog";
import { RealmAtlasModal } from "./arena/RealmAtlasModal";
import { getClearedFloor } from "./arena/utils";

interface ChronicleArenaProps {
  state: PlayerState;
  derived: DerivedStats;
  lastBattle: BattleReport | null;
  onChangeRegion: (region: string) => void;
  onSelectMonster: (monsterId: string) => void;
  onFightMonster: (monsterId: string) => void;
  onToggleAutoHunt: () => void;
  onResolveEncounter: (encounter: ActiveEncounter, choice: EncounterChoice) => string;
  onClaimMainStory: (nodeId: string) => string;
  onManualMeditate: () => void;
  onUpgradeCaveArray: () => string;
  onExploreSecretRealm: (realmId: string) => { result: SecretRealmResult | null; summary: string };
  onExploreAncientRuin: (
    ruinId: string,
    actionType: "survey" | "excavate"
  ) => { result: AncientRuinResult | null; summary: string };
  onChallengeTrialFloor: (groundId: TrialGroundId) => { report: BattleReport; summary: string };
  onSweepTrial: (groundId: TrialGroundId) => string;
  onUpgradeMeridian: (meridianId: string) => string;
  onDivineFortune: () => string;
}

export const ChronicleArena: React.FC<ChronicleArenaProps> = ({
  state,
  derived,
  lastBattle,
  onChangeRegion,
  onSelectMonster,
  onFightMonster,
  onToggleAutoHunt,
  onResolveEncounter,
  onClaimMainStory,
  onManualMeditate,
  onUpgradeCaveArray,
  onExploreSecretRealm,
  onExploreAncientRuin,
  onChallengeTrialFloor,
  onSweepTrial,
  onUpgradeMeridian,
  onDivineFortune,
}) => {
  const [subMode, setSubMode] = useState<
    "explore" | "hunt" | "places" | "secret_realm" | "ruins" | "trials" | "meridian"
  >("explore");
  const [notice, setNotice] = useState<string | null>(null);
  const [showRealmAtlas, setShowRealmAtlas] = useState(false);

  // 山海图志跳刷怪：选定妖兽并切到“山野刷怪”子页。
  const handleJumpToHunt = (monsterId: string) => {
    onSelectMonster(monsterId);
    setSubMode("hunt");
    const mon = MONSTERS_CATALOG.find((m) => m.id === monsterId);
    setNotice(mon ? `已选定【${mon.name}】，可直接讨伐。` : null);
  };

  const totalTrialFloorsCleared =
    getClearedFloor(state, "demon_tower") +
    getClearedFloor(state, "thunder_abyss") +
    getClearedFloor(state, "illusion_realm");

  return (
    <div className="space-y-6">
      {/* Clean Single-Row Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFEAE0] dark:bg-[#191B1E] rounded-md border border-stone-900/10 dark:border-stone-100/10">
          <button
            type="button"
            onClick={() => {
              setSubMode("explore");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "explore"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            山野历练
          </button>

          <button
            type="button"
            onClick={() => {
              setSubMode("hunt");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "hunt"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            山野刷怪
          </button>

          <button
            type="button"
            onClick={() => {
              setSubMode("places");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "places"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            山海图志
          </button>

          <button
            type="button"
            onClick={() => {
              setSubMode("secret_realm");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "secret_realm"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>秘境探宝</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubMode("ruins");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "ruins"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>上古遗址</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubMode("trials");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "trials"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>试炼圣地</span>
            <span className="font-num opacity-75">({totalTrialFloorsCleared}层)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubMode("meridian");
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
              subMode === "meridian"
                ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>奇经八脉</span>
            <span className="font-num opacity-75">({derived.meridianTotalLevels}/80)</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onManualMeditate}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 whitespace-nowrap"
          >
            <Wind className="w-3.5 h-3.5" />
            <span>引灵吐纳</span>
            <span className="font-num text-[#2D5A4C] dark:text-[#6EC2A3]">
              +{Math.round(derived.qiPerSecond * 4)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowRealmAtlas(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-medium border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            境界图谱
          </button>
        </div>
      </div>
      {/* Active Tab Notice */}
      {notice && (
        <div className="px-4 py-3 text-xs leading-relaxed bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md text-stone-800 dark:text-stone-200">
          {notice}
        </div>
      )}

      {subMode === "explore" && (
        <ArenaExplore
          state={state}
          derived={derived}
          onChangeRegion={onChangeRegion}
          onResolveEncounter={onResolveEncounter}
          onClaimMainStory={onClaimMainStory}
          onManualMeditate={onManualMeditate}
          onUpgradeCaveArray={onUpgradeCaveArray}
          onDivineFortune={onDivineFortune}
          onNotice={setNotice}
          onOpenRealmAtlas={() => setShowRealmAtlas(true)}
        />
      )}

      {subMode === "hunt" && (
        <ArenaHunt
          state={state}
          derived={derived}
          lastBattle={lastBattle}
          onSelectMonster={onSelectMonster}
          onFightMonster={onFightMonster}
          onToggleAutoHunt={onToggleAutoHunt}
        />
      )}

      {subMode === "places" && (
        <ArenaPlaces
          state={state}
          derived={derived}
          onChangeRegion={onChangeRegion}
          onJumpToHunt={handleJumpToHunt}
        />
      )}

      {subMode === "secret_realm" && (
        <ArenaSecretRealms
          state={state}
          onExploreSecretRealm={onExploreSecretRealm}
          onNotice={setNotice}
        />
      )}

      {subMode === "ruins" && (
        <ArenaRuins
          state={state}
          onExploreAncientRuin={onExploreAncientRuin}
          onNotice={setNotice}
        />
      )}

      {subMode === "trials" && (
        <ArenaTrials
          state={state}
          onChallengeTrialFloor={onChallengeTrialFloor}
          onSweepTrial={onSweepTrial}
          onNotice={setNotice}
        />
      )}

      {subMode === "meridian" && (
        <ArenaMeridians
          state={state}
          derived={derived}
          onUpgradeMeridian={onUpgradeMeridian}
          onNotice={setNotice}
        />
      )}

      <ChronicleLog state={state} />

      {showRealmAtlas && (
        <RealmAtlasModal state={state} onClose={() => setShowRealmAtlas(false)} />
      )}
    </div>
  );
};
