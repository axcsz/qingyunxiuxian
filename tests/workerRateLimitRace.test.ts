// Worker 限流 KV 竞态测试（风险 6-R3，2026-12-08）。
// 跑法：npx tsx --test tests/workerRateLimitRace.test.ts（不改 package.json，
// 主 agent 事后统一接入 npm test）。
// 背景：风险验证探针（/tmp/probe-r3kv.mts）已确认——旧的读-改-写实现在
// 30 并发/上限 10 时全部 30 次放行，最终 KV count=1（后写者覆盖，增量全丢）。
// 修复：checkRateLimitKeyed 在单 isolate 内以 per-key 在途链串行化同 key 的
// 读-改-写；本文件用带延迟的 fake KV 复现该并发场景，断言恰好放行上限次数、
// 且 KV 终值等于上限。跨 isolate 竞态仍存在（KV 无 CAS），见 worker 注释。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkRateLimitKeyed } from "../worker/index";
import type { Env } from "../worker/index";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 带读写延迟的 fake KV：延迟拉宽读-改-写竞态窗口，复现真实 KV 的行为。 */
class DelayedFakeKV {
  store = new Map<string, string>();

  constructor(private delayMs = 5) {}

  async get(key: string, type?: "text" | "json"): Promise<unknown> {
    await sleep(this.delayMs);
    const v = this.store.get(key);
    if (v === undefined) return null;
    return type === "json" ? JSON.parse(v) : v;
  }

  async put(key: string, value: string, _options?: { expirationTtl?: number }): Promise<void> {
    await sleep(this.delayMs);
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

/** 读写即抛错的 KV：应退回内存计数，不阻塞请求。 */
class FailingKV {
  async get(): Promise<unknown> {
    throw new Error("kv down");
  }

  async put(): Promise<void> {
    throw new Error("kv down");
  }

  async delete(): Promise<void> {
    throw new Error("kv down");
  }
}

function makeEnv(kv: unknown): Env {
  return {
    DB: undefined,
    KV: kv as Env["KV"],
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as Env["ASSETS"],
  } as Env;
}

describe("Worker 限流 KV 竞态（6-R3）：并发计数可信", () => {
  it("30 并发/上限 10：恰好放行 10 次，其余 20 次拒绝，最终 KV count=10", async () => {
    const kv = new DelayedFakeKV(5);
    const env = makeEnv(kv);
    const results = await Promise.all(
      Array.from({ length: 30 }, () => checkRateLimitKeyed(env, "auth:1.2.3.4", 10))
    );
    const allowed = results.filter(Boolean).length;
    assert.equal(allowed, 10, `30 并发应恰好放行 10 次，实得 ${allowed} 次`);
    assert.equal(results.filter((r) => !r).length, 20);
    const stored = JSON.parse(kv.store.get("ratelimit:auth:1.2.3.4") as string) as {
      count: number;
      windowStart: number;
    };
    assert.equal(stored.count, 10, `KV 终值应为 10，实得 ${stored.count}`);
  });

  it("串行对照：前 10 次放行，第 11 次拒绝", async () => {
    const kv = new DelayedFakeKV(5);
    const env = makeEnv(kv);
    for (let i = 1; i <= 10; i++) {
      assert.equal(await checkRateLimitKeyed(env, "auth:1.2.3.5", 10), true, `第 ${i} 次应放行`);
    }
    assert.equal(await checkRateLimitKeyed(env, "auth:1.2.3.5", 10), false, "第 11 次应拒绝");
  });

  it("不同 key 互不干扰：两 key 各 12 并发，各放行 10 次", async () => {
    const kv = new DelayedFakeKV(5);
    const env = makeEnv(kv);
    const [a, b] = await Promise.all([
      Promise.all(Array.from({ length: 12 }, () => checkRateLimitKeyed(env, "auth:1.2.3.6", 10))),
      Promise.all(Array.from({ length: 12 }, () => checkRateLimitKeyed(env, "auth:1.2.3.7", 10))),
    ]);
    assert.equal(a.filter(Boolean).length, 10);
    assert.equal(b.filter(Boolean).length, 10);
  });

  it("无 KV 时退回内存：30 并发恰好放行 10 次", async () => {
    const env = makeEnv(undefined);
    const results = await Promise.all(
      Array.from({ length: 30 }, () => checkRateLimitKeyed(env, "auth:1.2.3.8", 10))
    );
    assert.equal(results.filter(Boolean).length, 10);
  });

  it("KV 故障时退回内存计数，不阻塞请求", async () => {
    const env = makeEnv(new FailingKV());
    for (let i = 1; i <= 3; i++) {
      assert.equal(
        await checkRateLimitKeyed(env, "auth:1.2.3.9", 10),
        true,
        `KV 故障时第 ${i} 次仍应放行`
      );
    }
  });
});
