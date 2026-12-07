/**
 * 青云问道录 · 存档签名 — 两端共享实现（第 9 步）。
 *
 * 用途：防“上限内编造数值”。范围校验（getSaveValidationError）只能拦住
 * 超出上限的存档，拦不住上限内的凭空编造（例如把灵石从 160 改成 9,900 万）。
 * 签名把“服务端签发过的存档检查点”绑进流程：服务端每次保存时用环境密钥
 * 对存档体做 HMAC-SHA256 签名并随存档一起存下来；下次保存时，客户端须出示
 * 上一次服务端签发的签名（对“上一次存档体”有效），服务端验签通过才接受
 * 新存档并签发新签名。凭空编造的存档没有签发链，第一次就会被拦下。
 *
 * 明确不是什么：这不是服务端权威数值模拟。拿到一个合法签名的旧档后，
 * 攻击者仍可在范围校验内改动数值再提交——但他改动后的新存档若想继续被
 * 接受，仍须出示与“服务端最后一次签发状态”匹配的签名，而他手里的签名
 * 只对旧状态有效；结合一次性旧档迁移窗口（见 checkPresentedSignature），
 * 攻击面从“任意编造直接入库”收窄为“须先拿到一个服务端签发的存档”。
 * 彻底解决需服务端权威模拟（重放每一步操作），超出本次范围，见 SECURITY.md。
 *
 * 纯运行时无关：只用全局 WebCrypto（crypto.subtle）与 TextEncoder，
 * 不依赖 Node API、不引新依赖，因此 server.ts（Node）与 worker/index.ts
 *（Cloudflare Workers）都能 import。密钥本身绝不写进代码，
 * 只从环境取（server：SAVE_SIGNING_SECRET 环境变量；
 * worker：同名绑定/变量），见 .env.example 占位符。
 */

/** 签名算法（文档与日志用，不进入签名体本身）。 */
export const SAVE_SIGNING_ALGORITHM = "HMAC-SHA256";

/** 密钥最短长度：低于此长度视为未配置（防弱密钥悄悄生效）。 */
export const SAVE_SIGNING_MIN_SECRET_LENGTH = 16;

/** 密钥是否已配置且达到最短长度。 */
export function isSigningConfigured(secret: string | undefined | null): boolean {
  return typeof secret === "string" && secret.length >= SAVE_SIGNING_MIN_SECRET_LENGTH;
}

/**
 * 规范序列化：递归按键名排序后 JSON.stringify。
 * 同一存档体无论字段插入顺序如何，签名输入都相同；
 * undefined 字段按 JSON.stringify 惯例丢弃（对象值）/转 null（数组元素）。
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts: string[] = [];
  for (const k of keys) {
    const v = obj[k];
    if (v === undefined) continue;
    parts.push(`${JSON.stringify(k)}:${canonicalStringify(v)}`);
  }
  return `{${parts.join(",")}}`;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** 恒定时间比较（防时序侧信道；长度不同直接 false）。 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message)
  );
  return toHex(new Uint8Array(sig));
}

/**
 * 对存档体签名，返回 64 位小写十六进制 HMAC-SHA256。
 * 调用方须先用 isSigningConfigured 确认密钥已配置。
 */
export async function signSaveState(secret: string, state: unknown): Promise<string> {
  return hmacSha256Hex(secret, canonicalStringify(state));
}

/**
 * 验签：签名须为 signSaveState(secret, state) 的恒定时间相等结果。
 * 任何非字符串/长度异常的签名直接 false，不抛错。
 */
export async function verifySaveSignature(
  secret: string,
  state: unknown,
  signature: unknown
): Promise<boolean> {
  if (typeof signature !== "string" || signature.length !== 64) return false;
  const expected = await signSaveState(secret, state);
  return timingSafeEqualHex(signature, expected);
}

export interface PresentedSignatureCheck {
  /** signingEnabled：是否启用了签名（密钥已配置）。 */
  signingEnabled: boolean;
  /** storedSignature：服务端存着的、上一次签发给该账号的签名（无则为 null）。 */
  storedSignature: string | null;
  /** presentedSignature：本次请求里客户端出示的签名（缺失为 undefined）。 */
  presentedSignature: unknown;
  /**
   * expectedSignature：服务端用密钥对“服务端存着的上一次存档体”
   * 重算出的签名（无上一次存档时为 null）。
   */
  expectedSignature: string | null;
  /** legacyGraceConsumed：该账号是否已消耗过一次无签名迁移宽容。 */
  legacyGraceConsumed: boolean;
}

export interface PresentedSignatureVerdict {
  /** 是否接受本次保存。 */
  ok: boolean;
  /**
   * 本次是否消耗了无签名迁移宽容（调用方应在接受后把账号的
   * legacyUnsignedSaveAccepted 置 true；ok 为 false 时忽略）。
   */
  consumeGrace: boolean;
}

/**
 * 判定本次保存出示的签名是否可接受（纯函数，便于单测）。
 *
 * 规则（按顺序）：
 * 1. 未启用签名 → 直接接受（退回范围校验，见 SECURITY.md）。
 * 2. 服务端没有上一次签名（首存/旧档未签发）→ 接受，调用方签发新签名。
 * 3. 客户端出示的签名与服务端重算的期望签名恒定时间相等 → 接受。
 * 4. 客户端未出示签名且该账号还没消耗过迁移宽容 → 接受一次，
 *    调用方把 legacyUnsignedSaveAccepted 置 true（下次再无签名即拒绝）。
 * 5. 其余（签名对不上、或宽容已消耗又无签名）→ 拒绝 400。
 */
export function checkPresentedSignature(
  check: PresentedSignatureCheck
): PresentedSignatureVerdict {
  if (!check.signingEnabled) return { ok: true, consumeGrace: false };
  if (!check.storedSignature || !check.expectedSignature) {
    return { ok: true, consumeGrace: false };
  }
  if (
    typeof check.presentedSignature === "string" &&
    check.presentedSignature.length > 0 &&
    timingSafeEqualHex(check.presentedSignature, check.expectedSignature)
  ) {
    return { ok: true, consumeGrace: false };
  }
  if (
    (check.presentedSignature === undefined ||
      check.presentedSignature === null ||
      check.presentedSignature === "") &&
    !check.legacyGraceConsumed
  ) {
    return { ok: true, consumeGrace: true };
  }
  return { ok: false, consumeGrace: false };
}
