import React from "react";
import { REALM_STAGES } from "../../data/cultivationData";
import { PlayerState } from "../../types/game";
import { X } from "lucide-react";

interface RealmAtlasModalProps {
  state: PlayerState;
  onClose: () => void;
}

// 境界图谱弹窗。第 8 步：长生阈值统一为 index >= 51（仅真仙圆满），与 gameCalculations.ts 一致。
export const RealmAtlasModal: React.FC<RealmAtlasModalProps> = ({ state, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-[#F6F2E9] dark:bg-[#191B1E] border border-stone-900/20 dark:border-stone-100/20 rounded-lg overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-stone-900/10 dark:border-stone-100/10 flex items-center justify-between">
          <div>
            <h3 className="font-calligraphy text-2xl">仙途境界图谱</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              共 {REALM_STAGES.length} 重修行阶位，由炼气一层至真仙登仙，步步渡劫成道
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 rounded-md"
            aria-label="关闭图谱"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto ink-scroll divide-y divide-stone-900/10 dark:divide-stone-100/10">
          {REALM_STAGES.map((stage) => {
            const isCurrent = stage.index === state.realmIndex;
            const isPassed = stage.index < state.realmIndex;
            return (
              <div
                key={stage.index}
                className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  isCurrent ? "text-[#A32C24] dark:text-[#E06C5E] font-medium" : ""
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-num text-stone-400 w-6">
                    {String(stage.index + 1).padStart(2, "0")}
                  </span>
                  <span className="text-sm font-semibold">
                    {stage.major} · {stage.minor}
                  </span>
                  {isCurrent && (
                    <span className="text-[11px] ink-seal px-1.5 py-0.5">当前境界</span>
                  )}
                  {isPassed && (
                    <span className="text-[11px] text-[#2D5A4C] dark:text-[#6EC2A3]">已证</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-num text-stone-600 dark:text-stone-400 pl-8 sm:pl-0">
                  <span>破境需 {stage.requiredCultivation} 修为</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {stage.index >= 51 ? "寿元无限" : `延寿 +${stage.lifespanGain} 年`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {stage.thunderCount > 0 ? `${stage.thunderCount} 道天雷` : "聚气破境（无天雷）"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
