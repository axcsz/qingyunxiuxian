/**
 * 青云问道录 · 本地开发服务器（Express）。
 *
 * 本文件是 worker/index.ts（Cloudflare Worker，生产后端）的本地开发镜像，
 * 不是第二套后端：改业务逻辑只改 worker/index.ts，再同步到这里。
 *
 * 合一方式（见 BACKEND.md）：
 * - Gemini 道友论道：与 worker 共用 shared/gemini.ts 的同一份实现
 *   （模型 gemini-2.5-flash、单次 10 秒超时、仅超时/5xx 重试 1 次、
 *   解析失败统一 502）。本文件不再使用 @google/genai SDK。
 * - 鉴权 / 存档：存储后端不同无法共用代码——生产用 D1 + KV，
 *   本地用进程内 Map（localAccounts / localSessions，重启即失）。
 *   除存储层外，校验规则（getSaveValidationError、REALM_REQUIRED_CULTIVATION、
 *   SAVE_NUM_LIMITS）、限流（同 IP 每分钟 10 次）、错误文案与状态码
 *   与 worker/index.ts 保持逐字一致；改其中一端须同步另一端。
 * - 无鉴权仙牒存档 /api/save/* 两端均已下线，统一返回 410 Gone，
 *   存档只走登录态归属账号的 /api/account/save。
 * - 密码存储：PBKDF2（100_000 次，SHA-256），与 worker 的 WebCrypto
 *   实现参数一致；本文件不改动密码存储逻辑。
 * - 本地开发必需的最小逻辑：Vite 中间件（开发）/ dist 静态托管（生产）。
 */
import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { callGeminiCompanion } from "./shared/gemini";
import {
  checkPresentedSignature,
  isSigningConfigured,
  signSaveState,
  verifySaveSignature,
} from "./shared/save-signing";
import {
  isLoginLocked,
  recordLoginFailure,
  type LoginLockoutRecord,
} from "./shared/login-lockout";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function sanitizeText(value: unknown, fallback: string, maxLen = 120): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function sanitizeNumber(value: unknown, fallback: number, min = 0, max = 999999): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fa5-]{3,24}$/;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

interface LocalAccountRecord {
  username: string;
  passwordHash: string;
  daoName: string;
  realmName: string;
  updatedAt: number;
  state: Record<string, unknown> | null;
  /** 服务端上一次签发给该账号的存档签名（未配密钥或未签发时为 null）。 */
  saveSignature: string | null;
  /** 该账号是否已消耗过一次“无签名保存”的迁移宽容（见第 9 步签名设计）。 */
  legacyUnsignedSaveAccepted: boolean;
}

const localAccounts = new Map<string, LocalAccountRecord>();
const localSessions = new Map<string, { username: string; expiresAt: number }>();

function hashPasswordNode(password: string, saltHex?: string): string {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, "sha256");
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

function verifyPasswordNode(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2 || !/^[a-f0-9]{32}$/.test(parts[0]) || !/^[a-f0-9]{64}$/.test(parts[1])) {
    return false;
  }
  const computed = hashPasswordNode(password, parts[0]);
  const expectedBuf = Buffer.from(parts[1], "hex");
  const actualBuf = Buffer.from(computed.split(":")[1] ?? "", "hex");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

// ---------------------------------------------------------------------------
// 存档安全校验（P0）与基础限流
// 数值上限依据见 SECURITY.md：以游戏内可达最大值为基准再留足余量，
// 防止伪造请求直接刷数值；正常游玩的存档不会触顶。
// 与 worker/index.ts 中的校验保持一致（两端独立部署，故重复实现）。
// ---------------------------------------------------------------------------

// REALM_STAGES（src/data/cultivationData.ts）52 阶修为需求，按阶序号排列。
const REALM_REQUIRED_CULTIVATION: readonly number[] = [
  2426, 3032, 5455, 6819, 8576, 13972, 17465, 21963, 33806, 42258,
  44371, 46590, 50036, 62545, 89336, 111670, 139587, 176212, 220265, 294389,
  971153, 1213941, 1531181, 1892143, 3442234, 5583037, 6906966, 8474742, 13214015, 19243305,
  26812295, 32954145, 34601853, 36331946, 39730180, 48962184, 51410294, 53980809, 56679850, 60434637,
  63456369, 66629188, 69960648, 83640674, 87822708, 92213844, 96824537, 110674401, 116208122, 122018529,
  128119456, 138849580,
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
// 其余丹药出现计数即为改档。与 worker/index.ts 保持一致。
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

// 限流：同一 IP 每分钟最多 10 次（注册 / 登录 / 存档写入），超限 429。
// 本地版是同步内存实现，读-改-写之间无 await，不存在 worker 端 6-R3 的
// KV 竞态；worker/index.ts 的同名函数以在途链串行化同 key 调用。
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const rateLimitBuckets = new Map<string, { count: number; windowStart: number }>();

// 存档签名（第 9 步）：服务端保存时用该密钥对存档体做 HMAC-SHA256 签名，
// 下次保存时验签。未配置（或短于 16 位）时退回只做范围校验，不拒绝存档，
// 仅在启动时打一条警告。密钥绝不写进代码，见 .env.example 占位符。
const SAVE_SIGNING_SECRET = process.env.SAVE_SIGNING_SECRET ?? "";
const SAVE_SIGNING_ENABLED = isSigningConfigured(SAVE_SIGNING_SECRET);

// 道友论道限流（第 9 步）：每账号每分钟 5 次、每 IP 每分钟 20 次，超限 429。
// Gemini 调用要花钱，比注册/登录更严；两个桶都须通过。
const CHAT_ACCOUNT_LIMIT_PER_MINUTE = 5;
const CHAT_IP_LIMIT_PER_MINUTE = 20;

// 登录失败锁定（第 9 步）：同一 IP+用户名连续失败 5 次后锁定 15 分钟。
// 本地端用进程内 Map（重启即失）；worker 端优先用 KV 持久化。
const loginLockoutRecords = new Map<string, LoginLockoutRecord>();

function loginLockoutKey(ip: string, username: string): string {
  return `${ip}:${username}`;
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === "string"
      ? forwarded.split(",")[0]?.trim()
      : undefined;
  return first || req.ip || req.socket.remoteAddress || "unknown";
}

/**
 * 通用固定窗口限流（第 9 步泛化）：同一 key 在 60 秒窗口内最多 max 次。
 * 原 checkRateLimit(ip) 是本函数的 max=10、key=`auth:${ip}` 特化；
 * 道友论道复用同一份实现，不另写一套（key=`chat:acct:${username}` / `chat:ip:${ip}`）。
 */
function checkRateLimitKeyed(key: string, max: number): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 5000) {
    for (const [bucketKey, bucket] of rateLimitBuckets) {
      if (now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) rateLimitBuckets.delete(bucketKey);
    }
  }
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    rateLimitBuckets.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  return true;
}

function checkRateLimit(ip: string): boolean {
  return checkRateLimitKeyed(`auth:${ip}`, RATE_LIMIT_MAX_REQUESTS);
}

function authRateLimit(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (!checkRateLimit(getClientIp(req))) {
    res.status(429).json({ error: "操作过于频繁，请稍后再试（每分钟最多 10 次）。" });
    return;
  }
  next();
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
    ["maxLifespan", 0, SAVE_NUM_LIMITS.maxLifespan],
    ["caveArrayLevel", 1, SAVE_NUM_LIMITS.caveArrayLevel],
    ["gachaDrawsLeft", 0, SAVE_NUM_LIMITS.gachaDrawsLeft],
    ["alchemyLevel", 0, SAVE_NUM_LIMITS.alchemyLevel],
    ["alchemyExp", 0, SAVE_NUM_LIMITS.alchemyExp],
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

  // 丹毒（2026-12-08 审计 6-中-11）：0–200，客户端服丹后钳制于此区间
  // （PILL_TOXICITY_BLOCK_THRESHOLD=200；≥200 禁止服丹）。与 worker/index.ts 一致。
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

function authenticateNodeRequest(
  req: express.Request
): { username: string; expiresAt: number } | null {
  const authHeader = req.headers.authorization ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const sess = localSessions.get(token);
  const now = Date.now();
  if (!sess || sess.expiresAt <= now) {
    localSessions.delete(token);
    return null;
  }
  // Sliding expiration: extend 1-day session window on authenticated activity
  const renewedExpiresAt = now + SESSION_TTL_MS;
  sess.expiresAt = renewedExpiresAt;
  return { username: sess.username, expiresAt: renewedExpiresAt };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, d1Bound: false, kvBound: false, localPreview: true });
  });

  app.post("/api/auth/register", authRateLimit, async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!USERNAME_RE.test(username)) {
      res.status(400).json({ error: "账号须为 3-24 位中文、字母、数字、下划线或短横线。" });
      return;
    }
    if (password.length < 6 || password.length > 64) {
      res.status(400).json({ error: "密码长度须在 6 至 64 位之间。" });
      return;
    }
    if (localAccounts.has(username)) {
      res.status(409).json({ error: "该道友账号已被注册，请更换账号或直接登录。" });
      return;
    }

    const passwordHash = hashPasswordNode(password);
    const now = Date.now();
    let daoName = "";
    let realmName = "";
    let savedState: Record<string, unknown> | null = null;
    if (body.initialState !== undefined && body.initialState !== null) {
      const initialErr = getSaveValidationError(body.initialState);
      if (initialErr) {
        res.status(400).json({ error: `初始存档校验失败：${initialErr}` });
        return;
      }
      const validInitial = body.initialState as Record<string, unknown>;
      savedState = validInitial;
      daoName = sanitizeText(validInitial.name, "无名散修", 24);
      realmName = sanitizeText(body.realmName, "未知境界", 32);
    }

    // 第 9 步存档签名：注册带初始存档时一并签发签名，随响应返回给前端保管。
    const initialSignature =
      SAVE_SIGNING_ENABLED && savedState
        ? await signSaveState(SAVE_SIGNING_SECRET, savedState)
        : null;

    localAccounts.set(username, {
      username,
      passwordHash,
      daoName,
      realmName,
      updatedAt: now,
      state: savedState,
      saveSignature: initialSignature,
      legacyUnsignedSaveAccepted: false,
    });

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = now + SESSION_TTL_MS;
    localSessions.set(token, { username, expiresAt });

    res.json({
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
  });

  app.post("/api/auth/login", authRateLimit, async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!USERNAME_RE.test(username) || password.length < 6 || password.length > 64) {
      res.status(400).json({ error: "账号或密码格式有误。" });
      return;
    }

    // 第 9 步登录失败锁定：同一 IP+用户名连续失败 5 次后锁定 15 分钟。
    // 锁定中文案不透露账号是否存在；格式错误（400）不计入失败。
    const lockKey = loginLockoutKey(getClientIp(req), username);
    const lockRecord = loginLockoutRecords.get(lockKey);
    if (lockRecord && isLoginLocked(lockRecord, Date.now())) {
      res.status(429).json({ error: "登录尝试过于频繁，请 15 分钟后再试。" });
      return;
    }

    const account = localAccounts.get(username);
    if (!account || !verifyPasswordNode(password, account.passwordHash)) {
      loginLockoutRecords.set(lockKey, recordLoginFailure(lockRecord, Date.now()));
      res.status(401).json({ error: "道友账号或密码有误，请核对后重试。" });
      return;
    }
    // 成功登录清零该 IP+用户名的失败计数。
    loginLockoutRecords.delete(lockKey);

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = Date.now() + SESSION_TTL_MS;
    localSessions.set(token, { username: account.username, expiresAt });

    // 第 9 步存档签名：登录时验存量存档的签名；签名对不上视为存档损坏，
    // 不返回该份存档（不删数据，下次保存会重新签发）。
    let loginState = account.state;
    let loginSignature: string | null = account.saveSignature;
    if (SAVE_SIGNING_ENABLED && loginState && loginSignature) {
      const storedOk = await verifySaveSignature(
        SAVE_SIGNING_SECRET,
        loginState,
        loginSignature
      );
      if (!storedOk) {
        console.warn(`[save-signing] account ${username} stored save signature mismatch; state withheld`);
        loginState = null;
        loginSignature = null;
      }
    }

    res.json({
      ok: true,
      token,
      username: account.username,
      expiresAt,
      hasSave: Boolean(loginState),
      daoName: account.daoName,
      realmName: account.realmName,
      updatedAt: account.updatedAt,
      state: loginState,
      signature: loginSignature,
      source: "local-memory",
    });
  });

  app.get("/api/auth/session", (req, res) => {
    const auth = authenticateNodeRequest(req);
    if (!auth) {
      res.status(401).json({ error: "超过1天未登录或登录态已过期，请重新登录。" });
      return;
    }
    res.json({ ok: true, username: auth.username, expiresAt: auth.expiresAt });
  });

  app.post("/api/auth/logout", (req, res) => {
    const authHeader = req.headers.authorization ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      if (/^[a-f0-9]{64}$/.test(token)) {
        localSessions.delete(token);
      }
    }
    res.json({ ok: true });
  });

  app.get("/api/account/save", async (req, res) => {
    const auth = authenticateNodeRequest(req);
    if (!auth) {
      res.status(401).json({ error: "尚未登录或超过1天未活动，请重新登录。" });
      return;
    }
    const account = localAccounts.get(auth.username);
    if (!account) {
      res.status(404).json({ error: "账户不存在。" });
      return;
    }
    // 第 9 步存档签名：返回前验存量签名，对不上视为云端存档数据损坏。
    if (SAVE_SIGNING_ENABLED && account.state && account.saveSignature) {
      const storedOk = await verifySaveSignature(
        SAVE_SIGNING_SECRET,
        account.state,
        account.saveSignature
      );
      if (!storedOk) {
        res.status(500).json({ error: "云端存档数据损坏。" });
        return;
      }
    }
    res.json({
      username: account.username,
      expiresAt: auth.expiresAt,
      hasSave: Boolean(account.state),
      daoName: account.daoName,
      realmName: account.realmName,
      updatedAt: account.updatedAt,
      state: account.state,
      signature: account.saveSignature,
      source: "local-memory",
    });
  });

  app.put("/api/account/save", authRateLimit, async (req, res) => {
    const auth = authenticateNodeRequest(req);
    if (!auth) {
      res.status(401).json({ error: "尚未登录或超过1天未活动，请重新登录。" });
      return;
    }
    const account = localAccounts.get(auth.username);
    if (!account) {
      res.status(404).json({ error: "账户不存在。" });
      return;
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const saveErr = getSaveValidationError(body.state);
    if (saveErr) {
      res.status(400).json({ error: `存档结构校验失败：${saveErr}` });
      return;
    }
    const stateObj = body.state as Record<string, unknown>;

    // 第 9 步存档签名：验客户端出示的上一次签发签名（对“服务端存着的上一次
    // 存档体”有效）。无签名的旧档接受一次并在下次保存时补签名（迁移窗口，
    // 详见 shared/save-signing.ts 的 checkPresentedSignature）。
    if (SAVE_SIGNING_ENABLED && account.state && account.saveSignature) {
      const expected = await signSaveState(SAVE_SIGNING_SECRET, account.state);
      const verdict = checkPresentedSignature({
        signingEnabled: true,
        storedSignature: account.saveSignature,
        presentedSignature: body.signature,
        expectedSignature: expected,
        legacyGraceConsumed: account.legacyUnsignedSaveAccepted,
      });
      if (!verdict.ok) {
        res.status(400).json({ error: "存档签名校验失败，请重新登录后同步存档。" });
        return;
      }
      if (verdict.consumeGrace) {
        console.warn(
          `[save-signing] account ${auth.username} accepted one unsigned save (migration window)`
        );
        account.legacyUnsignedSaveAccepted = true;
      } else {
        account.legacyUnsignedSaveAccepted = false;
      }
    }

    const daoName = sanitizeText(stateObj.name, "无名散修", 24);
    const realmName = sanitizeText(body.realmName, "未知境界", 32);
    const updatedAt = Date.now();
    // 签发新签名随响应返回，前端保管并在下次保存时出示。
    const newSignature = SAVE_SIGNING_ENABLED
      ? await signSaveState(SAVE_SIGNING_SECRET, stateObj)
      : null;

    account.daoName = daoName;
    account.realmName = realmName;
    account.updatedAt = updatedAt;
    account.state = stateObj;
    account.saveSignature = newSignature;

    res.json({
      ok: true,
      username: auth.username,
      daoName,
      realmName,
      updatedAt,
      expiresAt: auth.expiresAt,
      signature: newSignature,
    });
  });

  // 无鉴权仙牒存档接口已下线（P0 安全整改）：任何人凭口令即可读写他人存档。
  // 存档统一走登录态归属账号的 /api/account/save；旧端点返回 410 Gone。
  // 前端（src/App.tsx、src/components/AccountAuthModal.tsx）经核查未调用该端点，无需改动。
  app.use("/api/save", (_req, res) => {
    res.status(410).json({ error: "无鉴权仙牒存档接口已下线，请登录账号后使用 /api/account/save。" });
  });

  app.post("/api/companion/chat", async (req, res) => {
    // 第 9 步道友论道限流：每账号每分钟 5 次、每 IP 每分钟 20 次，超限 429。
    // 复用 checkRateLimitKeyed（与注册/登录/存档同一份实现）。
    // 未登录的请求只计 IP 桶；登录态请求两个桶都须通过。
    const chatAuth = authenticateNodeRequest(req);
    if (
      chatAuth &&
      !checkRateLimitKeyed(`chat:acct:${chatAuth.username}`, CHAT_ACCOUNT_LIMIT_PER_MINUTE)
    ) {
      res.status(429).json({ error: "论道过于频繁，请稍后再试（每位道友每分钟最多 5 次）。" });
      return;
    }
    if (!checkRateLimitKeyed(`chat:ip:${getClientIp(req)}`, CHAT_IP_LIMIT_PER_MINUTE)) {
      res.status(429).json({ error: "论道过于频繁，请稍后再试（同一网络每分钟最多 20 次）。" });
      return;
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const companionName = sanitizeText(body.companionName, "苏清弦", 24);
    const companionTitle = sanitizeText(body.companionTitle, "竹林琴仙", 32);
    const companionPersonality = sanitizeText(body.companionPersonality, "清冷温婉，擅音律剑意", 120);
    const affinity = sanitizeNumber(body.affinity, 20, 0, 1000);
    const playerName = sanitizeText(body.playerName, "道友", 24);
    const playerRealm = sanitizeText(body.playerRealm, "炼气期", 24);
    const playerSect = sanitizeText(body.playerSect, "散修", 24);
    const userMessage = sanitizeText(body.userMessage, "今日修行颇有疑惑，特来请教道友。", 200);

    // Gemini 调用与 worker/index.ts 共用 shared/gemini.ts（模型 gemini-2.5-flash，
    // 单次 10 秒超时，仅超时/5xx 重试 1 次；未配 key 返回 503，
    // 其余上游/解析失败统一返回 502）。不再使用 @google/genai SDK。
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
      process.env.GEMINI_API_KEY
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexFile = path.resolve(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  if (SAVE_SIGNING_SECRET && !SAVE_SIGNING_ENABLED) {
    console.warn(
      "[save-signing] SAVE_SIGNING_SECRET 已配置但短于 16 位，已视为未配置：存档只做范围校验。"
    );
  } else if (!SAVE_SIGNING_ENABLED) {
    console.warn(
      "[save-signing] SAVE_SIGNING_SECRET 未配置：存档签名未启用，只做范围校验（见 SECURITY.md 第 7 节）。"
    );
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Ink Cultivation server running on http://localhost:${PORT}`);
  });
}

startServer();
