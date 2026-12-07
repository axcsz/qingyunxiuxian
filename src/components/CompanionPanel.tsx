import React, { useState } from "react";
import { ITEMS_CATALOG, REALM_STAGES } from "../data/cultivationData";
import { PlayerState } from "../types/game";
import { DerivedStats } from "../utils/gameCalculations";
import { compareItems } from "../utils/listSort";
import { herbGradeLabel } from "../utils/herbGrade";
import { Compass, Gift, Heart, MessageCircle, Swords } from "lucide-react";

interface CompanionPanelProps {
  state: PlayerState;
  derived: DerivedStats;
  /**
   * 第 9 步：登录态 token（App 传入 accountSession.token）。
   * 有则论道请求带 Authorization，后端按账号限流（每分钟 5 次）；
   * 无则只按 IP 限流（每分钟 20 次）。
   */
  sessionToken?: string | null;
  onSeekCompanion: () => string;
  onGiftCompanion: (companionId: string, itemId: string) => string;
  onSparCompanion: (companionId: string) => string;
  onCoCultivate: (companionId: string) => string;
  onQuickDiscuss: (companionId: string, topic: "dao" | "alchemy" | "rumor") => string;
  onUpdateCompanionChat: (
    companionId: string,
    playerText: string,
    replyText: string,
    mood: string,
    affinityDelta: number,
    insightGain: number
  ) => void;
}

export const CompanionPanel: React.FC<CompanionPanelProps> = ({
  state,
  derived,
  sessionToken,
  onSeekCompanion,
  onGiftCompanion,
  onSparCompanion,
  onCoCultivate,
  onQuickDiscuss,
  onUpdateCompanionChat,
}) => {
  // 道友名册按道友境界从低到高，再按好感从低到高（原为结识顺序）。
  const companionList = Object.values(state.companionProfiles ?? {}).sort((a, b) => {
    const ra = state.companions[a.id]?.realmIndex ?? 0;
    const rb = state.companions[b.id]?.realmIndex ?? 0;
    const fa = state.companions[a.id]?.affinity ?? 0;
    const fb = state.companions[b.id]?.affinity ?? 0;
    return ra - rb || fa - fb || a.name.localeCompare(b.name, "zh");
  });
  const [selectedId, setSelectedId] = useState(companionList[0]?.id ?? "su_qinxin");
  const [messageInput, setMessageInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const activeDef = (state.companionProfiles ?? {})[selectedId] ?? companionList[0];
  const activeRel = activeDef ? state.companions[activeDef.id] : undefined;
  const activeRealm = REALM_STAGES[activeRel?.realmIndex ?? 0] ?? REALM_STAGES[0];

  const giftableItems = Object.entries(state.inventory)
    .filter(([, count]) => count > 0)
    .map(([id]) => ITEMS_CATALOG[id])
    .filter(Boolean)
    .sort(compareItems);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageInput.trim();
    if (!trimmed || isSending || !activeDef) return;

    setIsSending(true);
    setStatusNotice(null);
    try {
      const resp = await fetch("/api/companion/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // 第 9 步：带登录态时后端按账号限流（每分钟 5 次）；不带则只按 IP 限流。
          ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
        },
        body: JSON.stringify({
          companionName: activeDef.name,
          companionTitle: activeDef.title,
          companionPersonality: activeDef.personality,
          affinity: activeRel?.affinity ?? 0,
          playerName: state.name,
          playerRealm: `${derived.currentRealm.major}${derived.currentRealm.minor}`,
          playerSect: derived.sect?.name ?? "江湖散修",
          userMessage: trimmed,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setStatusNotice(data.error || "传音玉简灵力不继，可使用上方快捷论道互动。");
      } else {
        onUpdateCompanionChat(
          activeDef.id,
          trimmed,
          data.reply,
          data.moodTag || "颔首",
          Number(data.affinityDelta ?? 2),
          Number(data.insightGain ?? 1)
        );
        setMessageInput("");
      }
    } catch {
      setStatusNotice("传音玉简未连通，可使用上方快捷论道互动。");
    } finally {
      setIsSending(false);
    }
  };

  if (!activeDef) {
    return (
      <div className="p-8 text-center bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          尚未结识任何道友，不妨外出历练或云游寻访。
        </p>
        <button
          type="button"
          onClick={() => setStatusNotice(onSeekCompanion())}
          className="px-4 py-2 text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md"
        >
          云游寻访道友 (35 灵石)
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Discovery Strip */}
      <div className="p-4 sm:p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold">
            江湖相逢 · 已结识 {companionList.length} 位道友
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            道友会随岁月与切磋共同破境成长，境界越高助阵加成越强；游历奇遇与刷怪亦可结识新人。
          </p>
        </div>
        <button
          type="button"
          disabled={state.spiritStones < 35}
          onClick={() => setStatusNotice(onSeekCompanion())}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 font-num"
        >
          <Compass className="w-3.5 h-3.5" />
          云游寻访道友 (35 灵石)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Clean Typographic Roster (no portrait boxes) */}
        <div className="lg:col-span-4 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg divide-y divide-stone-900/8 dark:divide-stone-100/8 max-h-[540px] overflow-y-auto ink-scroll">
          {companionList.map((comp) => {
            const rel = state.companions[comp.id];
            const compRealm = REALM_STAGES[rel?.realmIndex ?? 0] ?? REALM_STAGES[0];
            const isSelected = comp.id === activeDef.id;
            return (
              <button
                key={comp.id}
                type="button"
                onClick={() => {
                  setSelectedId(comp.id);
                  setStatusNotice(null);
                }}
                className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                  isSelected
                    ? "bg-[#EFEAE0] dark:bg-[#111214]"
                    : "hover:bg-stone-900/4 dark:hover:bg-stone-100/4"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 gap-2">
                  <span className="truncate">
                    {comp.sect} · {compRealm.major}
                    {compRealm.minor}
                  </span>
                  <span
                    className={`font-num shrink-0 ${
                      isSelected ? "text-[#A32C24] dark:text-[#E06C5E] font-semibold" : ""
                    }`}
                  >
                    羁绊 {rel?.affinity ?? 0}
                    {rel?.isDaoPartner ? " · 道侣" : ""}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-sm">
                    {comp.name}{" "}
                    <span className="text-xs font-normal text-stone-500">· {comp.title}</span>
                  </span>
                  <span className="text-[11px] text-[#2D5A4C] dark:text-[#6EC2A3] shrink-0">
                    {comp.buffName}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Direct Editorial Detail Panel (no leftover portrait box) */}
        <div className="lg:col-span-8 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg overflow-hidden">
          <div className="p-5 sm:p-6 space-y-4 border-b border-stone-900/10 dark:border-stone-100/10">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span>{activeDef.raceLabel ?? "人族"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeDef.pathLabel ?? "散修"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeDef.sect}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeRealm.major}
                    {activeRealm.minor}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>心境：{activeRel?.lastMood ?? "平和"}</span>
                </div>
                <h3 className="font-calligraphy text-3xl">
                  {activeDef.name}{" "}
                  <span className="text-sm font-serif-sc font-normal text-stone-500">
                    · {activeDef.title}
                  </span>
                </h3>
              </div>

              <div className="ink-seal px-2.5 py-1 text-xs font-num text-[#A32C24] dark:text-[#E06C5E] font-semibold shrink-0">
                羁绊 {activeRel?.affinity ?? 0}
                {activeRel?.isDaoPartner ? " · 生死道侣" : ""}
              </div>
            </div>

            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed max-w-prose">
              {activeDef.bio}
            </p>
            <div className="text-xs text-[#2D5A4C] dark:text-[#6EC2A3]">
              助阵大道 · {activeDef.buffName}：{activeDef.buffDescription}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStatusNotice(onSparCompanion(activeDef.id))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
              >
                <Swords className="w-3.5 h-3.5" />
                切磋共进
              </button>

              <button
                type="button"
                disabled={(activeRel?.affinity ?? 0) < 80}
                onClick={() => setStatusNotice(onCoCultivate(activeDef.id))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Heart className="w-3.5 h-3.5" />
                {(activeRel?.affinity ?? 0) >= 80 ? "并肩双修/悟道" : "羁绊 80 解锁同修"}
              </button>

              {giftableItems.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Gift className="w-3.5 h-3.5 text-stone-500" />
                  <select
                    aria-label="选择赠礼"
                    defaultValue=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setStatusNotice(onGiftCompanion(activeDef.id, e.target.value));
                      e.target.value = "";
                    }}
                    className="px-2.5 py-2 min-h-[38px] text-xs bg-transparent border border-stone-900/20 dark:border-stone-100/20 rounded-md"
                  >
                    <option value="" disabled>
                      赠予灵物…
                    </option>
                    {giftableItems.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                        className="bg-[#FAF7F0] dark:bg-[#191B1E]"
                      >
                        {item.name}
                        {item.category === "herb" ? `（${herbGradeLabel(item)}）` : ""} (余 {state.inventory[item.id]})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {statusNotice && (
            <div className="px-5 py-2.5 text-xs bg-[#EFEAE0] dark:bg-[#111214] border-b border-stone-900/10 dark:border-stone-100/10">
              {statusNotice}
            </div>
          )}

          {/* Quick Local Topics + Optional Transmission */}
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5" />
                论道交互记录
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStatusNotice(onQuickDiscuss(activeDef.id, "dao"))}
                  className="px-2.5 py-1 border border-stone-900/15 dark:border-stone-100/15 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5 text-stone-700 dark:text-stone-300"
                >
                  请教心法
                </button>
                <button
                  type="button"
                  onClick={() => setStatusNotice(onQuickDiscuss(activeDef.id, "alchemy"))}
                  className="px-2.5 py-1 border border-stone-900/15 dark:border-stone-100/15 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5 text-stone-700 dark:text-stone-300"
                >
                  共研丹器
                </button>
                <button
                  type="button"
                  onClick={() => setStatusNotice(onQuickDiscuss(activeDef.id, "rumor"))}
                  className="px-2.5 py-1 border border-stone-900/15 dark:border-stone-100/15 rounded-sm hover:bg-stone-900/5 dark:hover:bg-stone-100/5 text-stone-700 dark:text-stone-300"
                >
                  打听秘闻
                </button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto ink-scroll space-y-3 pr-1">
              {(activeRel?.history ?? []).map((entry, idx) => (
                <div
                  key={idx}
                  className={`text-xs leading-relaxed p-3 rounded-md ${
                    entry.role === "player"
                      ? "bg-stone-900/5 dark:bg-stone-100/5 ml-8"
                      : "bg-[#EFEAE0] dark:bg-[#111214] mr-8"
                  }`}
                >
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                    {entry.role === "player" ? state.name : activeDef.name}
                  </div>
                  <p>{entry.text}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-2">
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                maxLength={120}
                placeholder={`向${activeDef.name}传音问候…`}
                className="flex-1 px-3.5 py-2 min-h-[38px] text-xs bg-transparent border border-stone-900/20 dark:border-stone-100/20 rounded-md focus:outline-none focus:border-[#A32C24] dark:focus:border-[#C84B3C]"
              />
              <button
                type="submit"
                disabled={isSending || !messageInput.trim()}
                className="px-4 py-2 min-h-[38px] text-xs font-medium bg-stone-900 dark:bg-stone-100 text-stone-50 dark:text-stone-900 rounded-md hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
              >
                {isSending ? "传音中…" : "飞剑传书"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
