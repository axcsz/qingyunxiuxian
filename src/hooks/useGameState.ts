import { useEffect, useMemo, useRef, useState } from "react";
import {
  createInitialPlayerState,
  generateDynamicCompanion,
  MONSTERS_CATALOG,
  REALM_STAGES,
} from "../data/cultivationData";
import {
  AccountSession,
  BattleReport,
  ChronicleEntry,
  CultivationPathId,
  PlayerState,
  RaceId,
  SpiritRoot,
} from "../types/game";
import {
  computeDerivedStats,
  isLifespanExhausted,
  simulateMonsterBattle,
} from "../utils/gameCalculations";
import { withChronicle } from "../utils/chronicle";
import { migrateState } from "../utils/migrateState";
import {
  clearStoredSaveSignature,
  getStoredSaveSignature,
  storeSaveSignature,
} from "../utils/saveSignature";
import { inkAudio } from "../utils/sound";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

// 登录态持久化：此前 token 只存 React 内存，刷新页面即丢失、被迫重新登录。
// 现存 localStorage，刷新后恢复并向服务端校验（/api/account/save）；
// 显式登出/过期时清除。token 为 64 位随机值、24h 有效，与存档签名同属本地保管。
const STORED_SESSION_KEY = "qingyun_wendao_lu_session_v1";

function readStoredSession(): AccountSession | null {
  try {
    const raw = window.localStorage.getItem(STORED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AccountSession>;
    if (typeof parsed.username !== "string" || typeof parsed.token !== "string") return null;
    if (!/^[a-f0-9]{64}$/.test(parsed.token)) return null;
    if (parsed.expiresAt && Date.now() >= parsed.expiresAt) return null;
    return {
      username: parsed.username,
      token: parsed.token,
      lastSyncedAt: typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function storeSession(session: AccountSession | null): void {
  try {
    if (!session) window.localStorage.removeItem(STORED_SESSION_KEY);
    else window.localStorage.setItem(STORED_SESSION_KEY, JSON.stringify(session));
  } catch {
    // 存储不可用时登录态仅保留在内存中（刷新仍需重新登录）
  }
}
export const LIFESPAN_YEARS_PER_SECOND = 1 / 60; // 60 seconds of game time = 1 cultivation year（改前 1/15：开局 16 岁、寿 120 年时 26 分钟必死）

export interface UseGameStateOptions {
  /** 登录过期/登出时重置 App 的 UI 状态（关闭账号弹窗与渡劫弹窗）。 */
  onSessionReset: () => void;
  /** 角色就绪（登录恢复 / 新开局）时切到历练页并关闭账号弹窗。 */
  onCharacterLoaded: () => void;
  /** 仅关闭账号弹窗（注册成功、尚无角色时）。 */
  onCloseAccountModal: () => void;
}

// 游戏状态 + 云同步 + 两条 tick（打坐/寿元 1s、自动挂机 4s）+ 开局。
// 由 App.tsx 逐字抽出；App 只保留主题/分页/弹窗等 UI 状态，通过 opts 回调联动。
export function useGameState(opts: UseGameStateOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

const [gameState, setGameState] = useState<PlayerState | null>(null);
const [accountSession, setAccountSession] = useState<AccountSession | null>(() => readStoredSession());
const [isRestoringSession, setIsRestoringSession] = useState<boolean>(() => readStoredSession() !== null);
const [sessionNotice, setSessionNotice] = useState<string | null>(null);

const [lastBattle, setLastBattle] = useState<BattleReport | null>(null);
const [reincarnationStones, setReincarnationStones] = useState<number>(0);

const latestStateRef = useRef<PlayerState | null>(null);
latestStateRef.current = gameState;
const accountSessionRef = useRef<AccountSession | null>(null);
accountSessionRef.current = accountSession;
const lastActivityAtRef = useRef<number>(Date.now());
const syncTimerRef = useRef<number | null>(null);

const forceExpireLogout = (reason: string) => {
  if (syncTimerRef.current !== null) {
    window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = null;
  }
  // 第 9 步：登出即丢弃本地保管的存档签名，下次登录由服务端重新签发。
  clearStoredSaveSignature();
  setAccountSession(null);
  setGameState(null);
  setLastBattle(null);
  optsRef.current.onSessionReset();
  setSessionNotice(reason);
};

const autoSyncToCloud = async (
  sessionOverride?: AccountSession | null,
  stateOverride?: PlayerState | null
): Promise<void> => {
  const sess = sessionOverride ?? accountSessionRef.current;
  const targetState = stateOverride ?? latestStateRef.current;
  if (!sess || !targetState) return;
  const realmInfo = REALM_STAGES[targetState.realmIndex] ?? REALM_STAGES[0];
  try {
    const resp = await fetch("/api/account/save", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sess.token}`,
      },
      body: JSON.stringify({
        realmName: `${realmInfo.major}${realmInfo.minor}`,
        state: targetState,
        // 第 9 步存档签名：出示上一次服务端签发的签名；服务端验签通过后
        // 签发新签名（见下），验不过返回 400 时本次静默，待下次同步重试。
        signature: getStoredSaveSignature() ?? undefined,
      }),
    });
    if (resp.status === 401) {
      forceExpireLogout("超过 1 天未登录或登录态已过期，已自动退出账户，请重新登录。");
      return;
    }
    if (!resp.ok) return;
    const data = (await resp.json()) as {
      updatedAt?: number;
      expiresAt?: number;
      signature?: string | null;
    };
    // 保管服务端新签发的签名，供下次保存出示。
    storeSaveSignature(data.signature ?? null);
    setAccountSession((prev) =>
      prev
        ? {
            ...prev,
            lastSyncedAt: data.updatedAt ?? Date.now(),
            expiresAt: data.expiresAt ?? Date.now() + SESSION_TTL_MS,
          }
        : prev
    );
  } catch {
    // silent retry on next auto-sync cycle
  }
};

const handleLogoutAccount = async () => {
  if (syncTimerRef.current !== null) {
    window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = null;
  }
  if (accountSession) {
    if (latestStateRef.current) {
      await autoSyncToCloud(accountSession, latestStateRef.current).catch(() => {});
    }
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${accountSession.token}` },
    }).catch(() => {});
  }
  // 第 9 步：登出即丢弃本地保管的存档签名，下次登录由服务端重新签发。
  clearStoredSaveSignature();
  setAccountSession(null);
  setGameState(null);
  setLastBattle(null);
  optsRef.current.onSessionReset();
  setSessionNotice(null);
};

const handleAuthSuccess = (
  nextSession: AccountSession,
  remoteState: PlayerState | null,
  mode: "login" | "register"
): string => {
  lastActivityAtRef.current = Date.now();
  setSessionNotice(null);
  setAccountSession(nextSession);
  if (mode === "login" && remoteState) {
    const migrated = migrateState(remoteState);
    setGameState(migrated);
    optsRef.current.onCharacterLoaded();
    return `欢迎归来，${nextSession.username}！已恢复云端角色【${migrated.name}】。`;
  }
  setGameState(null);
  optsRef.current.onCloseAccountModal();
  return mode === "register"
    ? `账号【${nextSession.username}】注册成功！请塑造你的修仙道体。`
    : `登录成功！该账号尚无角色档案，请创建新道号。`;
};

// 登录态随 accountSession 变化持久化（登录成功、同步刷新过期时间、登出/过期清除）。
useEffect(() => {
  storeSession(accountSession);
}, [accountSession]);

// 刷新后恢复：校验服务端登录态并拉取云端角色；失败（401）则清除并提示重新登录。
useEffect(() => {
  const stored = accountSessionRef.current;
  if (!stored) {
    setIsRestoringSession(false);
    return;
  }
  let cancelled = false;
  (async () => {
    try {
      const resp = await fetch("/api/account/save", {
        headers: { Authorization: `Bearer ${stored.token}` },
      });
      if (cancelled) return;
      if (resp.status === 401) {
        forceExpireLogout("登录态已过期，请重新登录。");
        return;
      }
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        updatedAt?: number;
        expiresAt?: number;
        state?: PlayerState | null;
        signature?: string | null;
      };
      storeSaveSignature(data.signature ?? null);
      setAccountSession((prev) =>
        prev
          ? {
              ...prev,
              lastSyncedAt: data.updatedAt ?? prev.lastSyncedAt,
              expiresAt: data.expiresAt ?? prev.expiresAt,
            }
          : prev
      );
      if (data.state) {
        setGameState(migrateState(data.state));
        optsRef.current.onCharacterLoaded();
      }
    } catch {
      // 离线或网络异常：保留登录态，下次同步再试
    } finally {
      if (!cancelled) setIsRestoringSession(false);
    }
  })();
  return () => {
    cancelled = true;
  };
}, []);

// Track user activity to slide 1-day expiration while active & expire after 1 day of inactivity
useEffect(() => {
  if (!accountSession) return;
  lastActivityAtRef.current = Date.now();

  const markActive = () => {
    const now = Date.now();
    if (now - lastActivityAtRef.current >= 5000) {
      lastActivityAtRef.current = now;
    }
  };

  window.addEventListener("pointerdown", markActive, { passive: true });
  window.addEventListener("keydown", markActive);

  const checkTimer = window.setInterval(async () => {
    const sess = accountSessionRef.current;
    if (!sess) return;
    const now = Date.now();
    const idleMs = now - lastActivityAtRef.current;
    if (idleMs >= SESSION_TTL_MS || (sess.expiresAt && now >= sess.expiresAt)) {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${sess.token}` },
      }).catch(() => {});
      forceExpireLogout("超过 1 天未登录或未活动，已自动退出账户，请重新登录。");
      return;
    }

    // Slide server-side TTL if user is active before creating a character (otherwise auto-sync slides it)
    if (!latestStateRef.current && idleMs < 60_000) {
      try {
        const resp = await fetch("/api/auth/session", {
          headers: { Authorization: `Bearer ${sess.token}` },
        });
        if (resp.status === 401) {
          forceExpireLogout("超过 1 天未登录或登录态已过期，已自动退出账户，请重新登录。");
          return;
        }
        if (resp.ok) {
          const data = (await resp.json()) as { expiresAt?: number };
          if (data.expiresAt) {
            setAccountSession((prev) => (prev ? { ...prev, expiresAt: data.expiresAt } : prev));
          }
        }
      } catch {
        // ignore transient network check error
      }
    }
  }, 30_000);

  return () => {
    window.removeEventListener("pointerdown", markActive);
    window.removeEventListener("keydown", markActive);
    window.clearInterval(checkTimer);
  };
}, [accountSession?.token]);

// Automatic cloud sync (debounced 8s after state changes + clean teardown)
useEffect(() => {
  if (!accountSession || !gameState) return;
  if (syncTimerRef.current !== null) return;
  syncTimerRef.current = window.setTimeout(() => {
    syncTimerRef.current = null;
    if (accountSessionRef.current && latestStateRef.current) {
      autoSyncToCloud(accountSessionRef.current, latestStateRef.current).catch(() => {});
    }
  }, 8000);
}, [accountSession?.token, gameState]);

useEffect(() => {
  return () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  };
}, []);

const derived = useMemo(() => {
  if (!gameState) return null;
  return computeDerivedStats(gameState);
}, [gameState]);

// Idle cultivation & time-based lifespan tick (every 1s)
useEffect(() => {
  if (!gameState || !derived) return;
  // 丹毒自然衰减计时：每 60 次 tick（约 1 分钟）-1 点
  // （自创落地口径：表格“闭关 7 日自然衰减 10 点”无游戏内日周期，按每分钟 -1 落地）。
  let secondsSinceToxicityDecay = 0;
  const timer = setInterval(() => {
    secondsSinceToxicityDecay += 1;
    const decayDue = secondsSinceToxicityDecay >= 60;
    if (decayDue) secondsSinceToxicityDecay = 0;
    setGameState((prev) => {
      if (!prev) return prev;
      const d = computeDerivedStats(prev);
      // 审计 1-M3 / 6-R1：寿元耗尽后冻结时间——年龄、修为、丹毒衰减与战斗增益到期一并停，
      // 只留坐化弹窗的续命/兵解入口，避免"死后仍能刷"与转世继承膨胀。
      if (isLifespanExhausted(prev, d.isInfiniteLifespan)) return prev;
      const nextAgeYears = d.isInfiniteLifespan
        ? prev.ageYears
        : prev.ageYears + LIFESPAN_YEARS_PER_SECOND;
      // 战斗增益到期结算：先扣气血（疯魔丹减半，最低剩 10），再转入虚弱（虚弱本身不再带 weakness，不连锁）。
      let nextBuff = prev.activeCombatBuff;
      let nextHp = prev.hp;
      let buffExpiredNote: string | null = null;
      if (prev.activeCombatBuff && prev.activeCombatBuff.expiresAt <= Date.now()) {
        const expired = prev.activeCombatBuff;
        if (expired.hpLossOnEndPct) {
          nextHp = Math.max(10, Math.floor(prev.hp * (1 - expired.hpLossOnEndPct / 100)));
        }
        if (expired.weakness) {
          nextBuff = {
            attackPct: expired.weakness.attackPct,
            expiresAt: Date.now() + expired.weakness.durationMs,
            label: "虚弱",
          };
          buffExpiredNote = `【${expired.label}】药力散去，气血大损，陷入虚弱（攻击 ${expired.weakness.attackPct}%）。`;
        } else {
          nextBuff = undefined;
          buffExpiredNote = `【${expired.label}】药力散去。`;
        }
      }
      const nextToxicity =
        decayDue && (prev.pillToxicity ?? 0) > 0 ? (prev.pillToxicity ?? 0) - 1 : prev.pillToxicity;
      const buffChanged = nextBuff !== prev.activeCombatBuff;
      const toxicityChanged = nextToxicity !== prev.pillToxicity;
      const hpChanged = nextHp !== prev.hp;
      // 第 6 步：打坐与自动挂机互斥——挂机开启时吐纳暂停，只涨寿元、不涨修为/回血；
      // 开关层（App.tsx 两处 toggle）已保证两者不同时开启，此处是旧档双开时的兜底。
      if (!prev.isMeditating || prev.autoHunt) {
        if (nextAgeYears === prev.ageYears && !buffChanged && !toxicityChanged && !hpChanged) {
          return prev;
        }
        const base = { ...prev, ageYears: nextAgeYears, activeCombatBuff: nextBuff, hp: nextHp, pillToxicity: nextToxicity };
        return buffExpiredNote ? withChronicle(base, "修行", buffExpiredNote, 0) : base;
      }
      const cap = d.currentRealm.requiredCultivation * 1.25;
      const nextCult = Math.min(cap, Math.round(prev.cultivation + d.qiPerSecond));
      const nextHpMeditate = Math.min(d.effectiveMaxHp, nextHp + 2);
      const base = {
        ...prev,
        ageYears: nextAgeYears,
        cultivation: nextCult,
        hp: nextHpMeditate,
        activeCombatBuff: nextBuff,
        pillToxicity: nextToxicity,
      };
      return buffExpiredNote ? withChronicle(base, "修行", buffExpiredNote, 0) : base;
    });
  }, 1000);
  return () => clearInterval(timer);
}, [Boolean(gameState)]);

// Auto-hunt monster tick (every 4s)
useEffect(() => {
  if (!gameState || !gameState.autoHunt) return;
  const timer = setInterval(() => {
    setGameState((prev) => {
      if (!prev || !prev.autoHunt) return prev;
      const d = computeDerivedStats(prev);
      // 审计 1-M3：寿元耗尽后挂机一并冻结（不再结算战斗、掉落与结识）。
      if (isLifespanExhausted(prev, d.isInfiniteLifespan)) return prev;
      const monster =
        MONSTERS_CATALOG.find((m) => m.id === prev.selectedMonsterId) ?? MONSTERS_CATALOG[0];
      const { report, itemIdsDropped, petCapturedId } = simulateMonsterBattle(
        prev,
        d,
        monster,
        // 涂毒备战：本场战斗带毒（化功散/断肠丹），无论胜负都消耗。
        prev.armedPoison
      );
      setLastBattle(report);

      const nextInv = { ...prev.inventory };
      for (const id of itemIdsDropped) {
        nextInv[id] = (nextInv[id] ?? 0) + 1;
      }
      const nextPets = { ...prev.pets };
      if (petCapturedId && !nextPets[petCapturedId]) {
        nextPets[petCapturedId] = { petId: petCapturedId, level: 1, exp: 0, active: false };
      }

      const cap = d.currentRealm.requiredCultivation * 1.25;
      const nextCult = Math.min(cap, prev.cultivation + report.cultivationGained);

      let nextProfiles = prev.companionProfiles ?? {};
      let nextCompanions = prev.companions;
      let companionNote = "";

      if (
        report.victory &&
        Object.keys(nextProfiles).length < 12 &&
        Math.random() < 0.05
      ) {
        const existingNames = new Set(Object.values(nextProfiles).map((c) => c.name));
        const created = generateDynamicCompanion(
          prev.realmIndex,
          monster.region,
          existingNames
        );
        nextProfiles = { ...nextProfiles, [created.profile.id]: created.profile };
        nextCompanions = {
          ...nextCompanions,
          [created.profile.id]: {
            companionId: created.profile.id,
            affinity: 24,
            realmIndex: created.initialRealmIndex,
            isDaoPartner: false,
            lastMood: "感激",
            history: [
              {
                role: "companion" as const,
                text: `多谢道友方才于${monster.region}击退妖兽解围，日后若有差遣，定当同行。`,
              },
            ],
          },
        };
        companionNote = `，更于乱战间结识新道友【${created.profile.name}】`;
      }

      const logMsg = report.victory
        ? `挂机斩杀【${monster.name}】，修为 +${report.cultivationGained}，灵石 +${report.stonesGained}${
            report.drops.length ? `，得 ${report.drops.join("、")}` : ""
          }${companionNote}。`
        : `遇【${monster.name}】力战而退，修为微增 +${report.cultivationGained}。`;

      const entry: ChronicleEntry = {
        id: `hunt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        yearText: `修仙历 · 第 ${Math.max(1, Math.floor(prev.ageYears) - 15)} 年`,
        category: "讨伐",
        text: logMsg,
      };

      return {
        ...prev,
        cultivation: nextCult,
        spiritStones: prev.spiritStones + report.stonesGained,
        hp: report.hpRemaining,
        inventory: nextInv,
        pets: nextPets,
        companionProfiles: nextProfiles,
        companions: nextCompanions,
        armedPoison: undefined,
        chronicles: [entry, ...prev.chronicles].slice(0, 60),
      };
    });
  }, 4000);
  return () => clearInterval(timer);
}, [Boolean(gameState), gameState?.autoHunt, gameState?.selectedMonsterId]);


const handleBeginJourney = (
  name: string,
  root: SpiritRoot,
  drawsLeft: number,
  race: RaceId,
  cultivationPath: CultivationPathId
) => {
  const fresh = createInitialPlayerState(name, root, drawsLeft, race, cultivationPath);
  if (reincarnationStones > 0) {
    fresh.spiritStones += reincarnationStones;
    fresh.chronicles = [
      {
        id: `reinc-${Date.now()}`,
        yearText: "修仙历 · 第 1 年",
        category: "修行",
        text: `前世道缘未绝，你携兵解遗泽 ${reincarnationStones} 枚灵石转世重修，再踏仙途！`,
      },
      ...fresh.chronicles,
    ];
    setReincarnationStones(0);
  }
  setGameState(fresh);
  optsRef.current.onCharacterLoaded();
  inkAudio.playPentatonicAscend();
  if (accountSession) {
    autoSyncToCloud(accountSession, fresh).catch(() => {});
  }
};

  return {
    gameState,
    setGameState,
    derived,
    accountSession,
    isRestoringSession,
    sessionNotice,
    lastBattle,
    setLastBattle,
    reincarnationStones,
    setReincarnationStones,
    handleAuthSuccess,
    handleLogoutAccount,
    handleBeginJourney,
  };
}
