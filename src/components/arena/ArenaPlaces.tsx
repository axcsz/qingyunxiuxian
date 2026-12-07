import React, { useMemo, useState } from "react";
import { PLACES_CATALOG, REALM_STAGES, regionUnlocked } from "../../data/cultivationData";
import { PlayerState } from "../../types/game";
import type { DerivedStats } from "../../utils/gameCalculations";
import {
  encountersForRegion,
  monstersForPlace,
  monstersForRegion,
  placeRealmLabel,
  placeUnlocked,
  placesByRegion,
  splitListField,
} from "../../utils/placeAtlas";
import { tierLabel } from "../../utils/tierLabel";
import { Compass, Lock, MapPin, Swords } from "lucide-react";

interface ArenaPlacesProps {
  state: PlayerState;
  derived: DerivedStats;
  onChangeRegion: (region: string) => void;
  /** 选定某只妖兽并跳到“山野刷怪”页（由 ChronicleArena 切子页 + 选怪）。 */
  onJumpToHunt: (monsterId: string) => void;
}

function realmLabelForIndex(index: number): string {
  const stage = REALM_STAGES[index];
  return stage ? `${stage.major}${stage.minor}` : "炼气期一层";
}

// 山海图志 · 64 处地名：按地界分组、组内从低到高，点地名看记载与关联。
// 只做展示与跳转：不新增奖励、掉落、经济与境界公式；灵气倍率与危险评级
// 均为图志记载，不影响打坐、突破与掉落。
export const ArenaPlaces: React.FC<ArenaPlacesProps> = ({
  state,
  derived,
  onChangeRegion,
  onJumpToHunt,
}) => {
  const tier = derived.currentRealm.tier;
  const groups = useMemo(() => placesByRegion(tier), [tier]);
  const totalPlaces = PLACES_CATALOG.length;

  // 默认选中当前地界第一处可查阅的地名；当前地界无可查阅的，取全表第一处可查阅的。
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(() => {
    const currentGroup = groups.find((g) => g.region === state.currentRegion);
    const firstInCurrent = currentGroup?.places.find((p) =>
      placeUnlocked(p, tier, state.realmIndex)
    );
    if (firstInCurrent) return firstInCurrent.id;
    const firstUnlocked = groups
      .flatMap((g) => g.places)
      .find((p) => placeUnlocked(p, tier, state.realmIndex));
    return firstUnlocked?.id ?? groups[0]?.places[0]?.id ?? "";
  });
  const selectedPlace =
    PLACES_CATALOG.find((p) => p.id === selectedPlaceId) ?? null;
  const selectedUnlocked = selectedPlace
    ? placeUnlocked(selectedPlace, tier, state.realmIndex)
    : false;

  const selectedMonsters = useMemo(
    () => (selectedPlace ? monstersForPlace(selectedPlace) : { matched: [], unmatched: [] }),
    [selectedPlace]
  );
  const selectedRegionEncounters = useMemo(
    () => (selectedPlace ? encountersForRegion(selectedPlace.region) : []),
    [selectedPlace]
  );
  const selectedRegionMonsters = useMemo(
    () => (selectedPlace ? monstersForRegion(selectedPlace.region) : []),
    [selectedPlace]
  );
  const selectedMaterials = selectedPlace ? splitListField(selectedPlace.materials) : [];
  const selectedLearnables = selectedPlace ? splitListField(selectedPlace.learnables) : [];

  return (
    <div className="bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-900/10 dark:border-stone-100/10 pb-4">
        <div>
          <h3 className="text-base font-semibold">山海图志 · 地名总览</h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            共 <span className="font-num">{totalPlaces}</span> 处地名，按地界分组、组内从低到高。
            点一处地名，看它的记载、妖兽与同地界奇遇；已开放的地界可直接前往。
          </p>
        </div>
        <div className="text-xs text-stone-500 dark:text-stone-400 shrink-0">
          当前地界：{state.currentRegion}
        </div>
      </div>

      {groups.map((group) => {
        const isCurrent = state.currentRegion === group.region;
        return (
          <section key={group.region} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-calligraphy text-xl">{group.region}</h4>
                <span className="text-[11px] text-stone-500 dark:text-stone-400">
                  {group.unlocked ? "已开放" : `需${group.gateRealm}方可前往`} ·{" "}
                  <span className="font-num">{group.places.length}</span>处地名 ·{" "}
                  <span className="font-num">{group.monsterCount}</span>只妖兽 ·{" "}
                  <span className="font-num">{group.encounterCount}</span>条奇遇
                </span>
              </div>
              <button
                type="button"
                disabled={!group.unlocked || isCurrent}
                onClick={() => onChangeRegion(group.region)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {!group.unlocked && <Lock className="w-3 h-3" />}
                {isCurrent ? "正在此地" : group.unlocked ? "前往此地界" : `需${group.gateRealm}`}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {group.places.map((place) => {
                const unlocked = placeUnlocked(place, tier, state.realmIndex);
                const selected = place.id === selectedPlaceId;
                return (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => setSelectedPlaceId(place.id)}
                    className={`text-left p-3.5 rounded-md border transition-colors ${
                      selected
                        ? "bg-[#EFEAE0] dark:bg-[#111214] border-[#A32C24] dark:border-[#C84B3C]"
                        : "border-stone-900/10 dark:border-stone-100/10 hover:bg-stone-900/5 dark:hover:bg-stone-100/5"
                    } ${unlocked ? "" : "opacity-60"}`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                      <span>
                        {place.category} · {place.danger}
                      </span>
                      <span>
                        灵气 <span className="font-num">×{place.auraRate}</span>
                      </span>
                    </div>
                    <div className="text-sm font-semibold mt-0.5 flex items-center gap-1.5">
                      {!unlocked && <Lock className="w-3 h-3 shrink-0" />}
                      {place.name}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                      {unlocked ? `需${placeRealmLabel(place)}` : `需${placeRealmLabel(place)}方可查阅`}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

{selectedPlace && (
<div className="pt-5 border-t border-stone-900/10 dark:border-stone-100/10 space-y-4">
<div className="space-y-1.5">
<div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
<span>
<MapPin className="w-3 h-3 inline-block mr-1 -mt-0.5" />
{selectedPlace.region} · {selectedPlace.area}
</span>
<span>·</span>
<span>{selectedPlace.category}</span>
<span>·</span>
<span>五行 {selectedPlace.element}</span>
<span>·</span>
<span>危险 {selectedPlace.danger}</span>
<span>·</span>
<span>
灵气 <span className="font-num">×{selectedPlace.auraRate}</span>
</span>
</div>
<h3 className="font-calligraphy text-2xl text-[#A32C24] dark:text-[#E06C5E]">
{selectedPlace.name}
</h3>
<p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200 max-w-prose">
              {selectedPlace.description}
            </p>
            <div className="text-xs text-stone-700 dark:text-stone-300 space-y-1">
              <p>设施：{selectedPlace.facilities}</p>
              <p>入门条件：{selectedPlace.entry}</p>
              {selectedPlace.sect !== "—" && <p>关联宗门：{selectedPlace.sect}</p>}
              {selectedLearnables.length > 0 && (
                <p>可学功法：{selectedLearnables.join("、")}</p>
              )}
            </div>
</div>

          {!selectedUnlocked ? (
            <p className="text-xs text-stone-500 dark:text-stone-400 border border-stone-900/10 dark:border-stone-100/10 rounded-md px-3 py-2.5">
              <Lock className="w-3 h-3 inline-block mr-1 -mt-0.5" />
              需达到{placeRealmLabel(selectedPlace)}方可查阅此地的妖兽与奇遇记载。
            </p>
          ) : (
            <>
              <div className="space-y-2">
                <h4 className="text-sm font-semibold">记载灵材</h4>
                {selectedMaterials.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMaterials.map((m) => (
                      <span
                        key={m}
                        className="px-2 py-1 text-[11px] rounded-sm border border-stone-900/15 dark:border-stone-100/15 text-stone-700 dark:text-stone-300"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400">无灵材记载。</p>
                )}
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  灵材为图志记载，未开通按地名采集；炼丹仍按现有丹方与背包材料进行。
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-semibold">记载妖兽</h4>
                {selectedMonsters.matched.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedMonsters.matched.map((mon) => {
                      const huntable = regionUnlocked(mon.region, tier);
                      return (
                        <button
                          key={mon.id}
                          type="button"
                          disabled={!huntable}
                          title={
                            huntable
                              ? `前往山野刷怪，选定【${mon.name}】`
                              : `需${mon.region}开放方可讨伐`
                          }
                          onClick={() => onJumpToHunt(mon.id)}
                          className="text-left p-3 rounded-md border border-stone-900/10 dark:border-stone-100/10 hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                            <span>{tierLabel(mon.recommendedTier)} · {mon.realmLabel}</span>
                            <span>
                              血 <span className="font-num">{mon.hp}</span>
                            </span>
                          </div>
                          <div className="text-sm font-semibold mt-0.5">{mon.name}</div>
                          <div className="text-[11px] text-[#2D5A4C] dark:text-[#6EC2A3] mt-1">
                            <span className="font-num">+{mon.cultivationReward}</span>修为 ·{" "}
                            <span className="font-num">+{mon.stoneReward}</span>灵石
                            {mon.region !== selectedPlace.region && (
                              <span className="text-stone-500 dark:text-stone-400">
                                {" "}· 出没于{mon.region}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400">无妖兽记载。</p>
                )}
                {selectedMonsters.unmatched.length > 0 && (
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    另有记载未对上妖兽名录：{selectedMonsters.unmatched.join("、")}
                  </p>
                )}
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  “记载妖兽”是地名志里的传闻出没，不等于在此地可刷；讨伐仍在“山野刷怪”按妖兽自身的出没地界进行。
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">同地界奇遇</h4>
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    共 <span className="font-num">{selectedRegionEncounters.length}</span> 条
                  </span>
                </div>
                {selectedRegionEncounters.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                    {selectedRegionEncounters.slice(0, 8).map((enc) => {
                      const reachable = (enc.minRealmIndex ?? 0) <= state.realmIndex;
                      return (
                        <div
                          key={enc.title}
                          className={`flex items-center justify-between gap-2 text-xs ${
                            reachable
                              ? "text-stone-700 dark:text-stone-300"
                              : "text-stone-400 dark:text-stone-500"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Compass className="w-3 h-3 shrink-0" />
                            <span className="truncate">{enc.title}</span>
                          </span>
                          <span className="shrink-0">
                            需{realmLabelForIndex(enc.minRealmIndex ?? 0)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400">此地界暂无奇遇记载。</p>
                )}
                {selectedRegionEncounters.length > 8 && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    仅列出境界最低的 8 条，其余 {selectedRegionEncounters.length - 8} 条可在“山野历练”中遇见。
                  </p>
                )}
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  奇遇按地界分池，与“山野奇遇探索”同源；此处只作图志，不直接触发。
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">此地界可刷妖兽</h4>
                  <button
                    type="button"
                    onClick={() =>
                      selectedRegionMonsters[0] &&
                      onJumpToHunt(selectedRegionMonsters[0].id)
                    }
                    disabled={selectedRegionMonsters.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Swords className="w-3 h-3" />
                    前往山野刷怪
                  </button>
                </div>
                {selectedRegionMonsters.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                    {selectedRegionMonsters.slice(0, 5).map((mon) => (
                      <button
                        key={mon.id}
                        type="button"
                        onClick={() => onJumpToHunt(mon.id)}
                        className="flex items-center justify-between gap-2 text-xs text-left text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>
                          {tierLabel(mon.recommendedTier)} · {mon.realmLabel} · {mon.name}
                        </span>
                        <span className="text-[#2D5A4C] dark:text-[#6EC2A3] shrink-0">
                          <span className="font-num">+{mon.cultivationReward}</span>修为
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400">此地界暂无可刷妖兽。</p>
                )}
                {selectedRegionMonsters.length > 5 && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    仅列出境界最低的 5 只，共 {selectedRegionMonsters.length} 只。
                  </p>
                )}
              </div>
            </>
          )}

          <p className="text-[11px] text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-900/10 dark:border-stone-100/10">
            灵气倍率与危险评级均为图志记载，不影响打坐、突破与掉落；地名本身不设传送与采集，前往仍按地界切换。
          </p>
        </div>
      )}
    </div>
  );
};
