import React, { useEffect, useRef, useState } from "react";
import { ITEMS_CATALOG, THUNDER_NAMES } from "../data/cultivationData";
import { PlayerState } from "../types/game";
import { DerivedStats } from "../utils/gameCalculations";
import { pillGradeLabel } from "../utils/pillGrade";
import { inkAudio } from "../utils/sound";
import { ShieldAlert, Sparkles, X, Zap } from "lucide-react";

interface TribulationModalProps {
  state: PlayerState;
  derived: DerivedStats;
  onClose: () => void;
  onToggleArmPill: () => void;
  onAttemptBreakthrough: () => { success: boolean; message: string };
}

export const TribulationModal: React.FC<TribulationModalProps> = ({
  state,
  derived,
  onClose,
  onToggleArmPill,
  onAttemptBreakthrough,
}) => {
  const [phase, setPhase] = useState<"ready" | "striking" | "result">("ready");
  const [currentWave, setCurrentWave] = useState(0);
  const [strikeLogs, setStrikeLogs] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<{ success: boolean; message: string } | null>(null);
  const timersRef = useRef<number[]>([]);

  const totalWaves = derived.currentRealm.thunderCount;
  const requiresTribulation = derived.requiresTribulation;

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const wardPillsCount = Object.values(ITEMS_CATALOG).reduce(
    (sum, item) => sum + (item.tribulationBoost ? state.inventory[item.id] ?? 0 : 0),
    0
  );
  const bestPill = derived.bestTribulationPill;
  // 备服丹按“品阶·品质”显示；极品丹追加丹纹（如“9品·极品·九纹”）。
  const bestPillItem = bestPill ? ITEMS_CATALOG[bestPill.itemId] : undefined;
  const bestPillLabel =
    bestPill && bestPillItem
      ? pillGradeLabel(bestPillItem, bestPill.quality)
      : bestPill?.quality ?? "";

  const getTribulationTierTitle = () => {
    if (!requiresTribulation) {
      return derived.nextRealm && derived.nextRealm.tier > derived.currentRealm.tier
        ? "筑基凝道 · 冲关破境"
        : "引气冲关 · 境界突破";
    }
    if (totalWaves === 9) return "九霄九重神雷劫";
    if (totalWaves === 6) return "六九中天雷劫";
    return "三九小天雷劫";
  };

  const handleStartTribulation = () => {
    if (phase === "striking") return;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];

    setPhase("striking");
    setCurrentWave(0);
    setStrikeLogs([]);

    if (!requiresTribulation) {
      inkAudio.playChime(523.25, 0.2, 0.045);
      setStrikeLogs(["灵气运转大小周天，正凝聚修为冲击境界壁垒…"]);
      const finishTimer = window.setTimeout(() => {
        const res = onAttemptBreakthrough();
        inkAudio.playChime(res.success ? 783.99 : 220, 0.25, 0.055);
        setOutcome(res);
        setPhase("result");
      }, 480);
      timersRef.current.push(finishTimer);
      return;
    }

    const stepMs = totalWaves === 9 ? 430 : 480;

    for (let i = 1; i <= totalWaves; i++) {
      const t = window.setTimeout(() => {
        setCurrentWave(i);
        const thunderName = THUNDER_NAMES[i - 1] ?? `第${i}重天雷`;
        const freq = 190 + i * 28;
        inkAudio.playChime(freq, 0.2, 0.055);
        setStrikeLogs((prev) => [
          `${thunderName}劈落！${
            i === totalWaves
              ? "最后一道劫雷携万钧之势直贯紫府，生死成败在此一搏！"
              : "法宝与灵宝齐鸣卸去余劲，道心稳固未散。"
          }`,
          ...prev,
        ]);

        if (i === totalWaves) {
          const finishTimer = window.setTimeout(() => {
            const res = onAttemptBreakthrough();
            inkAudio.playThunder(res.success);
            setOutcome(res);
            setPhase("result");
          }, 520);
          timersRef.current.push(finishTimer);
        }
      }, (i - 1) * stepMs);
      timersRef.current.push(t);
    }
  };

  if (!derived.nextRealm) return null;

  // 第 8 步：长生阈值统一为 index >= 51（仅真仙圆满），与 gameCalculations.ts 一致。
  const nextGrantsInfinite = derived.nextRealm.index >= 51;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/20 dark:border-stone-100/20 rounded-lg overflow-hidden shadow-2xl max-h-[90vh] overflow-y-auto ink-scroll">
        {/* Clean Xuan-paper tribulation / breakthrough header */}
        <div className="p-6 pb-4 bg-[#EFEAE0]/60 dark:bg-[#111214]/60 border-b border-stone-900/10 dark:border-stone-100/10 flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-400 font-num">
              <span className="text-[#A32C24] dark:text-[#E06C5E] font-semibold">
                {requiresTribulation ? "九霄天劫" : "破境冲关"}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {derived.currentRealm.major} {derived.currentRealm.minor} →{" "}
                {derived.nextRealm.major} {derived.nextRealm.minor}
              </span>
              <span aria-hidden="true">·</span>
              <span>{requiresTribulation ? `共 ${totalWaves} 道天雷` : "无需渡劫（聚气突破）"}</span>
            </div>
            <h2 className="font-calligraphy text-3xl tracking-wide">
              {getTribulationTierTitle()}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase === "striking"}
            aria-label={requiresTribulation ? "关闭渡劫台" : "关闭破境台"}
            className="p-2 rounded-md text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {phase === "ready" && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Breakdown */}
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                    {requiresTribulation ? "天劫成率推演" : "破境成率推演"}
                  </h3>
                  <div className="divide-y divide-stone-900/10 dark:divide-stone-100/10 border border-stone-900/10 dark:border-stone-100/10 rounded-md">
                    {[...derived.tribulationBreakdown]
                      .sort((a, b) => a.value - b.value)
                      .map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between px-3.5 py-2 text-xs"
                      >
                        <span className="text-stone-600 dark:text-stone-400">{item.label}</span>
                        <span
                          className={`font-num font-medium ${
                            item.value >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-[#A32C24] dark:text-[#E06C5E]"
                          }`}
                        >
                          {item.value >= 0 ? `+${item.value}%` : `${item.value}%`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Summary & Pill Preparation */}
                <div className="flex flex-col justify-between space-y-4">
                  <div className="p-4 bg-[#EFEAE0] dark:bg-[#111214] border border-stone-900/10 dark:border-stone-100/10 rounded-md">
                    <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                      <span>当前破境成率</span>
                      <span className="font-num">
                        {requiresTribulation ? `${totalWaves} 重雷劫` : "聚气冲关"}
                      </span>
                    </div>
                    <div className="font-num text-3xl font-bold mt-1 text-[#A32C24] dark:text-[#E06C5E]">
                      {derived.tribulationSuccessRate}%
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-2 leading-relaxed">
                      {requiresTribulation
                        ? `须连抗 ${totalWaves} 道天雷而不灭！${
                            nextGrantsInfinite
                              ? "破境成则证得真仙果位，寿元无限！"
                              : `破境成则寿元 +${derived.nextRealm.lifespanGain} 年；`
                          }若遭反噬，则损折气血并耗去三成当前修为。`
                        : `炼气与筑基境界无需引动天劫；成则踏入新境且寿元 +${derived.nextRealm.lifespanGain} 年，若冲关失利则散去三成修为与半数气血。`}
                    </p>
                  </div>

                  {wardPillsCount > 0 && bestPill ? (
                    <button
                      type="button"
                      onClick={onToggleArmPill}
                      className={`w-full px-4 py-2.5 text-xs font-medium border rounded-md transition-colors text-left flex items-center justify-between gap-2 ${
                        state.tribulationPillArmed
                          ? "border-[#2D5A4C] bg-[#2D5A4C]/10 text-[#2D5A4C] dark:border-[#4D8C75] dark:text-[#6EC2A3]"
                          : "border-stone-900/20 dark:border-stone-100/20 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                      }`}
                    >
                      <span>
                        {state.tribulationPillArmed
                          ? `已含服护道丹：${bestPill.name}（${bestPillLabel} · ${
                              bestPill.isMatchedTier ? "本境契合" : "跨阶衰减"
                            } +${bestPill.boost}%）`
                          : `备服护道丹：${bestPill.name}（${bestPillLabel} · 共余 ${wardPillsCount} 枚辅助丹药）`}
                      </span>
                      <span className="shrink-0">
                        {state.tribulationPillArmed ? "已开启" : "点击启用"}
                      </span>
                    </button>
                  ) : (
                    <div className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>
                        行囊暂无破境辅助丹药，可先往丹鼎炼制【{derived.nextRealm.major}】对应丹药。
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-stone-900/10 dark:border-stone-100/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                >
                  暂缓闭关
                </button>
                <button
                  type="button"
                  onClick={handleStartTribulation}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {requiresTribulation ? `引 ${totalWaves} 道天雷 · 强行渡劫` : "运转周天 · 尝试突破"}
                </button>
              </div>
            </>
          )}

          {phase === "striking" && (
            <div className="py-4 space-y-5">
              <div className="flex items-center justify-between">
                <div className="font-calligraphy text-2xl sm:text-3xl text-[#A32C24] dark:text-[#E06C5E]">
                  {requiresTribulation
                    ? THUNDER_NAMES[Math.max(0, currentWave - 1)] ?? "雷劫汇聚中…"
                    : "周天运转 · 冲关破壁"}
                </div>
                {requiresTribulation && (
                  <span className="font-num text-xs text-stone-500 dark:text-stone-400">
                    已承受 {currentWave} / {totalWaves} 道
                  </span>
                )}
              </div>

              {/* Individual Lightning Bolt Grid (only for tribulation realms) */}
              {requiresTribulation && (
                <div
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${totalWaves}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: totalWaves }).map((_, idx) => {
                    const struck = idx < currentWave;
                    return (
                      <div
                        key={idx}
                        className={`h-2.5 rounded-xs transition-all duration-200 ${
                          struck
                            ? "bg-[#A32C24] dark:bg-[#E06C5E]"
                            : "bg-stone-900/15 dark:bg-stone-100/15"
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              <div className="max-h-44 overflow-y-auto ink-scroll space-y-2 pr-1">
                {strikeLogs.map((log, idx) => (
                  <p
                    key={idx}
                    className={`text-xs leading-relaxed p-2.5 rounded-md border ${
                      idx === 0
                        ? "bg-[#EFEAE0] dark:bg-[#111214] border-[#A32C24]/30 text-stone-900 dark:text-stone-100"
                        : "border-stone-900/10 dark:border-stone-100/10 text-stone-500 dark:text-stone-400"
                    }`}
                  >
                    {log}
                  </p>
                ))}
              </div>
            </div>
          )}

          {phase === "result" && outcome && (
            <div className="space-y-5">
              <div className="p-5 bg-[#EFEAE0] dark:bg-[#111214] border border-stone-900/10 dark:border-stone-100/10 rounded-md space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="w-4 h-4 text-[#A32C24] dark:text-[#E06C5E]" />
                  <span>
                    {requiresTribulation
                      ? outcome.success
                        ? `连抗 ${totalWaves} 道天雷 · 破境飞升`
                        : `未能扛过第 ${totalWaves} 重雷劫 · 道心受挫`
                      : outcome.success
                      ? "冲关圆满 · 破境成功"
                      : "灵气散逸 · 冲关失利"}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                  {outcome.message}
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-medium bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-md hover:opacity-90"
                >
                  收功返观
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
