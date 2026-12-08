// 安全进阶单测（第 9 步，Node 原生 test + assert，经 tsx 运行）。
// 跑法：npm test（即 npx tsx --test tests/gameCalculations.test.ts tests/security.test.ts）
// 覆盖：存档签名（shared/save-signing.ts 纯函数）、登录锁定纯逻辑、
// Worker 端到端（fake D1/KV/ASSETS 直接调 worker fetch）：
// 注册/登录签名链、篡改检测、论道双桶限流、登录锁定与 KV 退回内存、未配密钥回退。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalStringify,
  checkPresentedSignature,
  isSigningConfigured,
  signSaveState,
  timingSafeEqualHex,
  verifySaveSignature,
} from "../shared/save-signing";
import {
  isLoginLocked,
  LOGIN_LOCKOUT_MAX_FAILURES,
  LOGIN_LOCKOUT_MS,
  loginLockoutRemainingMs,
  recordLoginFailure,
} from "../shared/login-lockout";
import workerModule from "../worker/index";
import type { Env } from "../worker/index";

const SECRET = "test-signing-secret-0123456789abcdef";
const SHORT_SECRET = "too-short";

/** 能通过范围校验的最小存档体（realmIndex 0、修为 0）。 */
const MIN_STATE = {
  initialized: true,
  name: "测试道友",
  spiritRoot: { qiMultiplier: 1 },
  artifact: { tierIndex: 0, level: 0, attackBonus: 0, defenseBonus: 0, tribulationWard: 0 },
  realmIndex: 0,
  cultivation: 0,
};

// ---------------------------------------------------------------------------
// fake D1 / KV / ASSETS（仅覆盖 worker 实际发出的语句）
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

class FakeD1 {
  accounts = new Map<string, Row>();
  sessions = new Map<string, Row>();

  prepare(sql: string) {
    const self = this;
    return {
      bind(...values: unknown[]) {
        return {
          async first<T = unknown>(): Promise<T | null> {
            if (sql.includes("SELECT username FROM accounts WHERE username")) {
              const row = self.accounts.get(values[0] as string);
              return (row ? { username: row.username } : null) as T | null;
            }
            if (sql.includes("FROM accounts WHERE username")) {
              return (self.accounts.get(values[0] as string) ?? null) as T | null;
            }
            if (sql.includes("FROM sessions WHERE token")) {
              return (self.sessions.get(values[0] as string) ?? null) as T | null;
            }
            return null;
          },
          async run(): Promise<{ success: boolean }> {
            if (sql.includes("INSERT INTO accounts")) {
              const [username, password_hash, dao_name, realm_name, payload, created_at, updated_at] =
                values as [string, string, string, string, string, number, number];
              self.accounts.set(username, {
                username,
                password_hash,
                dao_name,
                realm_name,
                payload,
                created_at,
                updated_at,
                save_signature: null,
                legacy_unsigned_save_accepted: 0,
              });
              return { success: true };
            }
            if (sql.includes("UPDATE accounts SET save_signature")) {
              const row = self.accounts.get(values[2] as string);
              if (row) {
                row.save_signature = values[0];
                row.legacy_unsigned_save_accepted = values[1];
              }
              return { success: true };
            }
            if (sql.includes("UPDATE accounts")) {
              // 带签名列：[dao, realm, payload, updatedAt, sig, legacy, username]；
              // 不带：[dao, realm, payload, updatedAt, username]。
              const username = values[values.length - 1] as string;
              const row = self.accounts.get(username);
              if (row) {
                row.dao_name = values[0];
                row.realm_name = values[1];
                row.payload = values[2];
                row.updated_at = values[3];
                if (values.length === 7) {
                  row.save_signature = values[4];
                  row.legacy_unsigned_save_accepted = values[5];
                }
              }
              return { success: true };
            }
            if (sql.includes("INSERT INTO sessions")) {
              const [token, username, expires_at, created_at] = values as [
                string,
                string,
                number,
                number,
              ];
              self.sessions.set(token, { token, username, expires_at, created_at });
              return { success: true };
            }
            if (sql.includes("UPDATE sessions SET expires_at")) {
              const row = self.sessions.get(values[1] as string);
              if (row) row.expires_at = values[0];
              return { success: true };
            }
            if (sql.includes("DELETE FROM sessions WHERE token")) {
              self.sessions.delete(values[0] as string);
              return { success: true };
            }
            throw new Error(`fake D1 不支持该语句: ${sql}`);
          },
        };
      },
    };
  }
}

class FakeKV {
  store = new Map<string, string>();

  async get(key: string, type?: "text" | "json"): Promise<unknown> {
    const v = this.store.get(key);
    if (v === undefined) return null;
    return type === "json" ? JSON.parse(v) : v;
  }

  async put(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

const fakeAssets = {
  fetch: async () => new Response("not found", { status: 404 }),
};

function makeEnv(opts: { secret?: string | null; kv?: FakeKV | null } = {}): {
  env: Env;
  db: FakeD1;
  kv: FakeKV;
} {
  const db = new FakeD1();
  const kv = opts.kv === undefined ? new FakeKV() : (opts.kv as FakeKV);
  const env = {
    DB: db as unknown as Env["DB"],
    KV: (opts.kv === null ? undefined : kv) as unknown as Env["KV"],
    ASSETS: fakeAssets as unknown as Env["ASSETS"],
    GEMINI_API_KEY: undefined,
    SAVE_SIGNING_SECRET: opts.secret === undefined ? SECRET : (opts.secret ?? undefined),
  } as Env;
  return { env, db, kv };
}

async function callWorker(
  env: Env,
  path: string,
  init: RequestInit & { ip?: string } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const { ip, ...reqInit } = init;
  const headers = new Headers(reqInit.headers as HeadersInit | undefined);
  if (ip) headers.set("cf-connecting-ip", ip);
  const res = await workerModule.fetch(
    new Request(`https://test.invalid${path}`, { ...reqInit, headers }),
    env
  );
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  return { status: res.status, body };
}

async function registerUser(
  env: Env,
  ip: string,
  username: string,
  password = "password123",
  initialState: unknown = MIN_STATE
): Promise<{ status: number; body: Record<string, unknown> }> {
  return callWorker(env, "/api/auth/register", {
    ip,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, initialState, realmName: "炼气一层" }),
  });
}

async function loginUser(
  env: Env,
  ip: string,
  username: string,
  password = "password123"
): Promise<{ status: number; body: Record<string, unknown> }> {
  return callWorker(env, "/api/auth/login", {
    ip,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

function validState(cultivation: number) {
  return { ...MIN_STATE, cultivation };
}

// ---------------------------------------------------------------------------
// 1. 存档签名纯函数
// ---------------------------------------------------------------------------

describe("存档签名 shared/save-signing.ts", () => {
  it("签名往返：签发后验签通过，改一个字段/错密钥即失败", async () => {
    const sig = await signSaveState(SECRET, MIN_STATE);
    assert.match(sig, /^[a-f0-9]{64}$/, "签名应为 64 位小写十六进制");
    assert.equal(await verifySaveSignature(SECRET, MIN_STATE, sig), true);
    assert.equal(
      await verifySaveSignature(SECRET, { ...MIN_STATE, cultivation: 1 }, sig),
      false,
      "改一个字段即应验签失败"
    );
    assert.equal(
      await verifySaveSignature("another-secret-0123456789", MIN_STATE, sig),
      false,
      "错密钥即应验签失败"
    );
    assert.equal(await verifySaveSignature(SECRET, MIN_STATE, "not-a-signature"), false);
    assert.equal(await verifySaveSignature(SECRET, MIN_STATE, undefined), false);
  });

  it("规范序列化：字段插入顺序不同，签名相同", async () => {
    const a = { x: 1, y: { b: 2, a: 1 }, z: [3, { d: 4, c: 5 }] };
    const b = { z: [3, { c: 5, d: 4 }], y: { a: 1, b: 2 }, x: 1 };
    assert.equal(canonicalStringify(a), canonicalStringify(b));
    assert.equal(await signSaveState(SECRET, a), await signSaveState(SECRET, b));
    assert.equal(timingSafeEqualHex("abc", "abc"), true);
    assert.equal(timingSafeEqualHex("abc", "abd"), false);
    assert.equal(timingSafeEqualHex("abc", "abcd"), false);
  });

  it("密钥配置判定：缺失/过短视为未配置，16 位及以上才启用", () => {
    assert.equal(isSigningConfigured(undefined), false);
    assert.equal(isSigningConfigured(""), false);
    assert.equal(isSigningConfigured(SHORT_SECRET), false);
    assert.equal(isSigningConfigured("0123456789abcdef"), true);
    assert.equal(isSigningConfigured(SECRET), true);
  });

  it("checkPresentedSignature 决策表", () => {
    const expected = "a".repeat(64);
    // 未启用 → 直接接受
    assert.deepEqual(
      checkPresentedSignature({
        signingEnabled: false,
        storedSignature: expected,
        presentedSignature: "wrong",
        expectedSignature: expected,
        legacyGraceConsumed: true,
      }),
      { ok: true, consumeGrace: false }
    );
    // 无存量签名（首存/旧档）→ 接受
    assert.deepEqual(
      checkPresentedSignature({
        signingEnabled: true,
        storedSignature: null,
        presentedSignature: undefined,
        expectedSignature: null,
        legacyGraceConsumed: false,
      }),
      { ok: true, consumeGrace: false }
    );
    // 出示正确签名 → 接受
    assert.deepEqual(
      checkPresentedSignature({
        signingEnabled: true,
        storedSignature: expected,
        presentedSignature: expected,
        expectedSignature: expected,
        legacyGraceConsumed: false,
      }),
      { ok: true, consumeGrace: false }
    );
    // 无签名首次 → 接受一次并消耗宽容
    assert.deepEqual(
      checkPresentedSignature({
        signingEnabled: true,
        storedSignature: expected,
        presentedSignature: undefined,
        expectedSignature: expected,
        legacyGraceConsumed: false,
      }),
      { ok: true, consumeGrace: true }
    );
    // 无签名且宽容已耗 → 拒绝
    assert.deepEqual(
      checkPresentedSignature({
        signingEnabled: true,
        storedSignature: expected,
        presentedSignature: undefined,
        expectedSignature: expected,
        legacyGraceConsumed: true,
      }),
      { ok: false, consumeGrace: false }
    );
    // 签名对不上 → 拒绝
    assert.deepEqual(
      checkPresentedSignature({
        signingEnabled: true,
        storedSignature: expected,
        presentedSignature: "b".repeat(64),
        expectedSignature: expected,
        legacyGraceConsumed: false,
      }),
      { ok: false, consumeGrace: false }
    );
  });
});

// ---------------------------------------------------------------------------
// 2. 登录锁定纯逻辑
// ---------------------------------------------------------------------------

describe("登录锁定 shared/login-lockout.ts", () => {
  it("连续失败 4 次不锁定，第 5 次锁定 15 分钟，到期自动解除", () => {
    const now = 1_000_000;
    let rec = undefined;
    for (let i = 1; i <= 4; i++) {
      rec = recordLoginFailure(rec, now);
      assert.equal(rec.failCount, i);
      assert.equal(isLoginLocked(rec, now), false, `第 ${i} 次失败不应锁定`);
    }
    rec = recordLoginFailure(rec, now);
    assert.equal(rec.failCount, LOGIN_LOCKOUT_MAX_FAILURES);
    assert.equal(isLoginLocked(rec, now), true);
    assert.equal(loginLockoutRemainingMs(rec, now), LOGIN_LOCKOUT_MS);
    assert.equal(isLoginLocked(rec, now + LOGIN_LOCKOUT_MS - 1), true);
    assert.equal(isLoginLocked(rec, now + LOGIN_LOCKOUT_MS), false, "到期即解除");
    assert.equal(loginLockoutRemainingMs(rec, now + LOGIN_LOCKOUT_MS), 0);
  });
});

// ---------------------------------------------------------------------------
// 3. Worker 端到端：签名链与篡改检测
// ---------------------------------------------------------------------------

describe("Worker 存档签名链（fake D1/KV）", () => {
  it("注册签发签名，登录返回同一签名；保存链：无签名接受一次→带签通过→错签400→无签名又接受一次→紧接着无签名400→带新签通过", async () => {
    const { env } = makeEnv();
    const ip = "10.0.0.11";
    const reg = await registerUser(env, ip, "sig_user");
    assert.equal(reg.status, 200, JSON.stringify(reg.body));
    const s0 = reg.body.signature as string;
    assert.match(s0, /^[a-f0-9]{64}$/);

    const login = await loginUser(env, ip, "sig_user");
    assert.equal(login.status, 200);
    assert.equal(login.body.signature, s0, "登录应返回注册时签发的签名");
    const token = login.body.token as string;

    const put = async (state: unknown, signature?: string) => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };
      return callWorker(env, "/api/account/save", {
        ip,
        method: "PUT",
        headers,
        body: JSON.stringify({
          state,
          realmName: "炼气一层",
          ...(signature !== undefined ? { signature } : {}),
        }),
      });
    };

    // ① 旧档迁移：无签名接受一次（消耗宽容），返回新签名 S1
    const r1 = await put(validState(100));
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    const s1 = r1.body.signature as string;
    assert.match(s1, /^[a-f0-9]{64}$/);
    assert.notEqual(s1, s0, "存档体变了，签名应变");

    // ② 带 S1 保存 → 200，返回 S2；出示有效签名后宽容标志复位
    const r2 = await put(validState(200), s1);
    assert.equal(r2.status, 200, JSON.stringify(r2.body));
    const s2 = r2.body.signature as string;
    assert.notEqual(s2, s1);

    // ③ 错签名 → 400
    const r3 = await put(validState(300), "f".repeat(64));
    assert.equal(r3.status, 400);
    assert.match(String(r3.body.error), /签名校验失败/);

    // ④ 无签名（② 已复位宽容）→ 再次接受一次，返回 S3
    const r4 = await put(validState(400));
    assert.equal(r4.status, 200, JSON.stringify(r4.body));
    const s3 = r4.body.signature as string;
    assert.notEqual(s3, s2);

    // ⑤ 紧接着再无签名 → 宽容已耗，400
    const r5 = await put(validState(500));
    assert.equal(r5.status, 400);
    assert.match(String(r5.body.error), /签名校验失败/);

    // ⑥ 带 S3 保存 → 200，链未断
    const r6 = await put(validState(600), s3);
    assert.equal(r6.status, 200, JSON.stringify(r6.body));
  });

  it("入库后篡改 D1 存档：GET 存档验签失败返回 500", async () => {
    const { env, db, kv } = makeEnv();
    const ip = "10.0.0.12";
    const reg = await registerUser(env, ip, "tamper_user");
    assert.equal(reg.status, 200);
    const login = await loginUser(env, ip, "tamper_user");
    const token = login.body.token as string;

    // 绕过 KV 缓存，迫使 GET 走 D1；再直接改 D1 里的 payload。
    kv.store.delete("account_save:tamper_user");
    const row = db.accounts.get("tamper_user");
    assert.ok(row, "D1 应有该账号");
    const tampered = { ...MIN_STATE, cultivation: 9999, spiritStones: 99999999 };
    row.payload = JSON.stringify(tampered);

    const res = await callWorker(env, "/api/account/save", {
      ip,
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 500);
    assert.match(String(res.body.error), /存档数据损坏/);
  });

  it("未配密钥时回退：保存无需签名，签名返回 null，两次无签名保存都通过", async () => {
    const { env } = makeEnv({ secret: null });
    const ip = "10.0.0.13";
    const reg = await registerUser(env, ip, "nosign_user");
    assert.equal(reg.status, 200);
    assert.equal(reg.body.signature, null);
    const login = await loginUser(env, ip, "nosign_user");
    assert.equal(login.status, 200);
    const token = login.body.token as string;
    for (const cultivation of [100, 200]) {
      const res = await callWorker(env, "/api/account/save", {
        ip,
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ state: validState(cultivation), realmName: "炼气一层" }),
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.signature, null);
    }
  });
});

// ---------------------------------------------------------------------------
// 3b. Worker 存档校验：法宝/灵宝上限（审计 2-中-6，2026-12-08）
// 封顶内的合法存档应通过；法宝等级/品阶上限、攻/防加成、护佑、灵宝重数超限即 400。
// ---------------------------------------------------------------------------

describe("Worker 存档校验：法宝/灵宝上限（审计 2-中-6）", () => {
  it("超限存档被拒，封顶内合法存档通过", async () => {
    const { env } = makeEnv({ secret: null });
    const ip = "10.0.0.20";
    const reg = await registerUser(env, ip, "caps_user");
    assert.equal(reg.status, 200);
    const login = await loginUser(env, ip, "caps_user");
    const token = login.body.token as string;
    const put = (state: unknown) =>
      callWorker(env, "/api/account/save", {
        ip,
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ state, realmName: "炼气一层" }),
      });
    const art = (over: Record<string, unknown>) => ({
      ...MIN_STATE,
      artifact: {
        tierIndex: 4,
        level: 12,
        attackBonus: 296,
        defenseBonus: 158,
        tribulationWard: 20,
        ...over,
      },
    });

    // 法宝等级 13（> 仙器+12）被拒
    const r1 = await put(art({ level: 13 }));
    assert.equal(r1.status, 400, JSON.stringify(r1.body));
    assert.match(String(r1.body.error), /等级/);
    // 凡器 4 重（> 法器+3 品阶上限）被拒
    const r2 = await put(art({ tierIndex: 0, level: 4 }));
    assert.equal(r2.status, 400, JSON.stringify(r2.body));
    assert.match(String(r2.body.error), /品阶强化上限/);
    // 攻击加成 297（> 最优路径上限 296）被拒
    const r3 = await put(art({ attackBonus: 297 }));
    assert.equal(r3.status, 400, JSON.stringify(r3.body));
    assert.match(String(r3.body.error), /攻击加成/);
    // 护佑 21（> 最优路径上限 20）被拒
    const r4 = await put(art({ tribulationWard: 21 }));
    assert.equal(r4.status, 400, JSON.stringify(r4.body));
    assert.match(String(r4.body.error), /渡劫庇护/);
    // 灵宝 10 重（> +9）被拒
    const r5 = await put({
      ...art({}),
      treasures: { tr_chaos_lotus: { treasureId: "tr_chaos_lotus", level: 10, equipped: true } },
    });
    assert.equal(r5.status, 400, JSON.stringify(r5.body));
    assert.match(String(r5.body.error), /灵宝/);
    // 封顶内的合法存档（仙器 12 重、攻 296、防 158、护佑 20、灵宝 9 重）通过
    const r6 = await put({
      ...art({}),
      treasures: { tr_chaos_lotus: { treasureId: "tr_chaos_lotus", level: 9, equipped: true } },
    });
    assert.equal(r6.status, 200, JSON.stringify(r6.body));
  });
});

// ---------------------------------------------------------------------------
// 4. Worker 端到端：论道限流与登录锁定
// ---------------------------------------------------------------------------

describe("Worker 论道限流与登录锁定（fake D1/KV）", () => {
  it("论道账号限流：同一账号第 6 次请求 429（每分钟 5 次），前 5 次为 503 未配 key", async () => {
    const { env } = makeEnv();
    const ip = "10.0.0.21";
    const reg = await registerUser(env, ip, "chat_user");
    assert.equal(reg.status, 200);
    const login = await loginUser(env, ip, "chat_user");
    const token = login.body.token as string;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
    const chatBody = JSON.stringify({ userMessage: "道友今日可好？" });
    for (let i = 1; i <= 5; i++) {
      const res = await callWorker(env, "/api/companion/chat", {
        ip,
        method: "POST",
        headers,
        body: chatBody,
      });
      assert.equal(res.status, 503, `第 ${i} 次应为 503 未配 key，实得 ${res.status}`);
    }
    const sixth = await callWorker(env, "/api/companion/chat", {
      ip,
      method: "POST",
      headers,
      body: chatBody,
    });
    assert.equal(sixth.status, 429);
    assert.match(String(sixth.body.error), /每位道友每分钟最多 5 次/);
  });

  it("论道 IP 限流：未登录同一 IP 第 21 次请求 429（每分钟 20 次），前 20 次为 503", async () => {
    const { env } = makeEnv();
    const ip = "10.0.0.22";
    const chatBody = JSON.stringify({ userMessage: "道友今日可好？" });
    for (let i = 1; i <= 20; i++) {
      const res = await callWorker(env, "/api/companion/chat", {
        ip,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: chatBody,
      });
      assert.equal(res.status, 503, `第 ${i} 次应为 503，实得 ${res.status}`);
    }
    const res21 = await callWorker(env, "/api/companion/chat", {
      ip,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: chatBody,
    });
    assert.equal(res21.status, 429);
    assert.match(String(res21.body.error), /同一网络每分钟最多 20 次/);
  });

  it("登录锁定：连续 5 次错密码均为 401，第 6 次 429；锁定期内正确密码也 429；锁过期后正确密码 200 且锁定清除", async () => {
    const { env, kv } = makeEnv();
    const ip = "10.0.0.23";
    const reg = await registerUser(env, ip, "lock_user");
    assert.equal(reg.status, 200);
    for (let i = 1; i <= 5; i++) {
      const res = await loginUser(env, ip, "lock_user", "wrong-password");
      assert.equal(res.status, 401, `第 ${i} 次错密码应为 401，实得 ${res.status}`);
    }
    const sixth = await loginUser(env, ip, "lock_user", "wrong-password");
    assert.equal(sixth.status, 429);
    assert.match(String(sixth.body.error), /15 分钟后再试/);
    const correctWhileLocked = await loginUser(env, ip, "lock_user", "password123");
    assert.equal(correctWhileLocked.status, 429, "锁定期内正确密码也应 429");

    // 把 KV 里的锁定记录改到过去，模拟 15 分钟到期。
    const lockKey = `login_lock:${ip}:lock_user`;
    const raw = kv.store.get(lockKey);
    assert.ok(raw, "KV 应有锁定记录");
    const rec = JSON.parse(raw) as { failCount: number; lockedUntil: number };
    assert.equal(rec.failCount, 5);
    kv.store.set(lockKey, JSON.stringify({ ...rec, lockedUntil: Date.now() - 1000 }));

    const after = await loginUser(env, ip, "lock_user", "password123");
    assert.equal(after.status, 200, JSON.stringify(after.body));
    assert.equal(kv.store.has(lockKey), false, "成功登录后锁定记录应清除");
  });

  it("KV 不可用时退回内存：无 KV 也能限流与锁定", async () => {
    const { env } = makeEnv({ kv: null });
    const ip = "10.0.0.24";
    // 论道 IP 限流走内存桶：第 21 次 429
    const chatBody = JSON.stringify({ userMessage: "道友今日可好？" });
    for (let i = 1; i <= 20; i++) {
      const res = await callWorker(env, "/api/companion/chat", {
        ip,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: chatBody,
      });
      assert.equal(res.status, 503, `第 ${i} 次应为 503，实得 ${res.status}`);
    }
    const res21 = await callWorker(env, "/api/companion/chat", {
      ip,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: chatBody,
    });
    assert.equal(res21.status, 429);

    // 登录锁定走内存桶：5 次 401 后第 6 次 429
    const reg = await registerUser(env, ip, "nokv_lock_user");
    assert.equal(reg.status, 200);
    for (let i = 1; i <= 5; i++) {
      const res = await loginUser(env, ip, "nokv_lock_user", "wrong-password");
      assert.equal(res.status, 401, `第 ${i} 次错密码应为 401，实得 ${res.status}`);
    }
    const sixth = await loginUser(env, ip, "nokv_lock_user", "wrong-password");
    assert.equal(sixth.status, 429);
  });
});
