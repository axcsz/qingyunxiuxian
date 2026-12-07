import React, { useState } from "react";
import {
  CULTIVATION_PATHS,
  generateRandomDaoName,
  RACE_CATALOG,
  rollSpiritRoot,
} from "../data/cultivationData";
import { AccountSession, CultivationPathId, RaceId, SpiritRoot, ThemeMode } from "../types/game";
import { inkAudio } from "../utils/sound";
import { Dices, LogOut, Moon, RefreshCw, Sun, UserCheck } from "lucide-react";

interface DestinyAwakeningProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBeginJourney: (
    name: string,
    root: SpiritRoot,
    drawsLeft: number,
    race: RaceId,
    cultivationPath: CultivationPathId
  ) => void;
  accountSession: AccountSession;
  onLogout: () => Promise<void>;
}

const RARITY_COLORS: Record<string, string> = {
  凡品: "text-stone-600 dark:text-stone-400",
  灵品: "text-emerald-700 dark:text-emerald-400",
  宝品: "text-sky-700 dark:text-sky-400",
  地品: "text-amber-700 dark:text-amber-400",
  天品: "text-[#A32C24] dark:text-[#E06C5E]",
};

export const DestinyAwakening: React.FC<DestinyAwakeningProps> = ({
  theme,
  onToggleTheme,
  onBeginJourney,
  accountSession,
  onLogout,
}) => {
  const [daoName, setDaoName] = useState(() => generateRandomDaoName());
  const [selectedRace, setSelectedRace] = useState<RaceId>("human");
  const [selectedPath, setSelectedPath] = useState<CultivationPathId>("sword");
  const [drawnRoot, setDrawnRoot] = useState<SpiritRoot | null>(() => rollSpiritRoot());
  const [drawsLeft, setDrawsLeft] = useState(3);
  const [isSpinning, setIsSpinning] = useState(false);

  const activeRace = RACE_CATALOG.find((r) => r.id === selectedRace) ?? RACE_CATALOG[0];
  const activePath =
    CULTIVATION_PATHS.find((p) => p.id === selectedPath) ?? CULTIVATION_PATHS[0];

  const handleRandomName = () => {
    inkAudio.playChime(523.25, 0.14, 0.04);
    setDaoName(generateRandomDaoName());
  };

  const handleDrawRoot = () => {
    if (drawsLeft <= 0 || isSpinning) return;
    setIsSpinning(true);
    inkAudio.playChime(587.33, 0.25);
    setTimeout(() => {
      const next = rollSpiritRoot();
      setDrawnRoot(next);
      setDrawsLeft((prev) => prev - 1);
      setIsSpinning(false);
      if (next.rarity === "天品" || next.rarity === "地品") {
        inkAudio.playPentatonicAscend();
      }
    }, 260);
  };

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 sm:px-6 py-6 md:px-12 lg:px-16 max-w-6xl mx-auto">
      {/* Top 3-Zone Editorial Bar */}
      <header className="flex items-center justify-between gap-4 pb-5 border-b border-stone-900/10 dark:border-stone-100/10">
        <span className="font-calligraphy text-2xl tracking-wider whitespace-nowrap shrink-0">
          青云问道录
        </span>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#2D5A4C] dark:text-[#6EC2A3] whitespace-nowrap shrink-0">
            <UserCheck className="w-3.5 h-3.5" />
            <span>{accountSession.username}</span>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            退出账号
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap shrink-0"
          >
            {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {theme === "light" ? "玄墨夜色" : "素笺宣纸"}
          </button>
        </div>
      </header>

      {/* Main Typographic Masthead + Two-Column Creation Desk */}
      <main className="my-6 space-y-6">
        {/* Clean Editorial Masthead (no image slot placeholder) */}
        <section className="pb-5 border-b border-stone-900/10 dark:border-stone-100/10 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span>五十二重境</span>
              <span aria-hidden="true">·</span>
              <span>人妖魔三族</span>
              <span aria-hidden="true">·</span>
              <span>六大修道流派</span>
              <span aria-hidden="true">·</span>
              <span>九霄雷劫 · 镇魔古塔 · 奇经八脉</span>
            </div>
            <h1 className="font-calligraphy text-3xl sm:text-4xl tracking-wide text-balance">
              一纸素笺问长生，半砚浓墨入太虚
            </h1>
          </div>
          <div className="ink-seal px-3 py-1.5 text-sm font-calligraphy text-[#A32C24] dark:text-[#E06C5E] tracking-widest self-start md:self-auto shrink-0">
            青云问仙
          </div>
        </section>

        {/* Balanced 2-Column Setup Desk */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Dao Name + Race + Cultivation Path */}
          <div className="lg:col-span-7 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              {/* Dao Name */}
              <div>
                <label
                  htmlFor="dao-name-input"
                  className="block text-xs text-stone-600 dark:text-stone-400 mb-1.5"
                >
                  你的道号
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="dao-name-input"
                    type="text"
                    maxLength={12}
                    value={daoName}
                    onChange={(e) => setDaoName(e.target.value)}
                    placeholder="请输入你的修仙道号"
                    className="flex-1 px-4 py-2 min-h-[42px] text-sm bg-transparent border border-stone-900/20 dark:border-stone-100/20 rounded-md focus:outline-none focus:border-[#A32C24] dark:focus:border-[#C84B3C]"
                  />
                  <button
                    type="button"
                    onClick={handleRandomName}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Dices className="w-4 h-4" />
                    随机道号
                  </button>
                </div>
              </div>

              {/* Race Selector */}
              <div className="space-y-2 pt-1 border-t border-stone-900/8 dark:border-stone-100/8">
                <div className="flex items-center justify-between text-xs pt-2">
                  <span className="text-stone-600 dark:text-stone-400">出身种族</span>
                  <span className="text-[#2D5A4C] dark:text-[#6EC2A3] font-medium">
                    {activeRace.tagline}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {RACE_CATALOG.map((race) => {
                    const active = selectedRace === race.id;
                    return (
                      <button
                        key={race.id}
                        type="button"
                        onClick={() => {
                          inkAudio.playChime(440, 0.1, 0.03);
                          setSelectedRace(race.id);
                        }}
                        className={`py-2.5 px-3 min-h-[40px] rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? "bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 border-transparent"
                            : "border-stone-900/15 dark:border-stone-100/15 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                        }`}
                      >
                        {race.name}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {activeRace.description}
                </p>
              </div>

              {/* Cultivation Path Selector */}
              <div className="space-y-2 pt-1 border-t border-stone-900/8 dark:border-stone-100/8">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2">
                  <span className="text-stone-600 dark:text-stone-400">专修流派</span>
                  <span className="text-stone-500 dark:text-stone-400">
                    初始本命：{activePath.artifactName} · {activePath.artifactType}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {CULTIVATION_PATHS.map((path) => {
                    const active = selectedPath === path.id;
                    return (
                      <button
                        key={path.id}
                        type="button"
                        onClick={() => {
                          inkAudio.playChime(493.88, 0.1, 0.03);
                          setSelectedPath(path.id);
                        }}
                        className={`py-2.5 px-2 min-h-[40px] rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? "bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 border-transparent"
                            : "border-stone-900/15 dark:border-stone-100/15 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                        }`}
                      >
                        {path.name}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {activePath.title}：{activePath.description}
                </p>
              </div>
            </div>
          </div>

          {/* Right: Spirit Root Ceremony & Launch */}
          <div className="lg:col-span-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-stone-900/10 dark:border-stone-100/10">
                <h2 className="text-base font-semibold tracking-wide">测灵台 · 觉醒命格</h2>
                <span className="text-xs text-stone-500 dark:text-stone-400 font-num">
                  剩余机缘 {drawsLeft} 次
                </span>
              </div>

              {drawnRoot && (
                <div
                  className={`space-y-4 transition-opacity duration-200 ${
                    isSpinning ? "opacity-40" : "opacity-100"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs mb-1">
                        <span className={`font-semibold ${RARITY_COLORS[drawnRoot.rarity]}`}>
                          {drawnRoot.rarity}灵根
                        </span>
                        <span aria-hidden="true" className="text-stone-400">
                          ·
                        </span>
                        <span className="text-stone-600 dark:text-stone-400">
                          {drawnRoot.elements.join(" / ")}
                        </span>
                      </div>
                      <h3 className="font-calligraphy text-3xl tracking-wide">{drawnRoot.name}</h3>
                    </div>

                    <div className="ink-seal px-2.5 py-1 text-xs font-semibold text-[#A32C24] dark:text-[#E06C5E] shrink-0">
                      {drawnRoot.rarity}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300">
                    {drawnRoot.description}
                  </p>

                  <dl className="grid grid-cols-3 gap-4 pt-3 border-t border-stone-900/10 dark:border-stone-100/10 text-xs">
                    <div>
                      <dt className="text-stone-500 dark:text-stone-400">吐纳倍率</dt>
                      <dd className="font-num font-semibold text-base mt-0.5">
                        {drawnRoot.qiMultiplier.toFixed(2)}x
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500 dark:text-stone-400">渡劫加成</dt>
                      <dd className="font-num font-semibold text-base mt-0.5">
                        +{drawnRoot.tribulationBonus}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500 dark:text-stone-400">天生悟性</dt>
                      <dd className="font-num font-semibold text-base mt-0.5">
                        +{drawnRoot.insightBonus}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2 border-t border-stone-900/10 dark:border-stone-100/10">
              <button
                type="button"
                onClick={handleDrawRoot}
                disabled={drawsLeft <= 0 || isSpinning}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSpinning ? "animate-spin" : ""}`} />
                重测灵根（余 {drawsLeft} 次）
              </button>

              <button
                type="button"
                onClick={() =>
                  drawnRoot &&
                  onBeginJourney(daoName, drawnRoot, drawsLeft, selectedRace, selectedPath)
                }
                className="w-full px-6 py-3 min-h-[44px] text-sm font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                落笔成道 · 踏入仙途
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer className="pt-4 border-t border-stone-900/10 dark:border-stone-100/10 text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-between gap-2">
        <span>账号进度专属存入云端（D1 + KV）</span>
        <span>素笺 / 玄墨双境切换</span>
      </footer>
    </div>
  );
};
