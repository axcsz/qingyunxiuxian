/**
 * 青云问道录 · 登录失败锁定 — 两端共享的纯逻辑（第 9 步）。
 *
 * 存储由调用方提供：server.ts 用进程内 Map（本地无 KV），
 * worker/index.ts 优先用 KV 持久化（KV 不可用时退回进程内 Map，
 * 见 worker 内注释）。本模块只含阈值与无副作用的纯函数，
 * 两端行为因此天然一致；验证码不做（需选第三方服务，见 SECURITY.md）。
 */

/** 同一 IP+用户名连续失败达到此次数即锁定。 */
export const LOGIN_LOCKOUT_MAX_FAILURES = 5;

/** 锁定持续时间（毫秒）：15 分钟。 */
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export interface LoginLockoutRecord {
  /** 连续失败次数（成功登录后清零）。 */
  failCount: number;
  /** 锁定截止时间戳（毫秒）；0 表示未锁定。 */
  lockedUntil: number;
}

/** 该记录在 now 时刻是否处于锁定中。 */
export function isLoginLocked(record: LoginLockoutRecord | undefined, now: number): boolean {
  if (!record) return false;
  return record.lockedUntil > now;
}

/** 锁定剩余毫秒数（未锁定为 0）。 */
export function loginLockoutRemainingMs(
  record: LoginLockoutRecord | undefined,
  now: number
): number {
  if (!record) return 0;
  return Math.max(0, record.lockedUntil - now);
}

/**
 * 记录一次登录失败，返回新记录（不修改入参）。
 * 连续失败达到 LOGIN_LOCKOUT_MAX_FAILURES 时锁定 LOGIN_LOCKOUT_MS。
 * 注意：格式错误（400）的请求不计入失败，只有“账号或密码有误”（401）才计。
 */
export function recordLoginFailure(
  record: LoginLockoutRecord | undefined,
  now: number
): LoginLockoutRecord {
  const failCount = (record?.failCount ?? 0) + 1;
  return {
    failCount,
    lockedUntil: failCount >= LOGIN_LOCKOUT_MAX_FAILURES ? now + LOGIN_LOCKOUT_MS : 0,
  };
}
