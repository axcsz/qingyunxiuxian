import React, { useEffect, useState } from "react";
import { AccountAuthModal } from "./components/AccountAuthModal";
import { AlchemyForgePanel } from "./components/AlchemyForgePanel";
import { ChronicleArena } from "./components/ChronicleArena";
import { DaoBodySidebar } from "./components/DaoBodySidebar";
import { NAV_ITEMS, TopBar } from "./components/TopBar";
import type { ActiveTab } from "./components/TopBar";
import { CompanionPanel } from "./components/CompanionPanel";
import { DestinyAwakening } from "./components/DestinyAwakening";
import { SectPanel } from "./components/SectPanel";
import { SettingsPanel } from "./components/SettingsPanel";
import { TreasurePetPanel } from "./components/TreasurePetPanel";
import { TribulationModal } from "./components/TribulationModal";
import { REALM_STAGES, regionUnlocked } from "./data/cultivationData";
import { isLifespanExhausted } from "./utils/gameCalculations";

import {
  ActiveEncounter,
  CultivationPathId,
  EncounterChoice,
  PillQuality,
  ThemeMode,
  TrialGroundId,
} from "./types/game";
import { inkAudio } from "./utils/sound";
import { useGameState } from "./hooks/useGameState";
import {
  handleBrewPill as handleBrewPillHandler,
  handleGatherHerbs as handleGatherHerbsHandler,
  handleRefineArtifact as handleRefineArtifactHandler,
  handleBuyItem as handleBuyItemHandler,
  handleSellItem as handleSellItemHandler,
  handleEquipGear as handleEquipGearHandler,
  handleUpgradeGear as handleUpgradeGearHandler,
  handleBuyGear as handleBuyGearHandler,
  handleUpgradeFurnace as handleUpgradeFurnaceHandler,
} from "./handlers/alchemy";
import {
  handleAttemptBreakthrough as handleAttemptBreakthroughHandler,
} from "./handlers/breakthrough";
import {
  handleFightMonster as handleFightMonsterHandler,
  handleDrawTreasure as handleDrawTreasureHandler,
  handleToggleEquipTreasure as handleToggleEquipTreasureHandler,
  handleUpgradeTreasure as handleUpgradeTreasureHandler,
  handleSummonPet as handleSummonPetHandler,
  handleSetActivePet as handleSetActivePetHandler,
  handleFeedPet as handleFeedPetHandler,
  handleExploreAncientRuin as handleExploreAncientRuinHandler,
  handleExploreSecretRealm as handleExploreSecretRealmHandler,
  handleChallengeTrialFloor as handleChallengeTrialFloorHandler,
  handleSweepTrial as handleSweepTrialHandler,
} from "./handlers/combat";
import {
  handleSeekCompanion as handleSeekCompanionHandler,
  handleGiftCompanion as handleGiftCompanionHandler,
  handleSparCompanion as handleSparCompanionHandler,
  handleCoCultivate as handleCoCultivateHandler,
  handleQuickDiscuss as handleQuickDiscussHandler,
  handleUpdateCompanionChat as handleUpdateCompanionChatHandler,
} from "./handlers/companions";
import {
  handleResolveEncounter as handleResolveEncounterHandler,
  handleManualMeditate as handleManualMeditateHandler,
  handleUseItem as handleUseItemHandler,
  handleUseRevivePill as handleUseRevivePillHandler,
  handleRerollSpiritRoot as handleRerollSpiritRootHandler,
  handleSwitchPath as handleSwitchPathHandler,
  handleUpgradeCaveArray as handleUpgradeCaveArrayHandler,
  handleDivineFortune as handleDivineFortuneHandler,
  handleUpgradeMeridian as handleUpgradeMeridianHandler,
  handleClaimMainStory as handleClaimMainStoryHandler,
} from "./handlers/cultivation";
import {
  handleJoinSect as handleJoinSectHandler,
  handleLeaveSect as handleLeaveSectHandler,
  handleSectTask as handleSectTaskHandler,
  handlePromoteSectRank as handlePromoteSectRankHandler,
  handleLearnTechnique as handleLearnTechniqueHandler,
} from "./handlers/sect";
import type { HandlerCtx } from "./handlers/types";
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Gem,
  Heart,
  Landmark,
  Moon,
  Pause,
  Play,
  Sun,
  UserCheck,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";

const THEME_KEY = "qingyun_wendao_lu_theme_v1";
// 改名前主题键：仅用于一次性迁移（先读新键，没有则读旧键，见下方 effect）。
const LEGACY_THEME_KEY = "moyuan_xiantu_theme_v1";

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY);
      // 无保存记录时默认玄墨（深色水墨），与开局界面截图的设计一致；右上角仍可切回素笺。
      if (saved === "dark" || saved === "light") return saved;
      return "dark";
    } catch {
      return "dark";
    }
  });

  const [showAccountModal, setShowAccountModal] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("chronicle");
  const [showTribulation, setShowTribulation] = useState(false);
  // 6-R1：坐化弹窗可关闭（默认弹出），关闭后由顶部悬浮条随时唤回；寿元在 useGameState 中已冻结。
  const [reincarnationDismissed, setReincarnationDismissed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [mobileStatsExpanded, setMobileStatsExpanded] = useState(false);

  const {
    gameState,
    setGameState,
    derived,
    accountSession,
    isRestoringSession,
    sessionNotice,
    lastBattle,
    setLastBattle,
    setReincarnationStones,
    handleAuthSuccess,
    handleLogoutAccount,
    handleBeginJourney,
  } = useGameState({
    onSessionReset: () => {
      setShowAccountModal(false);
      setShowTribulation(false);
    },
    onCharacterLoaded: () => {
      setActiveTab("chronicle");
      setShowAccountModal(false);
    },
    onCloseAccountModal: () => setShowAccountModal(false),
  });

  const lifespanExhausted = Boolean(
    gameState && derived && isLifespanExhausted(gameState, derived.isInfiniteLifespan)
  );
  useEffect(() => {
    if (!lifespanExhausted) setReincarnationDismissed(false);
  }, [lifespanExhausted]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
      // 改名迁移：首次写入新键后删掉旧键，老玩家主题设置不丢失。
      localStorage.removeItem(LEGACY_THEME_KEY);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  useEffect(() => {
    inkAudio.enabled = soundEnabled;
  }, [soundEnabled]);

  const toggleTheme = () => setTheme((t) => (t === "light" ? "dark" : "light"));

  // Mandatory login gate: must sign in before creating or resuming any character
  if (!accountSession) {
    return (
      <AccountAuthModal
        embedded
        session={null}
        currentState={null}
        theme={theme}
        sessionNotice={sessionNotice}
        onToggleTheme={toggleTheme}
        onAuthSuccess={handleAuthSuccess}
        onLogout={handleLogoutAccount}
      />
    );
  }

  // 刷新后恢复登录态与云端角色时，先显示等待页，避免闪过开局创建界面。
  if (isRestoringSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4">
        <span className="font-calligraphy text-2xl tracking-wider">青云问道录</span>
        <span className="text-xs text-stone-500 dark:text-stone-400">正在恢复仙途…</span>
      </div>
    );
  }

  if (!gameState || !derived) {
    return (
      <DestinyAwakening
        theme={theme}
        onToggleTheme={toggleTheme}
        onBeginJourney={handleBeginJourney}
        accountSession={accountSession}
        onLogout={handleLogoutAccount}
      />
    );
  }

  // Handlers 的调用上下文：当前 gameState / derived 快照 + setState。
  // 注意：handler 内部的 setGameState updater 仍以 prev 为准，快照只用于前置校验与文案。
  const ctx: HandlerCtx = { state: gameState, derived, setGameState, setLastBattle };

  const handleResolveEncounter = (
    encounter: ActiveEncounter,
    choice: EncounterChoice
  ) => handleResolveEncounterHandler(ctx, encounter, choice);

  const handleManualMeditate = () => handleManualMeditateHandler(ctx);

  const handleAttemptBreakthrough = () => handleAttemptBreakthroughHandler(ctx);

  const handleBrewPill = (recipeId: string) => handleBrewPillHandler(ctx, recipeId);

  const handleUpgradeFurnace = () => handleUpgradeFurnaceHandler(ctx);

  const handleGatherHerbs = (gardenId: string) => handleGatherHerbsHandler(ctx, gardenId);

  const handleRefineArtifact = (oreId: "ore_black_iron" | "ore_star_sand" | "ore_meteor_iron") => handleRefineArtifactHandler(ctx, oreId);

  const handleBuyItem = (itemId: string) => handleBuyItemHandler(ctx, itemId);

  const handleSellItem = (itemId: string, qty: number) => handleSellItemHandler(ctx, itemId, qty);

  const handleUpgradeCaveArray = () => handleUpgradeCaveArrayHandler(ctx);

  const handleJoinSect = (sectId: string) => handleJoinSectHandler(ctx, sectId);

  const handleLeaveSect = () => handleLeaveSectHandler(ctx);

  const handleEquipGear = (gearId: string) => handleEquipGearHandler(ctx, gearId);

  const handleUpgradeGear = (gearId: string) => handleUpgradeGearHandler(ctx, gearId);

  const handleBuyGear = (gearId: string) => handleBuyGearHandler(ctx, gearId);

  const handleSectTask = () => handleSectTaskHandler(ctx);

  const handlePromoteSectRank = () => handlePromoteSectRankHandler(ctx);

  const handleLearnTechnique = (techId: string) => handleLearnTechniqueHandler(ctx, techId);

  const handleSeekCompanion = () => handleSeekCompanionHandler(ctx);

  const handleGiftCompanion = (companionId: string, itemId: string) => handleGiftCompanionHandler(ctx, companionId, itemId);

  const handleSparCompanion = (companionId: string) => handleSparCompanionHandler(ctx, companionId);

  const handleCoCultivate = (companionId: string) => handleCoCultivateHandler(ctx, companionId);

  const handleQuickDiscuss = (
    companionId: string,
    topic: "dao" | "alchemy" | "rumor"
  ) => handleQuickDiscussHandler(ctx, companionId, topic);

  const handleUpdateCompanionChat = (
    companionId: string,
    playerText: string,
    replyText: string,
    mood: string,
    affinityDelta: number,
    insightGain: number
  ) => handleUpdateCompanionChatHandler(ctx, companionId, playerText, replyText, mood, affinityDelta, insightGain);

  const handleUseItem = (itemId: string, quality?: PillQuality) =>
    handleUseItemHandler(ctx, itemId, quality);

  const handleUseRevivePill = () => handleUseRevivePillHandler(ctx);

  const handleRerollSpiritRoot = () => handleRerollSpiritRootHandler(ctx);

  const handleSwitchPath = (pathId: CultivationPathId) => handleSwitchPathHandler(ctx, pathId);

  const handleFightMonster = (monsterId: string) => handleFightMonsterHandler(ctx, monsterId);

  const handleDrawTreasure = () => handleDrawTreasureHandler(ctx);

  const handleToggleEquipTreasure = (treasureId: string) => handleToggleEquipTreasureHandler(ctx, treasureId);

  const handleUpgradeTreasure = (treasureId: string) => handleUpgradeTreasureHandler(ctx, treasureId);

  const handleSummonPet = () => handleSummonPetHandler(ctx);

  const handleSetActivePet = (petId: string) => handleSetActivePetHandler(ctx, petId);

  const handleFeedPet = (
    petId: string,
    foodId: "herb_dewgrass" | "core_beast" | "core_thunder"
  ) => handleFeedPetHandler(ctx, petId, foodId);

  const handleExploreAncientRuin = (
    ruinId: string,
    actionType: "survey" | "excavate"
  ) => handleExploreAncientRuinHandler(ctx, ruinId, actionType);

  const handleExploreSecretRealm = (realmId: string) => handleExploreSecretRealmHandler(ctx, realmId);

  const handleChallengeTrialFloor = (groundId: TrialGroundId) => handleChallengeTrialFloorHandler(ctx, groundId);

  const handleSweepTrial = (groundId: TrialGroundId) => handleSweepTrialHandler(ctx, groundId);

  const handleUpgradeMeridian = (meridianId: string) => handleUpgradeMeridianHandler(ctx, meridianId);
  // 主线领取 handler 由并行内容代理加入 handlers/cultivation.ts；App 侧仅按既有模式接线。
  // 第 8 步：最终节点三选一，choiceId 透传（普通节点传 undefined）。
  const handleClaimMainStory = (nodeId: string, choiceId?: string) =>
    handleClaimMainStoryHandler(ctx, nodeId, choiceId);

  const handleDivineFortune = () => handleDivineFortuneHandler(ctx);

  const handleResetGame = () => {
    setGameState(null);
    setLastBattle(null);
  };

  const handleReincarnate = () => {
    const inherited = Math.max(120, Math.floor(gameState.spiritStones * 0.5) + 100);
    setReincarnationStones(inherited);
    handleResetGame();
  };

  const progressPct = Math.min(
    100,
    Math.round((gameState.cultivation / derived.currentRealm.requiredCultivation) * 100)
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar (Desktop) / Compact Top Bar (Mobile) */}
      <TopBar
        theme={theme}
        onToggleTheme={toggleTheme}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        canBreakthrough={derived.canBreakthrough}
        requiresTribulation={derived.requiresTribulation}
        isMeditating={gameState.isMeditating}
        onToggleMeditate={() =>
          setGameState((prev) =>
            prev
              ? {
                  ...prev,
                  isMeditating: !prev.isMeditating,
                  // 第 6 步：打坐与挂机互斥——重新开始吐纳时自动停掉挂机
                  autoHunt: !prev.isMeditating ? false : prev.autoHunt,
                }
              : prev
          )
        }
        onOpenTribulation={() => setShowTribulation(true)}
      />

      {/* Main Two-Column Cultivation Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 pt-5 pb-24 md:py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Sidebar: Dao Body & Workspace Theme/Audio Controls */}
        <DaoBodySidebar
          state={gameState}
          derived={derived}
          progressPct={progressPct}
          mobileStatsExpanded={mobileStatsExpanded}
          onToggleMobileStats={() => setMobileStatsExpanded((v) => !v)}
          onOpenTribulation={() => setShowTribulation(true)}
        />

        {/* Right Main Stage */}
        <section className="lg:col-span-8">
          {activeTab === "chronicle" && (
            <ChronicleArena
              state={gameState}
              derived={derived}
              lastBattle={lastBattle}
              onChangeRegion={(region) =>
                setGameState((prev) => {
                  if (!prev) return prev;
                  const tier = (REALM_STAGES[prev.realmIndex] ?? REALM_STAGES[0]).tier;
                  return regionUnlocked(region, tier)
                    ? { ...prev, currentRegion: region }
                    : prev;
                })
              }
              onSelectMonster={(monsterId) =>
                setGameState((prev) => (prev ? { ...prev, selectedMonsterId: monsterId } : prev))
              }
              onFightMonster={handleFightMonster}
              onToggleAutoHunt={() =>
                setGameState((prev) =>
                  prev
                    ? {
                        ...prev,
                        autoHunt: !prev.autoHunt,
                        // 第 6 步：打坐与挂机互斥——开启挂机时自动暂停吐纳
                        isMeditating: !prev.autoHunt ? false : prev.isMeditating,
                      }
                    : prev
                )
              }
              onResolveEncounter={handleResolveEncounter}
              onManualMeditate={handleManualMeditate}
              onUpgradeCaveArray={handleUpgradeCaveArray}
              onExploreSecretRealm={handleExploreSecretRealm}
              onExploreAncientRuin={handleExploreAncientRuin}
              onChallengeTrialFloor={handleChallengeTrialFloor}
              onSweepTrial={handleSweepTrial}
              onUpgradeMeridian={handleUpgradeMeridian}
              onDivineFortune={handleDivineFortune}
              onClaimMainStory={handleClaimMainStory}
            />
          )}

          {activeTab === "treasures" && (
            <TreasurePetPanel
              state={gameState}
              onDrawTreasure={handleDrawTreasure}
              onToggleEquipTreasure={handleToggleEquipTreasure}
              onUpgradeTreasure={handleUpgradeTreasure}
              onSummonPet={handleSummonPet}
              onSetActivePet={handleSetActivePet}
              onFeedPet={handleFeedPet}
            />
          )}

          {activeTab === "alchemy" && (
            <AlchemyForgePanel
              state={gameState}
              derived={derived}
              onBrewPill={handleBrewPill}
              onUpgradeFurnace={handleUpgradeFurnace}
              onGatherHerbs={handleGatherHerbs}
              onRefineArtifact={handleRefineArtifact}
              onEquipGear={handleEquipGear}
              onUpgradeGear={handleUpgradeGear}
              onBuyGear={handleBuyGear}
              onBuyItem={handleBuyItem}
              onSellItem={handleSellItem}
              onUseItem={handleUseItem}
            />
          )}

          {activeTab === "settings" && (
            <SettingsPanel
              state={gameState}
              session={accountSession}
              sessionNotice={sessionNotice}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onRerollSpiritRoot={handleRerollSpiritRoot}
              onSwitchPath={handleSwitchPath}
              onResetGame={handleResetGame}
              onLogout={handleLogoutAccount}
              onOpenAccountModal={() => setShowAccountModal(true)}
            />
          )}

          {activeTab === "sect" && (
            <SectPanel
              state={gameState}
              onJoinSect={handleJoinSect}
              onLeaveSect={handleLeaveSect}
              onSectTask={handleSectTask}
              onPromoteSectRank={handlePromoteSectRank}
              onLearnTechnique={handleLearnTechnique}
            />
          )}

          {activeTab === "companions" && (
            <CompanionPanel
              state={gameState}
              derived={derived}
              sessionToken={accountSession?.token ?? null}
              onSeekCompanion={handleSeekCompanion}
              onGiftCompanion={handleGiftCompanion}
              onSparCompanion={handleSparCompanion}
              onCoCultivate={handleCoCultivate}
              onQuickDiscuss={handleQuickDiscuss}
              onUpdateCompanionChat={handleUpdateCompanionChat}
            />
          )}
        </section>
      </main>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav
        aria-label="移动端主导航"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#F6F2E9]/95 dark:bg-[#111214]/95 backdrop-blur-md border-t border-stone-900/10 dark:border-stone-100/10 grid grid-cols-6 items-center"
      >
        {NAV_ITEMS.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? "text-[#A32C24] dark:text-[#E06C5E] font-semibold"
                  : "text-stone-600 dark:text-stone-400"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-none whitespace-nowrap">{tab.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {showTribulation && (
        <TribulationModal
          state={gameState}
          derived={derived}
          onClose={() => setShowTribulation(false)}
          onToggleArmPill={() =>
            setGameState((prev) =>
              prev ? { ...prev, tribulationPillArmed: !prev.tribulationPillArmed } : prev
            )
          }
          onAttemptBreakthrough={handleAttemptBreakthrough}
        />
      )}

      {/* 6-R1：关闭弹窗后的悬浮条，随时唤回续命/转世入口 */}
      {lifespanExhausted && reincarnationDismissed && (
        <button
          type="button"
          onClick={() => setReincarnationDismissed(false)}
          className="fixed top-2 left-1/2 -translate-x-1/2 z-40 rounded-full bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 px-4 py-2 text-xs shadow-lg hover:opacity-90"
        >
          大限已至 · {Math.floor(gameState.ageYears)} / {gameState.maxLifespan} 年 —— 点此服丹续命或兵解转世
        </button>
      )}
      {/* Lifespan Exhausted / Reincarnation Modal */}
      {lifespanExhausted && !reincarnationDismissed && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#F6F2E9] dark:bg-[#191B1E] border border-[#A32C24]/40 dark:border-[#C84B3C]/40 rounded-lg p-6 space-y-5 shadow-2xl">
            <div className="space-y-1.5 border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
              <div className="text-xs text-[#A32C24] dark:text-[#E06C5E]">
                大限将至 · {Math.floor(gameState.ageYears)} / {gameState.maxLifespan} 年
              </div>
              <h3 className="font-calligraphy text-3xl">寿元耗尽 · 坐化边缘</h3>
            </div>
            <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-300">
              岁月流逝，道躯生机已近枯竭。若行囊中尚有千年灵芝，可立即服食续命二十五载；若有九转还魂丹，亦可九转还魂再续五十年寿元；亦或选择兵解转世，携半数灵石道缘重入轮回。
            </p>
            <div className="flex flex-col gap-2.5">
              {(gameState.inventory.herb_lingzhi ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => handleUseItem("herb_lingzhi")}
                  className="w-full py-2.5 text-xs font-medium bg-[#2D5A4C] dark:bg-[#4D8C75] text-stone-50 rounded-md hover:opacity-90"
                >
                  服食千年灵芝续命（余 {gameState.inventory.herb_lingzhi} 株 · 寿元 +25 年）
                </button>
              )}
              {(gameState.inventory.pill_nine_turn_revival ?? 0) > 0 &&
                ((gameState.pillUseCounts ?? {}).pill_nine_turn_revival ?? 0) < 3 && (
                  <button
                    type="button"
                    onClick={handleUseRevivePill}
                    className="w-full py-2.5 text-xs font-medium bg-[#2D5A4C] dark:bg-[#4D8C75] text-stone-50 rounded-md hover:opacity-90"
                  >
                    服下九转还魂丹（余 {gameState.inventory.pill_nine_turn_revival} 颗 · 已服{" "}
                    {(gameState.pillUseCounts ?? {}).pill_nine_turn_revival ?? 0}/3 · 寿元 +50 年，气血回至五成）
                  </button>
                )}
              <button
                type="button"
                onClick={handleReincarnate}
                className="w-full py-2.5 text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90"
              >
                兵解转世 · 携 {Math.max(120, Math.floor(gameState.spiritStones * 0.5) + 100)} 灵石重修
              </button>
              <button
                type="button"
                onClick={() => setReincarnationDismissed(true)}
                className="w-full py-2 text-[11px] text-stone-500 dark:text-stone-400 underline underline-offset-2"
              >
                稍后再议（寿元已冻结，不会继续流逝）
              </button>
            </div>
          </div>
        </div>
      )}
      {showAccountModal && (
        <AccountAuthModal
          session={accountSession}
          currentState={gameState}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogoutAccount}
          onClose={() => setShowAccountModal(false)}
        />
      )}
    </div>
  );
}
