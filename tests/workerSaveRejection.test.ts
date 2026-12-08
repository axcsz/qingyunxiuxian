// Worker 存档拒绝路径测试（审计 6-高-1 / 6-中-11，2026-12-08）。
// 跑法：npx tsx --test tests/workerSaveRejection.test.ts（不改 package.json，
// 主 agent 事后统一接入 npm test）。
// 覆盖：超范围修为 / 灵石 / 法宝等级 / 护佑各一例期望 400；新补三字段
// pillToxicity（0–200）、pillUseCounts（各丹终身限次内）、mainStoryClaimed
// （main_001–main_028 合法集合）超限各一例期望 400；三字段取合法边界值
// 的存档期望 200 通过。走 Worker 端到端（fake D1/KV，直接调 worker fetch），
// 未配签名密钥（secret: null），只测范围校验本身。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import workerModule from "../worker/index";
import type { Env } from "../worker/index";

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
// fake D1 / KV（仅覆盖注册/登录/PUT 存档实际发出的语句；精简版，
// 完整版见 tests/security.test.ts）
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

function makeEnv(): { env: Env } {
  const db = new FakeD1();
  const kv = new FakeKV();
  const env = {
    DB: db as unknown as Env["DB"],
    KV: kv as unknown as Env["KV"],
    ASSETS: fakeAssets as unknown as Env["ASSETS"],
    GEMINI_API_KEY: undefined,
    SAVE_SIGNING_SECRET: undefined,
  } as Env;
  return { env };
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

/** 建一个已登录用户，返回 PUT /api/account/save 的调用器（每用例独立 env/IP）。 */
let userSeq = 0;
async function loggedInPutter(ip: string): Promise<{
  put: (state: unknown) => Promise<{ status: number; body: Record<string, unknown> }>;
}> {
  const { env } = makeEnv();
  const username = `rej_user_${++userSeq}`;
  const reg = await callWorker(env, "/api/auth/register", {
    ip,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: "password123", initialState: MIN_STATE, realmName: "炼气一层" }),
  });
  assert.equal(reg.status, 200, JSON.stringify(reg.body));
  const login = await callWorker(env, "/api/auth/login", {
    ip,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: "password123" }),
  });
  assert.equal(login.status, 200, JSON.stringify(login.body));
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
  return { put };
}

// ---------------------------------------------------------------------------
// 拒绝路径：超范围存档期望 400（审计 6-高-1）
// ---------------------------------------------------------------------------

describe("Worker 存档拒绝路径：超范围存档期望 400（审计 6-高-1）", () => {
  it("修为超当前境界 1.25 倍上限（realmIndex 0 上限 5580×1.25=6975）被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.1");
    const res = await put({ ...MIN_STATE, cultivation: 6976 });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.match(String(res.body.error), /修为/);
  });

  it("灵石超 100,000,000 被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.2");
    const res = await put({ ...MIN_STATE, spiritStones: 100_000_001 });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.match(String(res.body.error), /spiritStones/);
  });

  it("本命法宝等级 13（> 仙器+12）被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.3");
    const res = await put({
      ...MIN_STATE,
      artifact: { tierIndex: 4, level: 13, attackBonus: 0, defenseBonus: 0, tribulationWard: 0 },
    });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.match(String(res.body.error), /等级/);
  });

  it("本命法宝护佑 21（> 最优路径上限 20）被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.4");
    const res = await put({
      ...MIN_STATE,
      artifact: { tierIndex: 4, level: 12, attackBonus: 296, defenseBonus: 158, tribulationWard: 21 },
    });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.match(String(res.body.error), /渡劫庇护/);
  });
});

// ---------------------------------------------------------------------------
// 拒绝路径：新补三字段（审计 6-中-11 / 1-L2）
// ---------------------------------------------------------------------------

describe("Worker 存档拒绝路径：丹毒 / 终身限次 / 主线已领（审计 6-中-11）", () => {
  it("丹毒 201（> 200）与 -1 被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.11");
    const over = await put({ ...MIN_STATE, pillToxicity: 201 });
    assert.equal(over.status, 400, JSON.stringify(over.body));
    assert.match(String(over.body.error), /丹毒/);
    const under = await put({ ...MIN_STATE, pillToxicity: -1 });
    assert.equal(under.status, 400, JSON.stringify(under.body));
    assert.match(String(under.body.error), /丹毒/);
  });

  it("终身限次：定颜丹服 2 颗（限 1）被拒；非对象被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.12");
    const over = await put({ ...MIN_STATE, pillUseCounts: { pill_dingyan: 2 } });
    assert.equal(over.status, 400, JSON.stringify(over.body));
    assert.match(String(over.body.error), /终身服用次数/);
    const notObject = await put({ ...MIN_STATE, pillUseCounts: "pill_dingyan:1" });
    assert.equal(notObject.status, 400, JSON.stringify(notObject.body));
    assert.match(String(notObject.body.error), /终身服用计数/);
  });

  it("终身限次：无终身限次的辟谷丹出现服用计数被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.13");
    const res = await put({ ...MIN_STATE, pillUseCounts: { pill_bigu: 1 } });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.match(String(res.body.error), /无终身限次/);
  });

  it("主线已领：冒领不存在的节点 main_999、重复领取、非数组均被拒", async () => {
    const { put } = await loggedInPutter("10.2.0.14");
    const forged = await put({ ...MIN_STATE, mainStoryClaimed: ["main_999"] });
    assert.equal(forged.status, 400, JSON.stringify(forged.body));
    assert.match(String(forged.body.error), /主线已领节点/);
    const dup = await put({ ...MIN_STATE, mainStoryClaimed: ["main_001", "main_001"] });
    assert.equal(dup.status, 400, JSON.stringify(dup.body));
    assert.match(String(dup.body.error), /重复领取/);
    const notArray = await put({ ...MIN_STATE, mainStoryClaimed: "main_001" });
    assert.equal(notArray.status, 400, JSON.stringify(notArray.body));
    assert.match(String(notArray.body.error), /主线已领节点须为数组/);
  });
});

// ---------------------------------------------------------------------------
// 合法边界：三字段取上限值应通过
// ---------------------------------------------------------------------------

describe("Worker 存档校验：三字段合法边界值通过", () => {
  it("丹毒 200、9 种限次丹全部服满、主线 28 节点全领，期望 200", async () => {
    const { put } = await loggedInPutter("10.2.0.21");
    const res = await put({
      ...MIN_STATE,
      pillToxicity: 200,
      pillUseCounts: {
        pill_nine_turn_revival: 3,
        pill_marrow_cleanse: 2,
        pill_mold_bone: 5,
        pill_temper_bone: 5,
        pill_transform_form: 1,
        pill_dingyan: 1,
        pill_fortune_creation: 1,
        pill_xuantian_creation: 1,
        pill_nine_turn_golden_elixir: 1,
      },
      mainStoryClaimed: Array.from(
        { length: 28 },
        (_, i) => `main_${String(i + 1).padStart(3, "0")}`
      ),
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  });

  it("三字段缺失（旧档形态）仍通过，由前端迁移补默认值", async () => {
    const { put } = await loggedInPutter("10.2.0.22");
    const res = await put({ ...MIN_STATE });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  });
});
