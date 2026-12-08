import React, { useState } from "react";
import { SECT_CATALOG, SECT_RANKS } from "../data/cultivationData";
import { PlayerState } from "../types/game";
import { compareTechniques } from "../utils/listSort";
import { Award, BookOpen, Compass, Shield } from "lucide-react";

interface SectPanelProps {
  state: PlayerState;
  // 审计 4-中-12：拜入/辞别返回明确成功/失败结果，面板据结果显示文案
  //（旧实现返回 void，操作后无任何反馈）。
  onJoinSect: (sectId: string) => { success: boolean; message: string };
  onLeaveSect: () => { success: boolean; message: string };
  onSectTask: () => string;
  onPromoteSectRank: () => string;
  onLearnTechnique: (techId: string) => string;
}

type SectFilter = "all" | "orthodox" | "craft" | "mystic";

export const SectPanel: React.FC<SectPanelProps> = ({
  state,
  onJoinSect,
  onLeaveSect,
  onSectTask,
  onPromoteSectRank,
  onLearnTechnique,
}) => {
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<SectFilter>("all");
  const currentSect = state.sectId ? SECT_CATALOG.find((s) => s.id === state.sectId) : null;
  const currentRankName = SECT_RANKS[state.sectRankIndex] ?? SECT_RANKS[0];
  const nextRankCost = (state.sectRankIndex + 1) * 120;

  const filteredSects = SECT_CATALOG.filter((s) => {
    if (filter === "all") return true;
    if (filter === "orthodox") return s.alignment === "正道" || s.alignment === "禅武" || s.alignment === "符道";
    if (filter === "craft") return s.alignment === "丹道" || s.alignment === "天机" || s.alignment === "隐修";
    return s.alignment === "魔道" || s.alignment === "妖道";
  });

  if (!currentSect) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-stone-900/10 dark:border-stone-100/10">
          <div>
            <h2 className="text-lg font-semibold">仙门大选 · 拜入宗门</h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
              诸天八大仙门各有所长，拜入宗门可得护山灵脉加成、镇宗秘典与师门庇护。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFEAE0] dark:bg-[#191B1E] rounded-md border border-stone-900/10 dark:border-stone-100/10 shrink-0">
            {[
              { id: "all" as const, label: `全部 (${SECT_CATALOG.length})` },
              { id: "orthodox" as const, label: "剑禅符道" },
              { id: "craft" as const, label: "丹阵琴修" },
              { id: "mystic" as const, label: "妖魔秘门" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 min-h-[32px] text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? "bg-[#FAF7F0] dark:bg-[#111214] text-stone-900 dark:text-stone-100 shadow-xs"
                    : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSects.map((sect) => (
            <div
              key={sect.id}
              className="p-5 sm:p-6 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span>{sect.alignment}宗门</span>
                  {sect.specialty && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#A32C24] dark:text-[#E06C5E] font-medium">
                        {sect.specialty}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>藏经 {sect.techniques.length} 卷</span>
                </div>
                <h3 className="font-calligraphy text-2xl">{sect.name}</h3>
                <p className="text-xs italic text-stone-600 dark:text-stone-400">「{sect.motto}」</p>
                <div className="pt-1 text-xs text-[#2D5A4C] dark:text-[#6EC2A3]">
                  宗门加护：{sect.bonusText}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setNotice(onJoinSect(sect.id).message)}
                className="w-full py-2.5 min-h-[40px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 transition-opacity"
              >
                拜入{sect.name}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Sect Banner */}
      <div className="p-6 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <span>{currentSect.alignment}</span>
            <span aria-hidden="true">·</span>
            <span>身份：{currentRankName}</span>
            <span aria-hidden="true">·</span>
            <span>
              宗门贡献 <span className="font-num">{state.sectContribution}</span>
            </span>
          </div>
          <h2 className="font-calligraphy text-3xl">{currentSect.name}</h2>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            「{currentSect.motto}」 · {currentSect.bonusText}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setNotice(onSectTask())}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 whitespace-nowrap"
          >
            <Compass className="w-3.5 h-3.5" />
            接取宗门庶务 (+贡献/灵石)
          </button>

          {state.sectRankIndex < SECT_RANKS.length - 1 && (
            <button
              type="button"
              disabled={state.sectContribution < nextRankCost}
              onClick={() => setNotice(onPromoteSectRank())}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Award className="w-3.5 h-3.5" />
              <span>晋升职位</span>
              <span className="font-num">({nextRankCost} 贡献)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setNotice(onLeaveSect().message)}
            className="px-3.5 py-2 min-h-[40px] text-xs text-stone-500 hover:text-[#A32C24] dark:hover:text-[#E06C5E] transition-colors whitespace-nowrap"
          >
            辞别宗门
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md">
          {notice}
        </div>
      )}

      {/* Sect Techniques */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <BookOpen className="w-4 h-4" />
          藏经阁 · 宗门秘典
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...currentSect.techniques].sort(compareTechniques).map((tech) => {
            const learned = state.learnedTechniques.includes(tech.id);
            const canLearn = !learned && state.sectContribution >= tech.costContribution;
            return (
              <div
                key={tech.id}
                className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col justify-between space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                    <span>镇宗功法</span>
                    <span>
                      {learned ? (
                        "已参悟圆满"
                      ) : (
                        <>
                          需贡献 <span className="font-num">{tech.costContribution}</span>
                        </>
                      )}
                    </span>
                  </div>
                  <h4 className="text-base font-semibold">{tech.name}</h4>
                  <p className="text-xs text-stone-600 dark:text-stone-400">{tech.description}</p>
                  <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3] pt-1">
                    吐纳倍率 <span className="font-num">+{Math.round(tech.qiMultiplierAdd * 100)}%</span>{" "}
                    · 战力 <span className="font-num">+{tech.attackAdd}</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={learned || !canLearn}
                  onClick={() => setNotice(onLearnTechnique(tech.id))}
                  className="w-full py-2.5 min-h-[40px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5" />
                  {learned ? "已修习" : "兑换参悟"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
