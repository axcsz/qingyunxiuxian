# 青云问道录 · 后端合一说明（BACKEND.md）

> 生产后端：`worker/index.ts`（Cloudflare Worker，D1 + KV + 静态资源）。
> 本地后端：`server.ts`（Express，仅本地开发镜像）。
> 唯一事实来源是 worker；改业务逻辑只改 worker，再同步 server。
> 本文件记录第 3 步（后端合一 + Gemini，P0）的合一方案与验证结果。

## 1. 合一方案

### 选的方案：共享 Gemini 模块 + 镜像对照，暂不全量抽公共层

| 层 | 做法 | 文件 |
|---|---|---|
| Gemini 调用 | **真正共用一份实现**：新建 `shared/gemini.ts`，worker 与 server 都只做“解析请求字段 → 调 `callGeminiCompanion()` → 按返回的 `status / error` 写响应”。模型名、提示词、超时、重试、JSON 解析只存在于这一份代码里 | `shared/gemini.ts` |
| 鉴权 / 存档 | **镜像对照，不抽公共模块**：存储后端本质不同（生产 D1 + KV，本地进程内 Map），抽抽象层会同时改两端存储与并行安全整改，风险大于收益。两端的校验规则、限流常量、错误文案与状态码已逐字对齐（见 §2）；`server.ts` 文件头已写明“本地镜像，以 worker/index.ts 为准” | `worker/index.ts`、`server.ts` |
| 静态托管 | worker 走 `ASSETS` 绑定；server 开发走 Vite 中间件、生产走 `dist` 静态托管 + SPA 回退（本地必需逻辑，保留） | — |

**为什么不把鉴权/存档也抽成共享模块**：两端存储 API（D1 prepare/bind、KV get/put vs Node Map）与密码哈希实现（WebCrypto vs Node `crypto.pbkdf2Sync`）都不同，抽公共层等于重写存储抽象；且并行子代理正在改同一批校验/限流代码，全量抽取会直接冲突。本步的合一目标是“不再双实现漂移”，Gemini 是漂移最严重的一处（模型名都不一致），已彻底合一；鉴权/存档用“逐字对齐 + 文件头声明 + 本文件对照表”约束，后续如需再抽，可从 `getSaveValidationError` 这类已逐字相同的纯函数开始。

### 本步改了什么（与改动前对比）

- `shared/gemini.ts`（新增）：唯一 Gemini 实现（§3、§4）。
- `worker/index.ts`：`handleCompanionChat` 的内联 `fetch` + `JSON.parse` 改为调 `callGeminiCompanion()`；其余逻辑未动。提示词、系统指令、responseSchema 与改动前 worker 的版本逐字相同。
- `server.ts`：
  - 删除 `@google/genai` SDK 调用（`GoogleGenAI`、`createAiClient`、`extractApiError`、`ThinkingLevel`、`Type` 全部移除）；`/api/companion/chat` 改为调 `callGeminiCompanion()`，与 worker 同行为。
  - 文件头增加镜像声明（见上表）。
  - 其余逻辑（鉴权、存档、限流、校验）未动。
- `package.json` 未改：`@google/genai` 依赖仍在，但已无任何代码 import 它，后续可单独清理（见 §6）。

### 并行冲突说明（已发生，如实记录）

本步执行期间，另一并行子代理同时在改 `server.ts` / `worker/index.ts`（存档安全校验 `getSaveValidationError`、限流、`/api/save/:key` 下线）。中途一度观测到：

- `worker/index.ts` 由 873 行增至 1073 行（新增限流与数值校验）；
- `server.ts` 中间态曾缺失 `SAVE_KEY_RE` / `localCloudSaves` 定义导致 `tsc` 短暂报错，约 2 分钟后稳定为 711 行且 `tsc` 通过。

处理方式：等待两文件 mtime 稳定 60 秒以上、`tsc` 通过后，再以最终版（worker 1073 行、server 711 行）为基础做本步改动；本步未碰校验/限流/`/api/save` 相关代码，只改了 Gemini 调用与 `server.ts` 文件头。最终 `tsc` / `build` 均通过（§5）。

## 2. 两端接口对照表

前端实际调用点（`grep -rn "/api" src/`，2026-12-07 核查）：

| 前端位置 | 调用 |
|---|---|
| `src/hooks/useGameState.ts:74` | `PUT /api/account/save` |
| `src/hooks/useGameState.ts:114, 168` | `POST /api/auth/logout` |
| `src/hooks/useGameState.ts:179` | `GET /api/auth/session` |
| `src/components/CompanionPanel.tsx:58` | `POST /api/companion/chat` |
| `src/components/AccountAuthModal.tsx:73` | `POST /api/auth/register` 或 `POST /api/auth/login` |
| — | 前端**不调用** `/api/save/*`（grep 无结果），因此两端将其下线为 410 不影响前端 |

后端接口（两端路由一致；差异只在存储层，见“差异”列）：

| 方法与路径 | Worker（生产） | server.ts（本地镜像） | 差异 |
|---|---|---|---|
| `GET /api/health` | `{ ok: true, d1Bound, kvBound }` | `{ ok: true, d1Bound: false, kvBound: false, localPreview: true }` | 本地无 D1/KV，固定标明 localPreview |
| `POST /api/auth/register` | D1 建账号 + 可选初始存档，限流 10/分钟/IP | 内存 Map 建账号 + 可选初始存档，同限流 | 存储不同；错误文案/状态码（400/409/413/429）一致；初始存档校验 `getSaveValidationError` 两端逐字相同；第 9 步起注册签发存档签名并返回 `signature`（见 §7） |
| `POST /api/auth/login` | D1 查账号 + PBKDF2 验密，KV/D1 取存档，限流 | 内存 Map 查账号 + PBKDF2 验密，同限流 | 成功响应多 `source` 字段：worker 为 `"d1"`/`"kv"`，本地为 `"local-memory"`；第 9 步起登录失败锁定（同一 IP+用户名 5 次失败锁 15 分钟，429）与签名返回（见 §7） |
| `POST /api/auth/logout` | 删 D1 会话 + KV 会话 | 删内存会话 | 同上；无会话也返回 `{ ok: true }` |
| `GET /api/auth/session` | 验 Bearer 会话（滑动续期，60 秒节流） | 验 Bearer 会话（每次请求都续期） | **已知差异**：worker 的 `extendSession` 在 60 秒内不重复写 D1/KV，本地每次续期；对外响应结构一致 |
| `GET /api/account/save` | KV 优先、D1 兜底；D1 存档损坏 → 500 | 内存直接返回 | 存储不同；未登录 401、账户不存在 404 一致；第 9 步起读取时验签，签名不符返回 500“云端存档数据损坏”（见 §7） |
| `PUT /api/account/save` | 413（>256KB）→ 400（校验失败，含原因）→ 写 D1 + KV，限流 | 400（校验失败，含原因）→ 写内存，限流 | 存储不同；校验函数两端逐字相同；worker 另有请求体 413 判定，本地由 `express.json({ limit: "256kb" })` 兜底；第 9 步起保存时验签（错签/宽容耗尽后无签 → 400）并签发新签名返回（见 §7） |
| `/api/save/*`（任意方法） | **410 Gone**（P0 安全整改后下线） | **410 Gone**（`app.use("/api/save", …)`） | 一致；文案相同 |
| `POST /api/companion/chat` | 见 §3、§4（共享实现） | 见 §3、§4（共享实现） | **无差异**：同一份 `shared/gemini.ts`；第 9 步起两端均加限流（每账号 5 次/分钟 + 每 IP 20 次/分钟，见 §7） |
| 非 `/api/*` | `env.ASSETS.fetch(request)`（SPA） | 开发：Vite 中间件；生产：`dist` 静态 + SPA 回退 | 各自运行时的静态托管方式 |

校验一致性核查（2026-12-07，用脚本逐字比对）：`getSaveValidationError`、`REALM_REQUIRED_CULTIVATION`（52 阶修为表）、`SAVE_NUM_LIMITS` 在两端**逐字相同**；限流常量（窗口 60 秒、上限 10 次）与 429 文案两端相同。限流实现本身因运行环境不同而分开写（worker 读 `cf-connecting-ip`，本地读 `x-forwarded-for` / `req.ip`），属意料内的环境差异。第 9 步起，签名（`shared/save-signing.ts`）与登录锁定纯逻辑（`shared/login-lockout.ts`）改为**真正共用的共享模块**，两端只差存储层（D1/KV vs 内存 Map）；Worker 限流计数改为 KV 持久化（`ratelimit:<key>`，TTL 60s），KV 不可用时退回内存。

## 3. 模型

- **模型名：`gemini-2.5-flash`**，两端统一，定义在 `shared/gemini.ts` 的 `GEMINI_MODEL` 常量，请求 URL 为 `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`。
- server.ts 原用的错误模型名已随 `@google/genai` SDK 调用一并删除；全仓 grep 该旧模型名（排除 node_modules/dist）为 **0 处**（2026-12-07 验证，本文档刻意不写出该字符串，以免文档本身成为 grep 命中）。
- 提示词以 worker 原版为准：server 曾用的“好感度分段提示（0 为初识，100 以上为知己，300 以上为生死道侣）”与 SDK 专属的 `ThinkingLevel.LOW` 已移除，不再是两端差异来源。系统指令、responseSchema（`reply / moodTag / affinityDelta / insightGain`，均为必填）与 worker 原版逐字相同。

## 4. 超时 / 重试 / JSON 失败处理规则

实现位置：`shared/gemini.ts` 的 `callGeminiCompanion()`，两端共用，行为逐字一致。

| 情形 | 处理 |
|---|---|
| 未配置 `GEMINI_API_KEY` | 不发起请求，直接返回 `{ error: "未配置 GEMINI_API_KEY，可使用快捷论道按钮与道友互动。" }`，HTTP **503**（两端统一为 worker 原文案；server 旧文案“请在 Settings > Secrets 中配置…”已废弃） |
| 单次调用超时 | `AbortSignal.timeout(10_000)`，**10 秒**即中止；视为可重试失败 |
| 重试 | 最多 **1 次**（总共 2 次尝试）。**仅超时与 5xx 上游状态重试**；**4xx 一律不重试**（含 400 / 401 / 403 / 404 / **429**）；网络异常（非超时，如 DNS/连接失败）不重试 |
| 上游非 200（重试耗尽后） | 统一返回 `{ error: "传音玉简灵力不稳，请改用快捷论道互动。" }`，HTTP **502**；上游原始错误文本不透传给前端 |
| JSON 解析失败 | 以下情形全部统一为 HTTP **502** + 上述同一错误文案，**不重试、不抛错、不吞成 200**：上游响应包体非 JSON；模型返回文本非 JSON；解析后不是对象；缺少 `reply` 字段或 `reply` 为空字符串。内部原因以 `reason: "parse_error"` 区分，仅用于服务端/测试，不进入前端文案 |
| 成功响应字段兜底 | `reply` 必须为非空字符串；`moodTag` 缺失/非字符串时取 `"颔首"`；`affinityDelta` / `insightGain` 缺失或非有限数值时取 `2` / `1`（与前端 `CompanionPanel.tsx` 的 `?? 2 / ?? 1`、`|| "颔首"` 兜底一致） |
| 成功 | 直接返回解析后的 `{ reply, moodTag, affinityDelta, insightGain }`，HTTP 200 |

> 注意：server 旧的 `extractApiError` 会把上游原始错误文本截取 140 字拼进 502 响应（可能泄露上游细节），且把 403 映射为 403、429 映射为 429；合一后两端统一为：未配 key → 503，其余一切失败 → 502 同一文案。前端 `CompanionPanel` 只依赖 `resp.ok` 与 `data.error`，行为不受影响。

## 5. 验证结果（2026-12-07）

| 验证 | 命令 / 方法 | 结果 |
|---|---|---|
| 模型名无残留 | 全仓 grep 旧错误模型名（排除 node_modules/dist） | **0 处** |
| 类型检查 | `npx tsc --noEmit` | **通过**（无输出，退出码 0） |
| 前端构建 | `npm run build` | **通过**（`✓ built in 616ms`；仅有既有 chunk > 500 kB 警告） |
| 共享模块桩测试 | `tsx /tmp/gemini-test/test.ts`（注入桩 fetch，21 条断言） | **21/21 通过**：无 key 503 且 0 次请求；400/429 → 502 且只调 1 次；500 后成功 → 2 次调用成功；500 两次 → 502；超时后成功 → 2 次调用成功；模型文本非 JSON / 缺 reply / 上游包体非 JSON → 502 `parse_error` 且只调 1 次；网络异常 → 502 且只调 1 次；默认值兜底一致；请求 URL 为 `gemini-2.5-flash` |
| Worker 接线测试 | `tsx /tmp/gemini-test/worker-harness.ts`（mock env 直接调 worker `fetch`） | **4/4 通过**：`/api/health` 200；无 key 时 `/api/companion/chat` → 503 统一文案；`/api/save/*` → 410；坏 JSON 请求体 → 400 |
| Worker 打包 | `esbuild worker/index.ts --bundle --format=esm --platform=neutral`（模拟 wrangler 打包，验证 `../shared/gemini` 能被打包） | **通过**；产物含 `gemini-2.5-flash` 1 处，错误模型名 0 处。未跑真实 `wrangler deploy`（无部署凭证） |
| 本地服务器实测（无 key） | 启动 `tsx server.ts`（`GEMINI_API_KEY` 未设置），curl | `/api/health` → 200；`POST /api/companion/chat` → **503** 统一文案；`GET /api/save/abc123` → **410** |
| 本地服务器实测（假 key） | 同上，`GEMINI_API_KEY=dummy-invalid-key-12345`，curl 计时 | `POST /api/companion/chat` → **502** 统一文案，耗时 **20.02 秒 = 2 次 × 10 秒超时**：本机到上游端点两次均超时触发重试，符合“超时重试 1 次”规则。说明本机验证环境到 Google 上游端点的直连不畅，**上游 4xx 不重试的分支由桩测试覆盖，未由真实上游 400 覆盖**（见 §6） |

补充说明：

- 依赖安装：本机无 `node_modules`，`npm install` 首次因既有 peer 冲突失败（`esbuild ^0.25.0` 与 vite 8.4 要求的 `^0.27.0 || ^0.28.0` 冲突），改用 `npm install --legacy-peer-deps` 后成功；该冲突与本步改动无关，`package.json` 未动。安装产生了 `node_modules/` 与 `package-lock.json`（原项目只有 `bun.lock`），属于验证副作用。
- 密钥：全仓无真实 `GEMINI_API_KEY`，只有 `.env.example` 中的占位符与代码里对环境变量名的引用；本步未查找、未写入、未泄露任何密钥。实测用的 `dummy-invalid-key-12345` 是现编的假值。

## 6. 未完成 / 风险 / 后续建议

1. **真实上游 4xx 分支未由真 key 覆盖**：假 key 实测走的是“超时 → 重试 → 502”路径（本机到上游不通），4xx 不重试只由桩测试证明。部署后建议用真实 key 对 `/api/companion/chat` 做一次真调用，确认 200 成功路径与（若 key 失效）4xx 立即 502。
2. **`@google/genai` 依赖残留**：✅ 第 9 步已清理。`@google/genai`、`autoprefixer`、`motion`
   均已从 `package.json` 移除（grep 零引用）；保留 `package-lock.json`、删除 `bun.lock`
   （`npm ci` 要求，见 CHANGELOG.md 第 9 步）；`esbuild` 保留（Worker 打包检查工具）。
3. **鉴权/存档仍是两份实现**：仅校验文本逐字相同，存储层分开。后续若改校验规则，须两端同步改，或从已逐字相同的纯函数起抽共享模块。`server.ts` 文件头已作此声明。第 9 步起，签名与登录锁定纯逻辑已抽为共享模块（`shared/save-signing.ts`、`shared/login-lockout.ts`），见 §7。
4. **已知保留差异**：会话滑动续期的 60 秒节流（worker 有、本地无）、`source` 字段值、注册请求体超限的 413 判定位置、限流 IP 取值来源（见 §2 表）。均不影响前端。
5. **Worker 限流非全局精确**：✅ 第 9 步已升级为 KV 持久化计数（`ratelimit:<key>`，TTL 60s），
   KV 不可用时退回内存。仍有先读后写小竞态，限流是近似值；严格限流需 Cloudflare Rate Limiting 规则。
6. **验证用开发服务器残留**：本步实测启动的 `tsx server.ts`（假 key）在报告时仍在监听 `0.0.0.0:3000`（PID 7289），因停止操作未获批而未再次尝试停止；请协调员/用户自行停止该进程（`kill 7289`，或重启后即消失）。该进程仅用于本地验证，不影响生产 Worker。

## 7. 第 9 步：依赖清理与安全进阶（2026-12-07，详见 SECURITY.md §7、CHANGELOG.md）

- **共享模块新增**：`shared/save-signing.ts`（HMAC-SHA256 存档签名，WebCrypto，无新依赖）与
  `shared/login-lockout.ts`（登录锁定纯逻辑：同一 IP+用户名连续 5 次失败锁 15 分钟），两端共用，
  只差存储层。**鉴权/存档的共享化由此开始**：此前“暂不全量抽公共层”的理由（存储 API 不同）
  仍成立，但纯函数（签名、锁定判定）已证明可以先抽，下一轮可继续从 `getSaveValidationError`
  这类纯函数起抽。
- **限流存储变化**：Worker 由内存 Map 改为 KV 持久化计数（`ratelimit:<key>` → `{count, windowStart}`，
  TTL 60 秒），KV 不可用或抛错时退回内存 Map；阈值不变（注册/登录/存档写入每 IP 每分钟 10 次）。
  论道新增双桶限流（每账号 5 次/分钟、每 IP 20 次/分钟），两端复用既有 helper，未另写一套。
  server 端保持内存 Map（本地无 KV）。登录锁定：server 内存 Map，Worker 优先 KV
  （`login_lock:<ip>:<username>`，TTL 900 秒），KV 不可用退回内存。
- **存档签名**：D1 新增 `save_signature` / `legacy_unsigned_save_accepted` 两列
  （`migrations/0003_save_signature.sql`）；CI 迁移步骤由只施 0001 改为按序施 0001/0002/0003
  （0003 有探针守卫防重复列失败），并新增密钥同步步骤（仅当仓库已配 `SAVE_SIGNING_SECRET` 时
  执行 `wrangler secret put`）。未配密钥时退回只做范围校验，不拒绝存档。
- **验证**：`tsc` ✅、`build` ✅、`npm test` **56/56** ✅（新增 `tests/security.test.ts`，12 单测）；
  `npm ci --legacy-peer-deps` 131 个包；本地冒烟 45 项检查全过（两轮服务均已停、端口 3000 已释放）。
