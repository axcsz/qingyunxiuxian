import { callGeminiCompanion } from "../shared/gemini";
import {
  checkPresentedSignature,
  isSigningConfigured,
  signSaveState,
  verifySaveSignature,
} from "../shared/save-signing";
import {
  isLoginLocked,
  recordLoginFailure,
  type LoginLockoutRecord,
} from "../shared/login-lockout";

interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run<T = unknown>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface KVNamespace {
  get(key: string, type?: "text" | "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
}

interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  DB?: D1Database;
  KV?: KVNamespace;
  ASSETS: AssetFetcher;
  GEMINI_API_KEY?: string;
  /** 存档签名密钥（第 9 步）：未配置时退回只做范围校验。见 .env.example。 */
  SAVE_SIGNING_SECRET?: string;
}

interface AccountRow {
  username: string;
  password_hash: string;
  dao_name: string;
  realm_name: string;
  payload: string;
  created_at: number;
  updated_at: number;
  /** 第 9 步存档签名（migrations/0003_save_signature.sql）。 */
  save_signature?: string | null;
  /** 第 9 步：该账号是否已消耗过一次“无签名保存”的迁移宽容（0/1）。 */
  legacy_unsigned_save_accepted?: number | null;
}

interface SessionRow {
  token: string;
  username: string;
  expires_at: number;
}

const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fa5-]{3,24}$/;
const MAX_PAYLOAD_BYTES = 256 * 1024;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const SLIDE_REFRESH_INTERVAL_MS = 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

function sanitizeText(value: unknown, fallback: string, maxLen = 120): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizeNumber(value: unknown, fallback: number, min = 0, max = 999999): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const len = Math.floor(hex.length / 2);
  const buffer = new ArrayBuffer(len);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function hashPassword(password: string, existingSaltHex?: string): Promise<string> {
  const saltBytes: Uint8Array<ArrayBuffer> = existingSaltHex
    ? fromHex(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  const hashHex = toHex(new Uint8Array(derivedBits));
  return `${toHex(saltBytes)}:${hashHex}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 2 || !/^[a-f0-9]{32}$/.test(parts[0]) || !/^[a-f0-9]{64}$/.test(parts[1])) {
    return false;
  }
  const computed = await hashPassword(password, parts[0]);
  const computedHash = computed.split(":")[1] ?? "";
  return constantTimeEqualHex(computedHash, parts[1]);
}

// ---------------------------------------------------------------------------
// 存档安全校验（P0）与基础限流
// 数值上限依据见 SECURITY.md：以游戏内可达最大值为基准再留足余量，
// 防止伪造请求直接刷数值；正常游玩的存档不会触顶。
// ---------------------------------------------------------------------------

// REALM_STAGES（src/data/cultivationData.ts）52 阶修为需求，按阶序号排列。
const REALM_REQUIRED_CULTIVATION: readonly number[] = [
  5580, 6974, 12546, 15684, 19725, 32136, 40170, 50515, 77754, 97193,
  102053, 107157, 115083, 143854, 205473, 256841, 321050, 405288, 506609, 677095,
  2233652, 2792064, 3521716, 4351929, 7917138, 12840985, 15886022, 19491907, 30392234, 44259602,
  61668278, 75794534, 79584262, 83563476, 91379414, 112613023, 118243676, 124155861, 130363655, 138999665,
  145949649, 153247132, 160909490, 192373550, 201992228, 212091841, 222696435, 254551122, 267278681, 280642617,
  294674749, 319354034
];
const MAX_REALM_INDEX = REALM_REQUIRED_CULTIVATION.length - 1; // 51，共 52 阶

const SAVE_NUM_LIMITS = {
  spiritStones: 100_000_000,
  hp: 100_000_000,
  maxHp: 100_000_000,
  attack: 10_000_000,
  defense: 10_000_000,
  insight: 1_000_000,
  luck: 10_000,
  karma: 100_000,
  ageYears: 10_000_000,
  maxLifespan: 10_000_000,
  caveArrayLevel: 50, // 第 7 步：聚灵阵等级上限 50
  gachaDrawsLeft: 999,
  alchemyLevel: 30, // 第 7 步：丹道等级上限 30
  alchemyExp: 3000, // 第 7 步：丹道经验 < 30 级门槛 30×100
  sectContribution: 1_000_000,
  towerFloor: 999,
  inventoryPerItem: 99_999,
  // 审计 2-中-6（2026-12-08）：法宝/灵宝上限与客户端封顶一致——本命法宝重数 ≤12
  // （仙器+12，见 ARTIFACT_TIER_INDEX_REFINE_CAP）、攻/防加成 ≤296（自初始 1 重出发，
  // 星砂+4 陨铁最优路径的暴力搜索上限：攻 296 / 防 158，取攻防共用上限 296）、护佑 ≤20（同路径），
  // 灵宝重数 ≤9（MAX_TREASURE_LEVEL）。旧值 9,999 / 999,999 / 999 形同虚设。
  artifactLevel: 12,
  artifactBonus: 296,
  artifactWard: 20,
  gearLevel: 10,
  treasureLevel: 9,
  petLevel: 999,
  petExp: 99_900,
  companionAffinity: 100_000,
  secretRealmClears: 99_999,
  ruinClears: 99_999,
} as const;

// 审计 2-中-6：本命法宝品阶强化上限（与客户端 ARTIFACT_TIER_INDEX_REFINE_CAP 一致）：
// 凡器+3 / 灵器+5 / 法宝+7 / 古宝+9 / 仙器+12。
const ARTIFACT_TIER_LEVEL_CAPS = [3, 5, 7, 9, 12] as const;

// 审计 6-中-11（2026-12-08）：带终身限次的丹药（与
// src/data/cultivationData.ts 的 lifetimeLimit 一致）：九转还魂丹 3、
// 洗髓丹 2、塑骨丹 5、淬骨丹 5、化形丹 1、定颜丹 1、造化丹 1、
// 玄天造化丹 1、九转金丹 1。客户端只对这 9 种丹写 pillUseCounts，
// 其余丹药出现计数即为改档。
const PILL_LIFETIME_LIMITS: Record<string, number> = {
  pill_nine_turn_revival: 3,
  pill_marrow_cleanse: 2,
  pill_mold_bone: 5,
  pill_temper_bone: 5,
  pill_transform_form: 1,
  pill_dingyan: 1,
  pill_fortune_creation: 1,
  pill_xuantian_creation: 1,
  pill_nine_turn_golden_elixir: 1,
};

// 审计 6-中-11：主线节点 id 集合（MAIN_STORY_NODES，main_001–main_028，共 28 节点）。
const MAIN_STORY_NODE_IDS: ReadonlySet<string> = new Set(
  Array.from({ length: 28 }, (_, i) => `main_${String(i + 1).padStart(3, "0")}`)
);

// 限流（第 9 步升级为 KV 持久化计数）：
// - 注册 / 登录 / 存档写入：同一 IP 每分钟最多 10 次（阈值不变）；
// - 道友论道：每账号每分钟 5 次、每 IP 每分钟 20 次（见 fetch 内分发）。
// 实现：checkRateLimitKeyed(env, key, max)，key 形如 `auth:<ip>` /
// `chat:acct:<username>` / `chat:ip:<ip>`，60 秒固定窗口。
// KV 计数以 `ratelimit:<key>` 存 {count, windowStart}，TTL 60 秒；
// KV 不可用（未绑定或读写抛错）时退回进程内 Map（isolate 级计数，
// 与升级前行为一致），并在该路径下不阻塞请求。
// 6-R3（2026-12-08 风险验证已确认）：KV 的读-改-写在并发下会互相
// 覆盖（30 并发/上限 10 时全部放行，最终 count=1），故同一 key 的
// 读-改-写在单 isolate 内以在途链串行化（见 checkRateLimitKeyed），
// 使并发计数可信。KV 没有 CAS/原子增量，跨 isolate 仍有竞态，限流
// 仍为近似值——严格限流需 CF Rate Limiting 规则或 Durable Objects。
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const CHAT_ACCOUNT_LIMIT_PER_MINUTE = 5;
const CHAT_IP_LIMIT_PER_MINUTE = 20;
const rateLimitBuckets = new Map<string, { count: number; windowStart: number }>();

function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp;
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || "unknown";
}

function memoryRateLimitAllowed(key: string, max: number, now: number): boolean {
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    rateLimitBuckets.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  return true;
}

// 单 isolate 内同 key 的在途限流链（6-R3）。值是“前一调用完成”的
// promise；新调用把它当 prev 等，自己的 current 挂到链尾。
const rateLimitChains = new Map<string, Promise<unknown>>();

/**
 * 通用固定窗口限流（第 9 步）：key 在 60 秒窗口内最多 max 次，返回是否放行。
 * server.ts 的 checkRateLimitKeyed 是同一语义的同步内存版，两端阈值一致。
 *
 * 6-R3：同一 key 的并发调用以在途链串行化——后到的调用先等前一个
 * 调用的读-改-写完成再读 KV，否则并发请求会读到同一旧 count 而互相
 * 覆盖（30 并发/上限 10 时全部放行）。链只在单 isolate 内有效；
 * 跨 isolate 仍有竞态，见上文注释。
 */
export async function checkRateLimitKeyed(
  env: Env,
  key: string,
  max: number
): Promise<boolean> {
  const prev = rateLimitChains.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  // 前一个调用若异常，链也不应卡住：拒绝时同样放行到 current。
  const chained = prev.then(
    () => current,
    () => current
  );
  rateLimitChains.set(key, chained);
  try {
    await prev.catch(() => {});
    return await checkRateLimitKeyedInner(env, key, max);
  } finally {
    release();
    if (rateLimitChains.get(key) === chained) rateLimitChains.delete(key);
  }
}

async function checkRateLimitKeyedInner(
  env: Env,
  key: string,
  max: number
): Promise<boolean> {
  const now = Date.now();
  if (env.KV) {
    try {
      const kvKey = `ratelimit:${key}`;
      const raw = (await env.KV.get(kvKey, "text")) as string | null;
      let bucket: { count: number; windowStart: number } | null = null;
      if (typeof raw === "string" && raw) {
        try {
          const parsed = JSON.parse(raw) as { count: number; windowStart: number };
          if (
            typeof parsed.count === "number" &&
            typeof parsed.windowStart === "number"
          ) {
            bucket = parsed;
          }
        } catch {
          bucket = null;
        }
      }
      if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
        await env.KV.put(
          kvKey,
          JSON.stringify({ count: 1, windowStart: now }),
          { expirationTtl: 60 }
        );
        return true;
      }
      if (bucket.count >= max) return false;
      bucket.count += 1;
      await env.KV.put(kvKey, JSON.stringify(bucket), { expirationTtl: 60 });
      return true;
    } catch {
      // KV 故障时退回内存计数，不阻塞请求。
    }
  }
  return memoryRateLimitAllowed(key, max, now);
}

// 登录失败锁定（第 9 步）：同一 IP+用户名连续失败 5 次后锁定 15 分钟。
// 优先用 KV 持久化（key `login_lock:<ip>:<username>`，TTL 900 秒）；
// KV 不可用时退回进程内 Map（isolate 级，重启即失），见 setLoginLockout。
const loginLockoutFallback = new Map<string, LoginLockoutRecord>();

function loginLockoutKey(ip: string, username: string): string {
  return `${ip}:${username}`;
}

async function getLoginLockout(
  env: Env,
  key: string
): Promise<LoginLockoutRecord | undefined> {
  if (env.KV) {
    try {
      const raw = (await env.KV.get(`login_lock:${key}`, "text")) as string | null;
      if (typeof raw === "string" && raw) {
        const parsed = JSON.parse(raw) as LoginLockoutRecord;
        if (typeof parsed.failCount === "number" && typeof parsed.lockedUntil === "number") {
          return parsed;
        }
      }
    } catch {
      // 退回内存
    }
  }
  return loginLockoutFallback.get(key);
}

async function setLoginLockout(
  env: Env,
  key: string,
  record: LoginLockoutRecord | null
): Promise<void> {
  if (record === null) {
    if (env.KV) {
      try {
        if (env.KV.delete) await env.KV.delete(`login_lock:${key}`);
      } catch {
        // ignore
      }
    }
    loginLockoutFallback.delete(key);
    return;
  }
  if (env.KV) {
    try {
      await env.KV.put(`login_lock:${key}`, JSON.stringify(record), {
        expirationTtl: 900,
      });
      return;
    } catch {
      // 退回内存
    }
  }
  loginLockoutFallback.set(key, record);
}

/** 第 9 步存档签名是否启用（密钥已配置且 ≥16 位）。 */
function isSaveSigningEnabled(env: Env): boolean {
  return isSigningConfigured(env.SAVE_SIGNING_SECRET);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isNumInRange(v: unknown, min: number, max: number): boolean {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

function isIntInRange(v: unknown, min: number, max: number): boolean {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

function checkIntRecord(
  value: unknown,
  field: string,
  maxEntries: number,
  min: number,
  max: number
): string | null {
  if (value === undefined) return null;
  if (!isRecord(value)) return `字段 ${field} 须为对象。`;
  const entries = Object.entries(value);
  if (entries.length > maxEntries) return `字段 ${field} 条目过多。`;
  for (const [id, v] of entries) {
    if (id.length > 64) return `字段 ${field} 存在非法键。`;
    if (!isIntInRange(v, min, max)) return `字段 ${field} 的 ${id} 超出合法范围（${min}–${max}）。`;
  }
  return null;
}

function checkTimestamp(value: unknown, field: string, now: number): string | null {
  if (value === undefined) return null;
  // 允许 1 天时钟偏差；0 表示“从未发生”，合法。
  if (!isNumInRange(value, 0, now + 86_400_000)) return `字段 ${field} 时间戳非法。`;
  return null;
}

/**
 * 校验存档数值范围。返回 null 表示通过，否则返回中文原因（写入接口以 400 返回）。
 * 缺失的可选字段跳过校验（由前端迁移补默认值），核心字段 realmIndex / cultivation 必须存在且合法。
 */
function getSaveValidationError(rawState: unknown): string | null {
  if (!isRecord(rawState)) return "存档须为对象。";
  const s = rawState;
  if (!s.initialized || !isRecord(s.spiritRoot) || !isRecord(s.artifact)) {
    return "存档缺少必要字段（initialized / spiritRoot / artifact）。";
  }
  if (s.name !== undefined && (typeof s.name !== "string" || s.name.length > 24)) {
    return "道号长度须在 24 字以内。";
  }

  // 境界与修为（核心防刷）：realmIndex 0–51；修为 ≤ 当前阶需求 × 1.25。
  if (!isIntInRange(s.realmIndex, 0, MAX_REALM_INDEX)) {
    return `境界序号须为 0–${MAX_REALM_INDEX} 的整数。`;
  }
  const realmIndex = s.realmIndex as number;
  const maxCultivation = (REALM_REQUIRED_CULTIVATION[realmIndex] ?? 0) * 1.25;
  if (!isNumInRange(s.cultivation, 0, maxCultivation)) {
    return `修为超出当前境界上限的 1.25 倍（上限 ${maxCultivation}）。`;
  }

  // 基础数值
  const scalarChecks: Array<[string, number, number]> = [
    ["spiritStones", 0, SAVE_NUM_LIMITS.spiritStones],
    ["hp", 0, SAVE_NUM_LIMITS.hp],
    ["maxHp", 0, SAVE_NUM_LIMITS.maxHp],
    ["attack", 0, SAVE_NUM_LIMITS.attack],
    ["defense", 0, SAVE_NUM_LIMITS.defense],
    ["insight", 0, SAVE_NUM_LIMITS.insight],
    ["luck", 0, SAVE_NUM_LIMITS.luck],
    ["karma", -SAVE_NUM_LIMITS.karma, SAVE_NUM_LIMITS.karma],
    ["ageYears", 0, SAVE_NUM_LIMITS.ageYears],
    ["faceFixedAge", 0, SAVE_NUM_LIMITS.ageYears], // 定颜丹定格年龄（2026-12-08 新增）
    ["maxLifespan", 0, SAVE_NUM_LIMITS.maxLifespan],
    ["caveArrayLevel", 1, SAVE_NUM_LIMITS.caveArrayLevel],
    ["gachaDrawsLeft", 0, SAVE_NUM_LIMITS.gachaDrawsLeft],
    ["alchemyLevel", 0, SAVE_NUM_LIMITS.alchemyLevel],
    ["alchemyExp", 0, SAVE_NUM_LIMITS.alchemyExp],
    ["furnaceTierIndex", 0, 4], // 炼丹炉五档（法器→仙器），2026-12-07 新增
    ["sectContribution", 0, SAVE_NUM_LIMITS.sectContribution],
    ["sectRankIndex", 0, 4],
    ["towerFloor", 0, SAVE_NUM_LIMITS.towerFloor],
  ];
  for (const [key, min, max] of scalarChecks) {
    const v = s[key];
    if (v !== undefined && !isNumInRange(v, min, max)) {
      return `字段 ${key} 超出合法范围（${min}–${max}）。`;
    }
  }

  // 灵根倍率（正常灵根 qiMultiplier ≤ 3 左右，留足余量）
  const root = s.spiritRoot as Record<string, unknown>;
  if (root.qiMultiplier !== undefined && !isNumInRange(root.qiMultiplier, 0, 100)) {
    return "灵根聚气倍率超出合法范围。";
  }
  if (root.tribulationBonus !== undefined && !isNumInRange(root.tribulationBonus, -100, 100)) {
    return "灵根渡劫加成超出合法范围。";
  }
  if (root.insightBonus !== undefined && !isNumInRange(root.insightBonus, -100, 100)) {
    return "灵根悟性加成超出合法范围。";
  }

  // 背包：单物品 ≤ 99,999，种类 ≤ 200
  if (s.inventory !== undefined) {
    if (!isRecord(s.inventory)) return "背包须为对象。";
    const entries = Object.entries(s.inventory);
    if (entries.length > 200) return "背包物品种类过多。";
    for (const [itemId, count] of entries) {
      if (itemId.length > 64) return "背包存在非法物品键。";
      if (!isIntInRange(count, 0, SAVE_NUM_LIMITS.inventoryPerItem)) {
        return `背包物品 ${itemId} 数量超出上限 ${SAVE_NUM_LIMITS.inventoryPerItem}。`;
      }
    }
  }

  // 丹药品质记账（2026-12-07 新增）：须为对象，品质键仅限 下品/中品/上品/极品，
  // 单品质数量 ≤ 99,999，种类 ≤ 200
  if (s.pillQualityCounts !== undefined) {
    if (!isRecord(s.pillQualityCounts)) return "丹药品质记账须为对象。";
    const entries = Object.entries(s.pillQualityCounts);
    if (entries.length > 200) return "丹药品质记账种类过多。";
    const validQualities = new Set(["下品", "中品", "上品", "极品"]);
    for (const [itemId, counts] of entries) {
      if (itemId.length > 64) return "丹药品质记账存在非法物品键。";
      if (!isRecord(counts)) return `丹药 ${itemId} 的品质记账须为对象。`;
      for (const [q, n] of Object.entries(counts)) {
        if (!validQualities.has(q)) return `丹药 ${itemId} 存在非法品质 ${q}。`;
        if (!isIntInRange(n, 0, SAVE_NUM_LIMITS.inventoryPerItem)) {
          return `丹药 ${itemId} 的 ${q} 数量超出上限。`;
        }
      }
    }
  }

  // 涂毒备战（2026-12-08 新增）：kind 仅限 seal/dot；dotPct 1–100（品质缩放后最大 9%）
  if (s.armedPoison !== undefined) {
    const p = s.armedPoison as Record<string, unknown>;
    if (!isRecord(p)) return "涂毒备战须为对象。";
    if (p.kind !== "seal" && p.kind !== "dot") return "涂毒备战种类非法。";
    if (p.dotPct !== undefined && !isNumInRange(p.dotPct, 1, 100)) {
      return "涂毒备战断肠毒百分比超出合法范围。";
    }
    if (typeof p.label !== "string" || p.label.length > 64) return "涂毒备战名称非法。";
  }

  // 丹毒（2026-12-08 审计 6-中-11）：0–200，客户端服丹后钳制于此区间
  // （PILL_TOXICITY_BLOCK_THRESHOLD=200；≥200 禁止服丹）。
  if (s.pillToxicity !== undefined && !isNumInRange(s.pillToxicity, 0, 200)) {
    return "丹毒超出合法范围（0–200）。";
  }

  // 终身限次丹药服用计数（2026-12-08 审计 6-中-11 / 1-L2）：只有
  // PILL_LIFETIME_LIMITS 的 9 种丹会产生计数，计数不得超过各丹终身限次；
  // 无终身限次的丹药不应出现计数。
  if (s.pillUseCounts !== undefined) {
    if (!isRecord(s.pillUseCounts)) return "丹药终身服用计数须为对象。";
    const entries = Object.entries(s.pillUseCounts);
    if (entries.length > 64) return "丹药终身服用计数条目过多。";
    for (const [pillId, count] of entries) {
      const limit = PILL_LIFETIME_LIMITS[pillId];
      if (limit === undefined) return `丹药 ${pillId} 无终身限次，不应有服用计数。`;
      if (!isIntInRange(count, 0, limit)) {
        return `丹药 ${pillId} 终身服用次数超出上限 ${limit}。`;
      }
    }
  }

  // 主线已领节点（2026-12-08 审计 6-中-11）：须为 MAIN_STORY_NODES 的
  // 合法 id（main_001–main_028，共 28 节点），不得重复、不得冒领不存在的节点。
  if (s.mainStoryClaimed !== undefined) {
    if (!Array.isArray(s.mainStoryClaimed)) return "主线已领节点须为数组。";
    if (s.mainStoryClaimed.length > 28) return "主线已领节点数量超出上限 28。";
    const seen = new Set<string>();
    for (const nodeId of s.mainStoryClaimed) {
      if (typeof nodeId !== "string" || !MAIN_STORY_NODE_IDS.has(nodeId)) {
        return `主线已领节点 ${String(nodeId)} 非法。`;
      }
      if (seen.has(nodeId)) return `主线节点 ${nodeId} 重复领取。`;
      seen.add(nodeId);
    }
  }

  // 本命法宝：品阶 0–4（5 档），等级 ≤ 品阶强化上限（凡器+3 / 灵器+5 / 法宝+7 / 古宝+9 / 仙器+12），
  // 攻/防加成 ≤ 296，渡劫庇护 ≤ 20
  const art = s.artifact as Record<string, unknown>;
  if (!isIntInRange(art.tierIndex, 0, 4)) return "本命法宝品阶须为 0–4。";
  if (!isIntInRange(art.level, 0, SAVE_NUM_LIMITS.artifactLevel)) {
    return `本命法宝等级超出上限 ${SAVE_NUM_LIMITS.artifactLevel}。`;
  }
  if ((art.level as number) > ARTIFACT_TIER_LEVEL_CAPS[art.tierIndex as number]) {
    return `本命法宝等级超出品阶强化上限 ${ARTIFACT_TIER_LEVEL_CAPS[art.tierIndex as number]}。`;
  }
  if (!isNumInRange(art.attackBonus, 0, SAVE_NUM_LIMITS.artifactBonus)) return "本命法宝攻击加成超出上限。";
  if (!isNumInRange(art.defenseBonus, 0, SAVE_NUM_LIMITS.artifactBonus)) return "本命法宝防御加成超出上限。";
  if (!isNumInRange(art.tribulationWard, 0, SAVE_NUM_LIMITS.artifactWard)) return "本命法宝渡劫庇护超出上限。";

  // 法装：前端硬上限 10 级（App.tsx 多处 Math.min(10, level + 1)）
  if (s.gear !== undefined) {
    if (!isRecord(s.gear)) return "法装须为对象。";
    const entries = Object.entries(s.gear);
    if (entries.length > 64) return "法装条目过多。";
    for (const [id, raw] of entries) {
      if (!isRecord(raw) || !isIntInRange(raw.level, 0, SAVE_NUM_LIMITS.gearLevel)) {
        return `法装 ${id} 等级超出上限 ${SAVE_NUM_LIMITS.gearLevel}。`;
      }
    }
  }

  // 灵宝：重数上限 +9（MAX_TREASURE_LEVEL）
  if (s.treasures !== undefined) {
    if (!isRecord(s.treasures)) return "灵宝须为对象。";
    const entries = Object.entries(s.treasures);
    if (entries.length > 64) return "灵宝条目过多。";
    for (const [id, raw] of entries) {
      if (!isRecord(raw) || !isIntInRange(raw.level, 0, SAVE_NUM_LIMITS.treasureLevel)) {
        return `灵宝 ${id} 等级超出上限 ${SAVE_NUM_LIMITS.treasureLevel}。`;
      }
    }
  }

  // 灵宠：等级 ≤ 999，经验 ≤ 99,900（单级需求 level×100，999 级为 99,900）
  if (s.pets !== undefined) {
    if (!isRecord(s.pets)) return "灵宠须为对象。";
    const entries = Object.entries(s.pets);
    if (entries.length > 64) return "灵宠条目过多。";
    for (const [id, raw] of entries) {
      if (!isRecord(raw)) return `灵宠 ${id} 须为对象。`;
      if (!isIntInRange(raw.level, 0, SAVE_NUM_LIMITS.petLevel)) {
        return `灵宠 ${id} 等级超出上限 ${SAVE_NUM_LIMITS.petLevel}。`;
      }
      if (raw.exp !== undefined && !isIntInRange(raw.exp, 0, SAVE_NUM_LIMITS.petExp)) {
        return `灵宠 ${id} 经验超出上限 ${SAVE_NUM_LIMITS.petExp}。`;
      }
    }
  }

  // 经脉：8 条经脉，每条硬上限 10 级（MERIDIANS_CATALOG maxLevel: 10）
  const errMeridians = checkIntRecord(s.meridians, "meridians", 16, 0, 10);
  if (errMeridians) return errMeridians;

  // 试炼层数 / 秘境通关次数 / 遗址
  const errTrial = checkIntRecord(s.trialFloors, "trialFloors", 8, 0, SAVE_NUM_LIMITS.towerFloor);
  if (errTrial) return errTrial;
  const errClears = checkIntRecord(s.secretRealmClears, "secretRealmClears", 64, 0, SAVE_NUM_LIMITS.secretRealmClears);
  if (errClears) return errClears;
  if (s.ancientRuins !== undefined) {
    if (!isRecord(s.ancientRuins)) return "遗址须为对象。";
    const entries = Object.entries(s.ancientRuins);
    if (entries.length > 64) return "遗址条目过多。";
    for (const [id, raw] of entries) {
      if (!isRecord(raw)) return `遗址 ${id} 须为对象。`;
      if (!isNumInRange(raw.progress, 0, 100)) return `遗址 ${id} 探索进度超出 0–100。`;
      if (raw.clears !== undefined && !isIntInRange(raw.clears, 0, SAVE_NUM_LIMITS.ruinClears)) {
        return `遗址 ${id} 通关次数超出上限。`;
      }
    }
  }

  // 道侣：好感 ≤ 100,000，境界 0–51，对话记录 ≤ 500 条
  if (s.companions !== undefined) {
    if (!isRecord(s.companions)) return "道侣须为对象。";
    const entries = Object.entries(s.companions);
    if (entries.length > 64) return "道侣条目过多。";
    for (const [id, raw] of entries) {
      if (!isRecord(raw)) return `道侣 ${id} 须为对象。`;
      if (raw.affinity !== undefined && !isIntInRange(raw.affinity, 0, SAVE_NUM_LIMITS.companionAffinity)) {
        return `道侣 ${id} 好感超出上限 ${SAVE_NUM_LIMITS.companionAffinity}。`;
      }
      if (raw.realmIndex !== undefined && !isIntInRange(raw.realmIndex, 0, MAX_REALM_INDEX)) {
        return `道侣 ${id} 境界序号非法。`;
      }
      if (raw.history !== undefined && (!Array.isArray(raw.history) || raw.history.length > 500)) {
        return `道侣 ${id} 对话记录过长。`;
      }
    }
  }

  // 数组字段
  if (s.learnedTechniques !== undefined) {
    if (!Array.isArray(s.learnedTechniques) || s.learnedTechniques.length > 64) {
      return "已学功法数量过多。";
    }
    for (const t of s.learnedTechniques) {
      if (typeof t !== "string" || t.length > 64) return "已学功法存在非法条目。";
    }
  }
  if (s.chronicles !== undefined) {
    if (!Array.isArray(s.chronicles) || s.chronicles.length > 2000) return "修仙编年条目过多。";
  }

  // 时间戳字段（0 表示从未发生）
  const now = Date.now();
  for (const key of ["lastTowerSweepAt", "lastSecretRealmAt", "lastGatherAt", "lastRuinAt", "lastDivinationAt", "lastCultivationPillAt"]) {
    const err = checkTimestamp(s[key], key, now);
    if (err) return err;
  }
  if (s.lastTrialSweepAt !== undefined) {
    if (!isRecord(s.lastTrialSweepAt)) return "字段 lastTrialSweepAt 须为对象。";
    for (const [id, v] of Object.entries(s.lastTrialSweepAt)) {
      const err = checkTimestamp(v, `lastTrialSweepAt.${id}`, now);
      if (err) return err;
    }
  }
  if (s.activeFortune !== undefined && s.activeFortune !== null) {
    if (!isRecord(s.activeFortune)) return "字段 activeFortune 须为对象。";
    const err = checkTimestamp(
      (s.activeFortune as Record<string, unknown>).expiresAt,
      "activeFortune.expiresAt",
      now
    );
    if (err) return err;
  }

  return null;
}

function validateSavePayload(rawState: unknown): rawState is Record<string, unknown> {
  return getSaveValidationError(rawState) === null;
}

async function createSession(
  username: string,
  env: Env
): Promise<{ token: string; expiresAt: number }> {
  const token = generateSessionToken();
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  if (env.DB) {
    await env.DB.prepare(
      "INSERT INTO sessions (token, username, expires_at, created_at) VALUES (?, ?, ?, ?)"
    )
      .bind(token, username, expiresAt, now)
      .run();
  }

  if (env.KV) {
    try {
      await env.KV.put(`session:${token}`, JSON.stringify({ username, expiresAt }), {
        expirationTtl: SESSION_TTL_SECONDS,
      });
    } catch {
      // Non-fatal KV cache write
    }
  }

  return { token, expiresAt };
}

async function extendSession(
  token: string,
  username: string,
  currentExpiresAt: number,
  env: Env
): Promise<number> {
  const now = Date.now();
  // Throttle writes slightly so bursts don't hammer D1/KV on every second, still keeping 24h sliding window accurate within 60s
  if (currentExpiresAt - now >= SESSION_TTL_MS - SLIDE_REFRESH_INTERVAL_MS) {
    return currentExpiresAt;
  }
  const nextExpiresAt = now + SESSION_TTL_MS;
  if (env.DB) {
    await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token = ?")
      .bind(nextExpiresAt, token)
      .run()
      .catch(() => {});
  }
  if (env.KV) {
    await env.KV
      .put(`session:${token}`, JSON.stringify({ username, expiresAt: nextExpiresAt }), {
        expirationTtl: SESSION_TTL_SECONDS,
      })
      .catch(() => {});
  }
  return nextExpiresAt;
}

async function authenticateRequest(
  request: Request,
  env: Env
): Promise<{ username: string; expiresAt: number } | null> {
  const authHeader = request.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) return null;

  const now = Date.now();

  if (env.KV) {
    try {
      const cached = (await env.KV.get(`session:${token}`, "json")) as {
        username?: string;
        expiresAt?: number;
      } | null;
      if (cached?.username && typeof cached.expiresAt === "number") {
        if (cached.expiresAt <= now) {
          if (env.KV.delete) await env.KV.delete(`session:${token}`).catch(() => {});
          if (env.DB) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run().catch(() => {});
          return null;
        }
        const renewed = await extendSession(token, cached.username, cached.expiresAt, env);
        return { username: cached.username, expiresAt: renewed };
      }
    } catch {
      // Fallback to D1
    }
  }

  if (!env.DB) return null;
  const row = await env.DB.prepare("SELECT token, username, expires_at FROM sessions WHERE token = ?")
    .bind(token)
    .first<SessionRow>();

  if (!row || row.expires_at <= now) {
    if (row && env.DB) {
      await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run().catch(() => {});
    }
    return null;
  }

  const renewed = await extendSession(token, row.username, row.expires_at, env);
  if (env.KV && renewed === row.expires_at) {
    try {
      const ttlSeconds = Math.max(60, Math.floor((renewed - now) / 1000));
      await env.KV.put(
        `session:${token}`,
        JSON.stringify({ username: row.username, expiresAt: renewed }),
        { expirationTtl: ttlSeconds }
      );
    } catch {
      // Non-fatal
    }
  }

  return { username: row.username, expiresAt: renewed };
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ error: "云端数据库 D1 尚未绑定。" }, 503);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (!raw || raw.length > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ error: "请求体积异常或为空。" }, 413);
    }
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "请求体非合法 JSON。" }, 400);
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!USERNAME_RE.test(username)) {
    return jsonResponse({ error: "账号须为 3-24 位中文、字母、数字、下划线或短横线。" }, 400);
  }
  if (password.length < 6 || password.length > 64) {
    return jsonResponse({ error: "密码长度须在 6 至 64 位之间。" }, 400);
  }

  const existing = await env.DB.prepare("SELECT username FROM accounts WHERE username = ?")
    .bind(username)
    .first<{ username: string }>();

  if (existing) {
    return jsonResponse({ error: "该道友账号已被注册，请更换账号或直接登录。" }, 409);
  }

  const passwordHash = await hashPassword(password);
  const now = Date.now();

  let daoName = "";
  let realmName = "";
  let payload = "";
  let savedState: Record<string, unknown> | null = null;

  if (body.initialState !== undefined && body.initialState !== null) {
    const initialErr = getSaveValidationError(body.initialState);
    if (initialErr) {
      return jsonResponse({ error: `初始存档校验失败：${initialErr}` }, 400);
    }
    savedState = body.initialState as Record<string, unknown>;
    daoName = sanitizeText(savedState.name, "无名散修", 24);
    realmName = sanitizeText(body.realmName, "未知境界", 32);
    payload = JSON.stringify(savedState);
  }

  try {
    await env.DB.prepare(
      `INSERT INTO accounts (username, password_hash, dao_name, realm_name, payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(username, passwordHash, daoName, realmName, payload, now, now)
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toUpperCase().includes("UNIQUE")) {
      return jsonResponse({ error: "该道友账号已被注册，请更换账号或直接登录。" }, 409);
    }
    throw err;
  }

  // 第 9 步存档签名：注册带初始存档时一并签发。签名列由
  // migrations/0003_save_signature.sql 提供；若该迁移尚未应用，
  // UPDATE 会抛错并被吞掉（KV 缓存仍带签名），注册本身不受影响。
  const initialSignature =
    isSaveSigningEnabled(env) && savedState
      ? await signSaveState(env.SAVE_SIGNING_SECRET as string, savedState)
      : null;
  if (initialSignature) {
    try {
      await env.DB.prepare(
        "UPDATE accounts SET save_signature = ?, legacy_unsigned_save_accepted = ? WHERE username = ?"
      )
        .bind(initialSignature, 0, username)
        .run();
    } catch {
      // Non-fatal: signature columns not yet migrated.
    }
  }

  if (env.KV && savedState) {
    try {
      await env.KV.put(
        `account_save:${username}`,
        JSON.stringify({
          daoName,
          realmName,
          updatedAt: now,
          state: savedState,
          signature: initialSignature,
          legacyUnsignedSaveAccepted: 0,
        }),
        { expirationTtl: 86400 }
      );
    } catch {
      // Non-fatal
    }
  }

  const { token, expiresAt } = await createSession(username, env);
  return jsonResponse({
    ok: true,
    token,
    username,
    expiresAt,
    hasSave: Boolean(savedState),
    daoName,
    realmName,
    updatedAt: now,
    state: savedState,
    signature: initialSignature,
  });
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ error: "云端数据库 D1 尚未绑定。" }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "请求体非合法 JSON。" }, 400);
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!USERNAME_RE.test(username) || password.length < 6 || password.length > 64) {
    return jsonResponse({ error: "账号或密码格式有误。" }, 400);
  }

  // 第 9 步登录失败锁定：同一 IP+用户名连续失败 5 次后锁定 15 分钟。
  // 锁中文案不透露账号是否存在；格式错误（400）不计入失败。
  const lockKey = loginLockoutKey(getClientIp(request), username);
  const lockRecord = await getLoginLockout(env, lockKey);
  if (lockRecord && isLoginLocked(lockRecord, Date.now())) {
    return jsonResponse({ error: "登录尝试过于频繁，请 15 分钟后再试。" }, 429);
  }

  const row = await env.DB.prepare(
    "SELECT username, password_hash, dao_name, realm_name, payload, updated_at, save_signature, legacy_unsigned_save_accepted FROM accounts WHERE username = ?"
  )
    .bind(username)
    .first<AccountRow>();

  if (!row) {
    await setLoginLockout(env, lockKey, recordLoginFailure(lockRecord, Date.now()));
    return jsonResponse({ error: "道友账号或密码有误，请核对后重试。" }, 401);
  }

  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) {
    await setLoginLockout(env, lockKey, recordLoginFailure(lockRecord, Date.now()));
    return jsonResponse({ error: "道友账号或密码有误，请核对后重试。" }, 401);
  }
  // 成功登录清零该 IP+用户名的失败计数。
  await setLoginLockout(env, lockKey, null);

  const { token, expiresAt } = await createSession(row.username, env);

  // Try KV cache first for game state, fallback to D1 row
  let state: unknown = null;
  let daoName = row.dao_name;
  let realmName = row.realm_name;
  let updatedAt = row.updated_at;
  let source = "d1";
  // 第 9 步存档签名：只返回签名验过的存档；签名对不上视为损坏，不返回该份。
  let loginSignature: string | null = row.save_signature ?? null;

  if (env.KV) {
    try {
      const cached = (await env.KV.get(`account_save:${row.username}`, "json")) as {
        daoName?: string;
        realmName?: string;
        updatedAt?: number;
        state?: unknown;
        signature?: string | null;
      } | null;
      if (cached?.state && validateSavePayload(cached.state)) {
        let cachedOk = true;
        if (isSaveSigningEnabled(env) && cached.signature) {
          cachedOk = await verifySaveSignature(
            env.SAVE_SIGNING_SECRET as string,
            cached.state,
            cached.signature
          );
        }
        if (cachedOk) {
          state = cached.state;
          daoName = cached.daoName ?? daoName;
          realmName = cached.realmName ?? realmName;
          updatedAt = cached.updatedAt ?? updatedAt;
          source = "kv";
          loginSignature = cached.signature ?? row.save_signature ?? null;
        }
      }
    } catch {
      // ignore
    }
  }

  if (!state && row.payload) {
    try {
      const parsed = JSON.parse(row.payload);
      if (validateSavePayload(parsed)) {
        let payloadOk = true;
        if (isSaveSigningEnabled(env) && row.save_signature) {
          payloadOk = await verifySaveSignature(
            env.SAVE_SIGNING_SECRET as string,
            parsed,
            row.save_signature
          );
        }
        if (payloadOk) {
          state = parsed;
          loginSignature = row.save_signature ?? null;
          if (env.KV) {
            env.KV
              .put(
                `account_save:${row.username}`,
                JSON.stringify({
                  daoName,
                  realmName,
                  updatedAt,
                  state,
                  signature: loginSignature,
                  legacyUnsignedSaveAccepted:
                    row.legacy_unsigned_save_accepted === 1 ? 1 : 0,
                }),
                { expirationTtl: 86400 }
              )
              .catch(() => {});
          }
        }
      }
    } catch {
      // corrupt payload ignored
    }
  }

  return jsonResponse({
    ok: true,
    token,
    username: row.username,
    expiresAt,
    hasSave: Boolean(state),
    daoName,
    realmName,
    updatedAt,
    state,
    signature: loginSignature,
    source,
  });
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get("Authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice("Bearer ".length).trim();
    if (/^[a-f0-9]{64}$/.test(token)) {
      if (env.DB) {
        await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
      }
      if (env.KV && env.KV.delete) {
        await env.KV.delete(`session:${token}`).catch(() => {});
      }
    }
  }
  return jsonResponse({ ok: true });
}

async function handleSessionCheck(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: "超过1天未登录或登录态已过期，请重新登录。" }, 401);
  }
  return jsonResponse({ ok: true, username: auth.username, expiresAt: auth.expiresAt });
}

async function handleGetAccountSave(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: "尚未登录或超过1天未活动，请重新登录。" }, 401);
  }
  const { username, expiresAt } = auth;
  if (!env.DB) {
    return jsonResponse({ error: "云端数据库 D1 尚未绑定。" }, 503);
  }

  if (env.KV) {
    try {
      const cached = (await env.KV.get(`account_save:${username}`, "json")) as {
        daoName: string;
        realmName: string;
        updatedAt: number;
        state: unknown;
        signature?: string | null;
      } | null;
      if (cached && validateSavePayload(cached.state)) {
        // 第 9 步：缓存签名的存档先验签，对不上则回落到 D1（缓存可能过期/损坏）。
        let cachedOk = true;
        if (isSaveSigningEnabled(env) && cached.signature) {
          cachedOk = await verifySaveSignature(
            env.SAVE_SIGNING_SECRET as string,
            cached.state,
            cached.signature
          );
        }
        if (cachedOk) {
          return jsonResponse({
            ...cached,
            username,
            expiresAt,
            hasSave: true,
            signature: cached.signature ?? null,
            source: "kv",
          });
        }
      }
    } catch {
      // Fallback to D1
    }
  }

  const row = await env.DB.prepare(
    "SELECT username, dao_name, realm_name, payload, updated_at, save_signature, legacy_unsigned_save_accepted FROM accounts WHERE username = ?"
  )
    .bind(username)
    .first<AccountRow>();

  if (!row) {
    return jsonResponse({ error: "账户不存在。" }, 404);
  }

  if (!row.payload) {
    return jsonResponse({
      username: row.username,
      hasSave: false,
      daoName: row.dao_name,
      realmName: row.realm_name,
      updatedAt: row.updated_at,
      state: null,
      signature: null,
      source: "d1",
    });
  }

  let parsedState: unknown = null;
  try {
    parsedState = JSON.parse(row.payload);
  } catch {
    return jsonResponse({ error: "云端存档数据损坏。" }, 500);
  }

  // 第 9 步：D1 存量签名的存档先验签，对不上视为云端存档数据损坏。
  if (isSaveSigningEnabled(env) && row.save_signature) {
    const storedOk = await verifySaveSignature(
      env.SAVE_SIGNING_SECRET as string,
      parsedState,
      row.save_signature
    );
    if (!storedOk) {
      return jsonResponse({ error: "云端存档数据损坏。" }, 500);
    }
  }

  const record = {
    daoName: row.dao_name,
    realmName: row.realm_name,
    updatedAt: row.updated_at,
    state: parsedState,
    signature: row.save_signature ?? null,
    legacyUnsignedSaveAccepted: row.legacy_unsigned_save_accepted === 1 ? 1 : 0,
  };

  if (env.KV) {
    try {
      await env.KV.put(`account_save:${username}`, JSON.stringify(record), {
        expirationTtl: 86400,
      });
    } catch {
      // Non-fatal
    }
  }

  return jsonResponse({ ...record, username, expiresAt, hasSave: true, source: "d1" });
}

async function handlePutAccountSave(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return jsonResponse({ error: "尚未登录或超过1天未活动，请重新登录。" }, 401);
  }
  const { username, expiresAt } = auth;
  if (!env.DB) {
    return jsonResponse({ error: "云端数据库 D1 尚未绑定。" }, 503);
  }

  const rawText = await request.text();
  if (!rawText || rawText.length > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: "存档体积过大或内容为空。" }, 413);
  }

  let body: { state?: unknown; realmName?: unknown };
  try {
    body = JSON.parse(rawText) as { state?: unknown; realmName?: unknown };
  } catch {
    return jsonResponse({ error: "请求体非合法 JSON。" }, 400);
  }

  const saveErr = getSaveValidationError(body?.state);
  if (saveErr) {
    return jsonResponse({ error: `存档结构校验失败：${saveErr}` }, 400);
  }

  const stateObj = body.state as Record<string, unknown>;
  const presentedSignature = (body as { signature?: unknown }).signature;

  // 第 9 步存档签名：验客户端出示的上一次签发签名（对“服务端存着的上一次
  // 存档体”有效）。无签名的旧档接受一次并在下次保存时补签名（迁移窗口，
  // 详见 shared/save-signing.ts 的 checkPresentedSignature）。
  // 先读存量记录：KV 缓存优先，D1 兜底（同时取签名列与迁移宽容标志）。
  let storedState: unknown = null;
  let storedSignature: string | null = null;
  let legacyGraceConsumed = false;
  if (env.KV) {
    try {
      const cached = (await env.KV.get(`account_save:${username}`, "json")) as {
        state?: unknown;
        signature?: string | null;
        legacyUnsignedSaveAccepted?: number;
      } | null;
      if (cached?.state) {
        storedState = cached.state;
        storedSignature = cached.signature ?? null;
        // 迁移宽容标志同时存在 KV 缓存里（只读 D1 标志会在 KV 命中时被绕过）。
        legacyGraceConsumed = cached.legacyUnsignedSaveAccepted === 1;
      }
    } catch {
      // Fallback to D1
    }
  }
  if (storedState === null) {
    try {
      const storedRow = await env.DB.prepare(
        "SELECT payload, save_signature, legacy_unsigned_save_accepted FROM accounts WHERE username = ?"
      )
        .bind(username)
        .first<AccountRow>();
      if (storedRow?.payload) {
        try {
          storedState = JSON.parse(storedRow.payload);
        } catch {
          storedState = null;
        }
        storedSignature = storedRow.save_signature ?? null;
        legacyGraceConsumed = storedRow.legacy_unsigned_save_accepted === 1;
      }
    } catch {
      // 读不到存量记录时按“首存”处理（接受一次，见下）。
    }
  }
  if (isSaveSigningEnabled(env) && storedState !== null && storedSignature) {
    const expected = await signSaveState(env.SAVE_SIGNING_SECRET as string, storedState);
    const verdict = checkPresentedSignature({
      signingEnabled: true,
      storedSignature,
      presentedSignature,
      expectedSignature: expected,
      legacyGraceConsumed,
    });
    if (!verdict.ok) {
      return jsonResponse({ error: "存档签名校验失败，请重新登录后同步存档。" }, 400);
    }
    legacyGraceConsumed = verdict.consumeGrace ? true : false;
  }

  const daoName = sanitizeText(stateObj.name, "无名散修", 24);
  const realmName = sanitizeText(body.realmName, "未知境界", 32);
  const updatedAt = Date.now();
  const serializedState = JSON.stringify(stateObj);
  // 签发新签名随响应返回，前端保管并在下次保存时出示。
  const newSignature = isSaveSigningEnabled(env)
    ? await signSaveState(env.SAVE_SIGNING_SECRET as string, stateObj)
    : null;

  try {
    await env.DB.prepare(
      `UPDATE accounts
       SET dao_name = ?, realm_name = ?, payload = ?, updated_at = ?,
           save_signature = ?, legacy_unsigned_save_accepted = ?
       WHERE username = ?`
    )
      .bind(
        daoName,
        realmName,
        serializedState,
        updatedAt,
        newSignature,
        legacyGraceConsumed ? 1 : 0,
        username
      )
      .run();
  } catch {
    // 签名列尚未随 migrations/0003 应用时回落到旧版 UPDATE，存档本身不受影响。
    await env.DB.prepare(
      `UPDATE accounts
       SET dao_name = ?, realm_name = ?, payload = ?, updated_at = ?
       WHERE username = ?`
    )
      .bind(daoName, realmName, serializedState, updatedAt, username)
      .run();
  }

  if (env.KV) {
    try {
      await env.KV.put(
        `account_save:${username}`,
        JSON.stringify({
          daoName,
          realmName,
          updatedAt,
          state: stateObj,
          signature: newSignature,
          legacyUnsignedSaveAccepted: legacyGraceConsumed ? 1 : 0,
        }),
        { expirationTtl: 86400 }
      );
    } catch {
      // Non-fatal
    }
  }

  return jsonResponse({
    ok: true,
    username,
    daoName,
    realmName,
    updatedAt,
    expiresAt,
    signature: newSignature,
  });
}

async function handleCompanionChat(request: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return jsonResponse({ error: "请求格式错误。" }, 400);
  }

  const companionName = sanitizeText(body.companionName, "苏清弦", 24);
  const companionTitle = sanitizeText(body.companionTitle, "竹林琴仙", 32);
  const companionPersonality = sanitizeText(body.companionPersonality, "清冷温婉，擅音律剑意", 120);
  const affinity = sanitizeNumber(body.affinity, 20, 0, 1000);
  const playerName = sanitizeText(body.playerName, "道友", 24);
  const playerRealm = sanitizeText(body.playerRealm, "炼气期", 24);
  const playerSect = sanitizeText(body.playerSect, "散修", 24);
  const userMessage = sanitizeText(body.userMessage, "今日修行颇有疑惑，特来请教道友。", 200);

  // Gemini 调用见 shared/gemini.ts（与 server.ts 共用）：
  // 模型 gemini-2.5-flash，单次 10 秒超时，仅超时/5xx 重试 1 次，
  // 未配 key 返回 503，其余上游/解析失败统一返回 502。
  const result = await callGeminiCompanion(
    {
      companionName,
      companionTitle,
      companionPersonality,
      affinity,
      playerName,
      playerRealm,
      playerSect,
      userMessage,
    },
    env.GEMINI_API_KEY
  );
  if (!result.ok) {
    return jsonResponse({ error: result.error }, result.status);
  }
  return jsonResponse(result.data);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        d1Bound: Boolean(env.DB),
        kvBound: Boolean(env.KV),
      });
    }

    // 基础限流（第 9 步改为 KV 持久化计数）：注册 / 登录 / 存档写入，
    // 同一 IP 每分钟最多 10 次，超限 429。阈值不变，只换存储层。
    const isAuthWrite =
      (url.pathname === "/api/auth/register" || url.pathname === "/api/auth/login") &&
      request.method === "POST";
    const isSaveWrite = url.pathname === "/api/account/save" && request.method === "PUT";
    if (
      (isAuthWrite || isSaveWrite) &&
      !(await checkRateLimitKeyed(env, `auth:${getClientIp(request)}`, RATE_LIMIT_MAX_REQUESTS))
    ) {
      return jsonResponse({ error: "操作过于频繁，请稍后再试（每分钟最多 10 次）。" }, 429);
    }

    if (url.pathname === "/api/auth/register" && request.method === "POST") {
      return handleRegister(request, env);
    }
    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      return handleLogin(request, env);
    }
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      return handleLogout(request, env);
    }
    if (url.pathname === "/api/auth/session" && request.method === "GET") {
      return handleSessionCheck(request, env);
    }
    if (url.pathname === "/api/account/save") {
      if (request.method === "GET") {
        return handleGetAccountSave(request, env);
      }
      if (request.method === "PUT") {
        return handlePutAccountSave(request, env);
      }
      return jsonResponse({ error: "Method Not Allowed" }, 405);
    }

    // 无鉴权仙牒存档接口已下线（P0 安全整改）：任何人凭口令即可读写他人存档。
    // 存档统一走登录态归属账号的 /api/account/save；旧端点返回 410 Gone。
    if (url.pathname.startsWith("/api/save/")) {
      return jsonResponse(
        { error: "无鉴权仙牒存档接口已下线，请登录账号后使用 /api/account/save。" },
        410
      );
    }

    if (url.pathname === "/api/companion/chat" && request.method === "POST") {
      // 第 9 步道友论道限流：每账号每分钟 5 次、每 IP 每分钟 20 次，超限 429。
      // 未登录的请求只计 IP 桶；登录态请求两个桶都须通过。
      // authenticateRequest 失败仅返回 null，不抛错、不拦截未登录论道。
      const chatAuth = await authenticateRequest(request, env);
      if (
        chatAuth &&
        !(await checkRateLimitKeyed(
          env,
          `chat:acct:${chatAuth.username}`,
          CHAT_ACCOUNT_LIMIT_PER_MINUTE
        ))
      ) {
        return jsonResponse(
          { error: "论道过于频繁，请稍后再试（每位道友每分钟最多 5 次）。" },
          429
        );
      }
      if (
        !(await checkRateLimitKeyed(
          env,
          `chat:ip:${getClientIp(request)}`,
          CHAT_IP_LIMIT_PER_MINUTE
        ))
      ) {
        return jsonResponse(
          { error: "论道过于频繁，请稍后再试（同一网络每分钟最多 20 次）。" },
          429
        );
      }
      return handleCompanionChat(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
