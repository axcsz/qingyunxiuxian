import React from "react";
import { ARTIFACT_TIER_NAMES } from "../data/cultivationData";
import { PlayerState, ThemeMode } from "../types/game";
import { DerivedStats } from "../utils/gameCalculations";
import { ChevronDown, ChevronUp, Moon, Sun, UserCheck, Volume2, VolumeX } from "lucide-react";

interface DaoBodySidebarProps {
  state: PlayerState;
  derived: DerivedStats;
  progressPct: number;
  theme: ThemeMode;
  soundEnabled: boolean;
  mobileStatsExpanded: boolean;
  username: string;
  onToggleMobileStats: () => void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onOpenAccountModal: () => void;
  onOpenTribulation: () => void;
}

// 左侧道体栏：身份/境界、修为进度、战力总览、命盘明细、主题/音效/账号工具条。由 App.tsx 逐字抽出。
export const DaoBodySidebar: React.FC<DaoBodySidebarProps> = ({
  state,
  derived,
  progressPct,
  theme,
  soundEnabled,
  mobileStatsExpanded,
  username,
  onToggleMobileStats,
  onToggleTheme,
  onToggleSound,
  onOpenAccountModal,
  onOpenTribulation,
}) => {
  return (
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 md:p-6 space-y-4 md:space-y-5">
            {/* Identity & Realm Seal */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
              <div>
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  {derived.raceDef.name} · {derived.pathDef.name} · {derived.sect?.name ?? "散修"} ·{" "}
                  {state.spiritRoot.rarity}灵根
                </div>
                <h1 className="font-calligraphy text-3xl mt-0.5">{state.name}</h1>
              </div>

              <div className="ink-seal px-2.5 py-1 text-xs font-semibold text-[#A32C24] dark:text-[#E06C5E] whitespace-nowrap shrink-0">
                {derived.currentRealm.major}·{derived.currentRealm.minor}
              </div>
            </div>

            {/* Cultivation Progress */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-stone-600 dark:text-stone-400">修为蓄积</span>
                <span className="font-num font-medium">
                  {Math.floor(state.cultivation)} / {derived.currentRealm.requiredCultivation} (
                  {progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full bg-stone-900/10 dark:bg-stone-100/10 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-[#A32C24] dark:bg-[#C84B3C] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 font-num">
                <span>
                  {state.isMeditating ? `吐纳 +${derived.qiPerSecond}/秒` : "已暂停吐纳"}
                </span>
                {derived.nextRealm && (
                  <span>
                    下境：{derived.nextRealm.major} {derived.nextRealm.minor}
                  </span>
                )}
              </div>
            </div>

            {derived.canBreakthrough && (
              <button
                type="button"
                onClick={onOpenTribulation}
                className="w-full py-2.5 text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 transition-opacity"
              >
                {derived.requiresTribulation
                  ? `修为已满 · 立即冲击天劫（成率 ${derived.tribulationSuccessRate}%）`
                  : `修为已满 · 尝试破境（成率 ${derived.tribulationSuccessRate}%）`}
              </button>
            )}

            {/* Always-Visible Combat Overview: Attack, Mana, Defense, HP */}
            <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 pt-1">
              <div className="px-3 py-2 rounded-md bg-[#EFEAE0]/70 dark:bg-[#111214]/70 border border-stone-900/10 dark:border-stone-100/10">
                <dt className="text-[11px] text-stone-500 dark:text-stone-400">攻击力</dt>
                <dd className="font-num font-semibold text-sm mt-0.5 text-[#A32C24] dark:text-[#E06C5E]">
                  {derived.effectiveAttack}
                </dd>
              </div>
              <div className="px-3 py-2 rounded-md bg-[#EFEAE0]/70 dark:bg-[#111214]/70 border border-stone-900/10 dark:border-stone-100/10">
                <dt className="text-[11px] text-stone-500 dark:text-stone-400">法力</dt>
                <dd className="font-num font-semibold text-sm mt-0.5 text-[#2D5A4C] dark:text-[#6EC2A3]">
                  {derived.effectiveMana}
                </dd>
              </div>
              <div className="px-3 py-2 rounded-md bg-[#EFEAE0]/70 dark:bg-[#111214]/70 border border-stone-900/10 dark:border-stone-100/10">
                <dt className="text-[11px] text-stone-500 dark:text-stone-400">防御力</dt>
                <dd className="font-num font-semibold text-sm mt-0.5">{derived.effectiveDefense}</dd>
              </div>
              <div className="px-3 py-2 rounded-md bg-[#EFEAE0]/70 dark:bg-[#111214]/70 border border-stone-900/10 dark:border-stone-100/10">
                <dt className="text-[11px] text-stone-500 dark:text-stone-400">气血</dt>
                <dd className="font-num font-semibold text-sm mt-0.5">
                  {state.hp} / {derived.effectiveMaxHp}
                </dd>
              </div>
            </dl>

            {/* Mobile Expand/Collapse Details Toggle */}
            <div className="flex items-center justify-between lg:hidden pt-1">
              <span className="text-xs font-num text-[#2D5A4C] dark:text-[#6EC2A3] font-medium">
                灵石 {state.spiritStones} · 攻击 {derived.effectiveAttack} · 法力{" "}
                {derived.effectiveMana}
              </span>
              <button
                type="button"
                onClick={onToggleMobileStats}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs text-stone-600 dark:text-stone-300 border border-stone-900/15 dark:border-stone-100/15 rounded-md"
              >
                {mobileStatsExpanded ? (
                  <>
                    收起命盘
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    展开命盘
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>

            {/* Clean Typographic Attributes Table + Workspace Toolbar (collapsible on mobile, always open on desktop) */}
            <div className={`${mobileStatsExpanded ? "block" : "hidden"} lg:block space-y-4`}>
              <dl className="divide-y divide-stone-900/8 dark:divide-stone-100/8 text-xs border-t border-stone-900/10 dark:border-stone-100/10">
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">灵根命格</dt>
                  <dd className="font-medium">
                    {state.spiritRoot.name} ({state.spiritRoot.qiMultiplier}x)
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">攻击力 · 防御力</dt>
                  <dd className="font-num">
                    {derived.effectiveAttack} / {derived.effectiveDefense}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">法力上限</dt>
                  <dd className="font-num">{derived.effectiveMana}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">气血状态</dt>
                  <dd className="font-num">
                    {state.hp} / {derived.effectiveMaxHp}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">寿元流年</dt>
                  {derived.isInfiniteLifespan ? (
                    <dd className="font-num font-medium text-[#2D5A4C] dark:text-[#6EC2A3]">
                      {Math.floor(state.ageYears)} 岁 · 寿元无限
                    </dd>
                  ) : (
                    <dd className="font-num">
                      {Math.floor(state.ageYears)} / {state.maxLifespan} 年{" "}
                      <span className="text-[11px] text-stone-400">· 60秒/年</span>
                    </dd>
                  )}
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">灵石资产</dt>
                  <dd className="font-num font-semibold text-[#2D5A4C] dark:text-[#6EC2A3]">
                    {state.spiritStones} 枚
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">悟性 · 因果</dt>
                  <dd className="font-num">
                    {state.insight} ·{" "}
                    {state.karma >= 0 ? `+${state.karma}` : state.karma}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">奇经八脉</dt>
                  <dd className="font-num">{derived.meridianTotalLevels} / 80 重</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">护道法装</dt>
                  <dd className="font-num">{derived.equippedGearCount} / 4 件</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">丹道成率加成</dt>
                  <dd className="font-num text-[#2D5A4C] dark:text-[#6EC2A3]">
                    +{derived.alchemySuccessBonus}%
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">本命法宝</dt>
                  <dd>
                    {state.artifact.name}（{ARTIFACT_TIER_NAMES[state.artifact.tierIndex]}）
                  </dd>
                </div>
                {derived.activeFortuneValid && (
                  <div className="py-2.5 flex items-center justify-between">
                    <dt className="text-stone-500 dark:text-stone-400">当前卦象</dt>
                    <dd className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                      {derived.activeFortuneValid.title}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Workspace Toolbar: Theme & Sound */}
              <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap"
                >
                  {theme === "light" ? (
                    <>
                      <Moon className="w-3.5 h-3.5" />
                      玄墨夜色
                    </>
                  ) : (
                    <>
                      <Sun className="w-3.5 h-3.5" />
                      素笺宣纸
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleSound}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap"
                >
                  {soundEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      雅音开
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      静音
                    </>
                  )}
                </button>
              </div>

              {/* Compact Account & Auto-Sync Strip */}
              <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex items-center justify-between gap-2">
                <div className="min-w-0 text-xs text-stone-600 dark:text-stone-400 truncate">
                  <span className="inline-flex items-center gap-1.5 text-[#2D5A4C] dark:text-[#6EC2A3] font-medium">
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{username}</span>
                    <span className="text-[11px] font-normal text-stone-500 dark:text-stone-400">
                      · 自动同步
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenAccountModal}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-[11px] border border-stone-900/15 dark:border-stone-100/15 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5 whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-3 h-3" />
                  账号管理
                </button>
              </div>
            </div>
          </div>
        </aside>
  );
};
