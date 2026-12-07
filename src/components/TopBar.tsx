import React from "react";
import { Compass, Flame, Gem, Heart, Landmark, Moon, Pause, Play, Settings, Sun, Zap } from "lucide-react";
import type { ThemeMode } from "../types/game";

export type ActiveTab = "chronicle" | "treasures" | "alchemy" | "sect" | "companions" | "settings";

export const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "chronicle", label: "修行历练", mobileLabel: "历练", Icon: Compass },
  { id: "treasures", label: "灵宝灵宠", mobileLabel: "宝宠", Icon: Gem },
  { id: "alchemy", label: "丹器行囊", mobileLabel: "丹器", Icon: Flame },
  { id: "sect", label: "宗门大殿", mobileLabel: "宗门", Icon: Landmark },
  { id: "companions", label: "道友红颜", mobileLabel: "道友", Icon: Heart },
  { id: "settings", label: "设置", mobileLabel: "设置", Icon: Settings },
];

interface TopBarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  canBreakthrough: boolean;
  requiresTribulation: boolean;
  isMeditating: boolean;
  onToggleMeditate: () => void;
  onOpenTribulation: () => void;
}

// 顶栏三区：品牌 / 桌面导航 / 唯一主操作（渡劫破境或吐纳开关）。由 App.tsx 逐字抽出。
export const TopBar: React.FC<TopBarProps> = ({
  theme,
  onToggleTheme,
  activeTab,
  onSelectTab,
  canBreakthrough,
  requiresTribulation,
  isMeditating,
  onToggleMeditate,
  onOpenTribulation,
}) => {
  return (
      <header className="md:sticky md:top-0 z-30 bg-[#F6F2E9]/92 dark:bg-[#111214]/92 backdrop-blur-sm border-b border-stone-900/10 dark:border-stone-100/10">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Theme Icon + Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "light" ? "切换为玄墨夜色" : "切换为素笺宣纸"}
              title={theme === "light" ? "切换为玄墨夜色" : "切换为素笺宣纸"}
              className="p-2 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors"
            >
              {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <span className="font-calligraphy text-2xl tracking-wider whitespace-nowrap shrink-0">
              青云问道录
            </span>
          </div>

          {/* Zone 2: Desktop Single-Line Navigation Links (Hidden on mobile; mobile uses bottom thumb bar) */}
          <nav className="hidden md:flex items-center gap-6 lg:gap-7">
            {NAV_ITEMS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`py-1 text-sm whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? "border-[#A32C24] dark:border-[#C84B3C] text-stone-900 dark:text-stone-100 font-semibold"
                      : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {canBreakthrough ? (
              <button
                type="button"
                onClick={onOpenTribulation}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <Zap className="w-3.5 h-3.5" />
                {requiresTribulation ? "渡劫破境" : "突破境界"}
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleMeditate}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                {isMeditating ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    暂停吐纳
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    开启吐纳
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>
  );
};
