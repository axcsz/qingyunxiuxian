/**
* 青云问道录 · Gemini 道友论道 — 两端共享实现。
*
* 本模块是 worker/index.ts（Cloudflare Worker，生产）与 server.ts
*（Express，仅本地开发镜像）共用的唯一 Gemini 调用实现：
* 两端都只做“解析请求体字段 → 调本模块 → 按返回的 status / error 写响应”，
* 不再各自实现模型名、超时、重试与 JSON 解析。改 Gemini 逻辑只改这里。
*
* 纯运行时无关：只用全局 fetch / AbortSignal，不依赖 Node API、
* 不依赖 @google/genai SDK、不依赖 Workers 绑定，因此两端都能 import。
*
* 关键契约（见 BACKEND.md）：
* - 模型：gemini-2.5-flash（两端统一；旧 server.ts 的错误模型名已删除）。
* - 超时：单次调用 10 秒（AbortSignal.timeout），超时计为可重试失败。
* - 重试：最多 1 次（总共 2 次尝试），仅超时与 5xx 上游状态重试；
* 4xx（含 400 / 401 / 403 / 404 / 429）不重试，立即返回统一错误。
* - JSON 解析失败（含上游包体非 JSON、模型返回文本非 JSON、
* 或解析后缺少 reply 字段）：不重试、不抛错，返回统一错误结构
* { ok: false, status: 502, error: GEMINI_UPSTREAM_ERROR}。
* - 未配置 key：{ ok: false, status: 503, error: GEMINI_NO_KEY_ERROR}。
* - 上游返回的原始错误文本一律不透传给前端（不泄露上游细节）。
*/

export const GEMINI_MODEL = "gemini-2.5-flash";

export const GEMINI_API_URL =
`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

/** 单次 Gemini 调用的超时（毫秒）。 */
export const GEMINI_TIMEOUT_MS = 10_000;

/** 最多尝试次数：首次 + 1 次重试。 */
export const GEMINI_MAX_ATTEMPTS = 2;

/** 未配置 GEMINI_API_KEY 时的统一错误（HTTP 503）。 */
export const GEMINI_NO_KEY_ERROR =
"未配置 GEMINI_API_KEY，可使用快捷论道按钮与道友互动。";

/**
* 上游失败时的统一错误（HTTP 502）。覆盖：上游 4xx / 5xx（重试耗尽后）、
* 超时（重试耗尽后）、网络异常、响应包体非 JSON、模型返回文本非 JSON
* 或缺少 reply 字段。前端只凭 data.error 展示，不区分内部原因。
*/
export const GEMINI_UPSTREAM_ERROR = "传音玉简灵力不稳，请改用快捷论道互动。";

export interface CompanionChatInput {
companionName: string;
companionTitle: string;
companionPersonality: string;
/** 羁绊值，调用方已用 sanitizeNumber 钳制到 0–1000。 */
affinity: number;
playerName: string;
playerRealm: string;
playerSect: string;
userMessage: string;
}

export interface CompanionChatReply {
reply: string;
moodTag: string;
affinityDelta: number;
insightGain: number;
}

export type GeminiChatResult =
| { ok: true; data: CompanionChatReply}
| {
ok: false;
/** 映射到 HTTP 状态：503（未配 key）或 502（其余一切上游/解析失败）。 */
status: 503 | 502;
error: string;
/** 内部原因，仅供服务端日志/测试区分，不返回给前端展示文案之外的字段。 */
reason:
| "missing_key"
| "upstream_4xx"
| "upstream_5xx"
| "timeout"
| "network"
| "parse_error";
};

/**
* 构造 Gemini generateContent 请求体。
* 以 worker/index.ts 原有提示词为准（server.ts 曾用的“好感度分段提示”
* 与 ThinkingLevel.LOW 随 SDK 一并移除，不再是两端差异来源）。
*/
export function buildCompanionRequestBody(input: CompanionChatInput): Record<string, unknown> {
return {
systemInstruction: {
parts: [
{
text: "你是《青云问道录》中的红颜/道友角色。回答需典雅自然、符合角色人设与好感深浅，控制在60至130字之间，简体中文输出。",
},
],
},
contents: [
{
parts: [
{
text: `角色设定：你是修仙界道友（称号：${input.companionTitle}），性格为「${input.companionPersonality}」。当前你与玩家（境界：${input.playerRealm}，宗门：${input.playerSect}）的羁绊值为 ${input.affinity}。玩家向你言道：「${input.userMessage}」。请以第一人称古风口吻回应。`,
},
],
},
],
generationConfig: {
responseMimeType: "application/json",
responseSchema: {
type: "OBJECT",
properties: {
reply: { type: "STRING"},
moodTag: { type: "STRING"},
affinityDelta: { type: "INTEGER"},
insightGain: { type: "INTEGER"},
},
required: ["reply", "moodTag", "affinityDelta", "insightGain"],
},
},
};
}

/**
* 解析模型返回的文本。成功返回 reply 对象；失败返回 null（调用方统一
* 转为 502 GEMINI_UPSTREAM_ERROR，不抛错、不透传原始文本）。
*
* 校验规则（与前端 CompanionPanel 的兜底一致）：
* - 整体须为合法 JSON 对象，且 reply 为非空字符串，否则失败；
* - moodTag 缺失/非字符串时取默认 "颔首"；
* - affinityDelta / insightGain 缺失或非有限数值时取默认 2 / 1。
*/
export function parseCompanionReply(rawText: string): CompanionChatReply | null {
let parsed: unknown;
try {
parsed = JSON.parse(rawText);
} catch {
return null;
}
if (!parsed || typeof parsed!== "object" || Array.isArray(parsed)) return null;
const obj = parsed as Record<string, unknown>;
if (typeof obj.reply!== "string" ||!obj.reply.trim()) return null;
const affinityDelta =
typeof obj.affinityDelta === "number" && Number.isFinite(obj.affinityDelta)
? Math.round(obj.affinityDelta)
: 2;
const insightGain =
typeof obj.insightGain === "number" && Number.isFinite(obj.insightGain)
? Math.round(obj.insightGain)
: 1;
return {
reply: obj.reply,
moodTag: typeof obj.moodTag === "string" && obj.moodTag? obj.moodTag: "颔首",
affinityDelta,
insightGain,
};
}

/** 仅 5xx 上游状态可重试；4xx（含 429）一律不重试。 */
export function isRetryableUpstreamStatus(status: number): boolean {
return status >= 500 && status <= 599;
}

function isTimeoutError(err: unknown): boolean {
return (
err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")
);
}

type FetchFn = typeof fetch;

/**
* 调用 Gemini 道友论道接口（两端唯一入口）。
*
* @param input 调用方已做 sanitizeText / sanitizeNumber 的入参。
* @param apiKey worker 的 env.GEMINI_API_KEY 或 server 的 process.env.GEMINI_API_KEY；
* 缺失时直接返回 503，不发起任何请求。
* @param fetchImpl 默认为全局 fetch；仅测试注入桩使用。
*/
export async function callGeminiCompanion(
input: CompanionChatInput,
apiKey: string | undefined,
fetchImpl: FetchFn = fetch
): Promise<GeminiChatResult> {
if (!apiKey) {
return { ok: false, status: 503, error: GEMINI_NO_KEY_ERROR, reason: "missing_key"};
}

const body = JSON.stringify(buildCompanionRequestBody(input));

for (let attempt = 0; attempt < GEMINI_MAX_ATTEMPTS; attempt++) {
const isLastAttempt = attempt === GEMINI_MAX_ATTEMPTS - 1;
let resp: Response;
try {
resp = await fetchImpl(GEMINI_API_URL, {
method: "POST",
headers: {
"Content-Type": "application/json",
"x-goog-api-key": apiKey,
},
body,
signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
});
} catch (err) {
// 超时（AbortSignal.timeout 触发）才重试；其它网络异常不重试。
if (isTimeoutError(err) &&!isLastAttempt) continue;
return {
ok: false,
status: 502,
error: GEMINI_UPSTREAM_ERROR,
reason: isTimeoutError(err)? "timeout": "network",
};
}

if (!resp.ok) {
if (isRetryableUpstreamStatus(resp.status) &&!isLastAttempt) continue;
return {
ok: false,
status: 502,
error: GEMINI_UPSTREAM_ERROR,
reason: isRetryableUpstreamStatus(resp.status)? "upstream_5xx": "upstream_4xx",
};
}

// 上游包体非 JSON、或模型文本非 JSON / 缺 reply：统一解析失败，不重试。
let envelope: unknown;
try {
envelope = await resp.json();
} catch {
return { ok: false, status: 502, error: GEMINI_UPSTREAM_ERROR, reason: "parse_error"};
}
const rawText =
(envelope as { candidates?: Array<{ content?: { parts?: Array<{ text?: string}>}}>})
.candidates?.[0]?.content?.parts?.[0]?.text?? "";
const parsed = parseCompanionReply(rawText);
if (!parsed) {
return { ok: false, status: 502, error: GEMINI_UPSTREAM_ERROR, reason: "parse_error"};
}
return { ok: true, data: parsed};
}

// 循环只会经 return 退出；兜底不可达分支，保持类型完备。
return { ok: false, status: 502, error: GEMINI_UPSTREAM_ERROR, reason: "timeout"};
}
