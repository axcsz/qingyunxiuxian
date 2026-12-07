# 青云问道录 — 开发变更日志

> 2026-12-07 改名：墨渊仙途 → 青云问道录（原名）。显示名、游戏内 UI、Gemini 人设、文档标题与主题键已改；Cloudflare D1/KV 标识（moyuan-xiantu-db / moyuan-xiantu-kv）与工作目录名未动（见残留）。

> 执行日期：2026-12-07。按评审结论 P0→P1 顺序开发，用户指令“按照你的思路来，不用逐步问我”。
> 原 zip 保留在 `~/workspace/user/files/-_-.zip`，未动。所有改动在 `~/workspace/moyuan-xiantu/` 工作副本。

## 内容扩充：妖兽 48 只、奇遇 45 条（2026-12-07）

- 合入 `new-content-draft.ts` 草稿：新妖兽 16 只（1–4 阶各 1 只、5–10 阶各 2 只）、新奇遇 15 个（五大地界各 3 个，每奇遇 3 选项）。妖兽 32 → 48 只，奇遇 30 → 45 条；每 tier 4–6 只。
- 数值红线守住：新怪同境界奖励未超该境界现有最优怪（如 10 阶新怪修为最高 2500 / 旧最优 2620），奇遇奖励与同地界现有奇遇同量级；地界按 recommendedTier / minRealmIndex 归属（1 阶→青岚、2 阶→太古、3 阶→云梦、4 阶→幽冥、5 阶及以上→天机）。
- 掉落与奖励名已对导入后的物品表核对：15 个掉落物品 ID、20 个奖励名全部存在（「道友契机」为既有特殊奖励名，沿用旧口径）；灵宠掉落 3 只（玉龟、雷鹰、麒麟）均在灵宠表内。
- 计数断言同步更新：测试怪物分布断言 32 只/3–4 只 → 48 只/4–6 只，内容校验同改；草稿文件已合入后删除。
- 验证：`tsc`、build、测试 56/56、内容校验 1373 项 0 失败、平衡模拟 PASS（混合 B 860.1h 不变）。

## 表格导入：丹药功法按 Excel 重做（2026-12-07）

- 来源：`~/workspace/your_files/dan-yao-gong-fa-shu-zhi-biao/dan-yao-gong-fa-shu-zhi-biao.xlsx`（11 张表版；用户新传的 9 张表版是旧版，未用）。只做丹药功法，不动地界门槛、登录态、README、部署配置。
- 导入：丹药 27 味（表格 52 味中 27 味）+ 丹方 27 张 + 新材料 31 味；功法 42 门（表格全部）分入八大宗门。物品 35 → 80 件，丹方 17 → 31 张。
- 品级映射（表格 1–6 品 → 游戏六品，一一对应；表格无 7–9 品丹药）：1 品→凡品、2 品→灵品、3 品→宝品、4 品→地品、5 品→天品、6 品→仙品。类型 `SpiritRootRarity` 补上仙品（此前只有五档）。
- 修为换算（按「境界速查」需求：炼气 1000 / 筑基 5000 / 金丹 25000 / 元婴 120000 / 化神 600000 / 炼虚 3000000）：修为值 ÷ 对应境界需求，夹在 5%–35%（如养气丹 80/1000=8%、归元丹 2500/25000=10%）；修炼速度% ×0.25（如聚气丹 20%→5%，与旧测试锚点一致）。突破成功率% 直接作 tribulationBoost；气血回复% → 新增 `hpRestorePct` 字段（`handleUseItem` 按最大气血结算）；悟性/寿元/亲和照原文。
- 品质：表格 52 行品质列全为中品，故全部丹药按中品基准落表；「平衡参数」品质倍率表（下品 0.8/0.6/1.5、中品 1/1/1、上品 1.3/1.8/0.5、极品 1.8/3/0）原文转录为 `PILL_QUALITY_MULTIPLIERS` 常量，作后续炼丹品质档位的校准依据（游戏当前无品质变体机制，丹纹仅展示）。
- 功法：名称、修炼加成%、攻击+、价格（灵石/贡献）照表格原文；`costContribution` 即表格原价（仙阶 45–50 万；宗门任务每次 +35~95 贡献，高阶功法为表格原设计的终局研磨，贡献获取速率如需匹配表格 1:1 假设须另调）。核心属性加成中防御/气血/神识/速度/暴击等因功法结构只有修炼+攻击两项而未落（见残留）。功法分宗按主题（剑→青云、丹火→丹鼎、佛→金刚、魔→幽冥、符→玄符、阵雷→天机等），表格「获取方式」列不指定游戏宗门。
- 保留的 4 味旧丹（表格无 7–9 品对应）：合体渡劫丹、大乘渡劫丹、渡劫护心丹、九转造化仙丹；跳过的 25 味（无对应游戏机制：回灵/养神/解毒/复活、战斗增益 6、毒药 4、洗髓/塑骨/淬骨、辟谷/定颜、化浊/净脉/无垢、化形、造化）见报告。
- 旧档兼容：`migrateState` 将 11 个已删丹药 ID 映射到最近的表格等价丹，删除未知物品键，过滤已失效的旧功法 ID；怪物掉落、秘境掉落、试炼塔首通、奇遇/主线奖励名全部指向新丹药名。
- 验证：`tsc`、`npm run build`、测试 56/56、内容校验 1000 项 0 失败、平衡模拟 PASS（混合 B 860.1h 不变，十段偏差全在 ±30% 内）。

## 部署后迭代（2026-12-07）

- 登录态持久化：token 存 localStorage，刷新后恢复登录并校验云端存档；失效才退出。
- 历练地界按境界开放：青岚山脉·炼气、太古剑冢·筑基、云梦泽畔·金丹、幽冥古墟·元婴、天机仙坊·化神；未达境界的地界按钮置灰带锁。
- 山野刷怪独立成页：从历练探索区拆出 `ArenaHunt.tsx`，历练子导航新增「山野刷怪」（山野历练之后）。
- README 重写：玩法、技术栈、本地运行、部署与安全说明。
- 地界与内容同调：妖兽按推荐境界、奇遇按最低境界重新归属地界（1阶→青岚、2阶→太古、3阶→云梦、4阶→幽冥、5阶及以上→天机；两只叙事点明幽冥的妖兽例外留在幽冥古墟）；奇遇池与刷怪列表只放已开放地界的内容，旧档选中的妖兽超限时回落。数值模拟仍 PASS（混合 B 860.1h 不变）。
- README 移除未启用的 Gemini / 存档签名相关表述（密钥均未配置）。
- 首个发行版 v1.0.0。

## 部署修复（2026-12-07，部署后）

- GitHub Actions 首次部署失败：`npm ci` 报 ERESOLVE，vite@8.4.1 要求 peerOptional esbuild `^0.27.0 || ^0.28.0`，项目锁定 esbuild 0.25.12。修复：esbuild `^0.25.0` → `^0.28.0`（锁文件同步到 0.28.2），本地严格 `npm ci`（129 包）+ `tsc` + `npm run build` + 测试 56/56 全过。
- 同日另一次部署失败：deploy.yml 第 56/64 行 `if: ${{ secrets.XXX != '' }}`，GitHub 不允许在 if 条件里用 secrets，工作流文件无效（Startup failure）。修复：去掉 if，改成步骤内判断 secret 为空则跳过。

## 最终验证（2026-12-07 整合复核，全部通过）

| 验证 | 结果 |
|---|---|
| `npx tsc --noEmit` | 通过（退出码 0） |
| `npm run build` | 通过（仅既有 chunk > 500 kB 警告，与本次无关） |
| `npm test` | 56/56 通过（13 组；第 9 步新增 12 个单测，见下） |
| `node scripts/simulate-balance.mjs` | 通过，第 8 步验收 PASS（混合 B 860.1h 不变，十段偏差全在 ±30% 内） |
| `node scripts/check-content.mjs` | 994 项检查，0 失败 |
| `grep gemini-4-hydrogen` 全仓 | 0 处 |
| 本地冒烟（第 9 步，`npx tsx server.ts` 两轮） | 45 项检查全过（配密钥轮 39 项 + 未配密钥轮 6 项），端口 3000 已释放 |

## 第 1 步：数值模拟（P0）— 详见 simulation-report.md

- 新增 `scripts/simulate-balance.mjs`（纯 Node，不引游戏代码，公式抄录自源码并注行号；改前/改后双常量集，一次运行输出对照）。
- **核心发现**：混合玩法（打坐+挂机+扫荡全开）改前 **2.2 小时打通真仙圆满**，目标合计约 288h+；画像间收入差 27 倍，不存在一条需求曲线能同时满足三者。
- 最小平衡修复（改前 → 改后）：
  - 扫荡：冷却 30,000ms → 300,000ms；单次修为上限无 → 4,000/场；新增境界封顶 clamp 到 `required×1.25`。
  - 试炼指数奖励：`920×1.28^(层-1)` / `2200×1.3^(层-1)` 改为指数按 `min(层,12)` 计；L20 首通修为雷渊 100,179→13,903、幻境 321,622→39,428。
  - 怪物数值（7 只）：修为/场 狼 38→60、蟒 82→120、傀 195→260、煞将 480→480、雷蛟 1250→**700**、炎魔 4200→**1100**、魔君 18500→**2200**；炎魔/魔君 hp/攻/防同步上调。
  - 寿元：流速 `1/15` → `1/60` 年/秒；开局不突破存活预算 26 分钟 → 104 分钟；长生阈值 `index>=48` → `>=51`（仅真仙圆满）；真仙 `lifespanGain` 20000/30000/45000/99999 → 8000/12000/18000/30000。
  - 渡劫：基础成率外加成合计超 30 的部分只计 40%；最终成率上限 98% → 95%。B 画像真仙圆满 90%→57.6%。
- 模拟前后耗时对照（混合 B）：合计 2.2h → **31.2h（×14.2）**；挂机相对打坐 43.7× → 2.3–4.1×；扫荡真仙 5,380/s（32.6×）→ 40/s（0.2×）；只打坐 A 画像改后全程无死亡。
- **未达成**：原目标 0.5/2/6/20/60/200h+（合计约 288h+）仍未达成，改后 31.2h，差 9.2 倍。根本原因是修为需求总量仅 69.8M 且画像收入差 27 倍；`requiredCultivation` 刻意未动（非最小修复，需单独设计评审）。
- 未修的印钞点：洞府阵法无等级上限（Lv100 加成 +14.85，费用仅 11,000 灵石）、道友羁绊无全局上限（理论 +26 qiMult）、炼丹成功率纯加法叠加到 98%。
- 未修的失效项：防御公式把后期怪伤压到下限 2；丹药/秘境/遗址/奇遇/灵宠固定奖励后期占比 <1%（九转丹 38,000 vs 真仙单阶段 6,800,000 = 0.56%），需后续按境界分段重做奖励表。

## 第 2 步：存档安全（P0）— 详见 SECURITY.md

- `worker/index.ts`、`server.ts` 新增 `getSaveValidationError` 范围校验，超限 400：realmIndex 0–51；cultivation ≤ 当前阶需求 × 1.25（52 阶需求表硬编码，51 阶上限 15,625,000）；spiritStones ≤ 1 亿；背包单物品 ≤ 99,999 / 种类 ≤ 200；丹道 ≤ 999 级；法宝品阶 0–4 / 等级 ≤ 9,999；法装 ≤ 10 级（前端硬上限）；灵宝/灵宠 ≤ 999 级；经脉每条 ≤ 10、条目 ≤ 16；其余字段见 SECURITY.md §1.2 全表。注册时超限 initialState 也 400。
- 无鉴权 `/api/save/:key`（GET/PUT）已删除，访问返回 **410 Gone**；前端核查无调用，零改动。
- 限流：注册/登录/存档同一 IP 每分钟 10 次，超限 429（本地 Map + 60s 固定窗口；Worker 同款内存计数，`cf-connecting-ip` 优先）。
- 未动密码存储（PBKDF2 10 万次 + 盐已合格）。
- 冒烟验证 13 项全部通过（含 51 阶修为边界 15,625,000 通过 / 15,625,001 拒绝、11 次登录第 11 次 429）。
- 已知风险：上限内仍可编造数值（需服务端权威模拟或存档签名，超 P0 范围）；Worker 限流为 isolate 级内存计数；`/api/companion/chat` 未限流。

## 第 3 步：后端合一 + Gemini（P0）— 详见 BACKEND.md

- 新增 `shared/gemini.ts`（241 行）：两端共用的唯一 Gemini 实现（只用全局 fetch/AbortSignal，无 SDK 依赖）。`worker/index.ts`（1073→1032 行）与 `server.ts`（711→677 行）的 `/api/companion/chat` 均改为调 `callGeminiCompanion()`；server.ts 文件头加镜像声明“本地镜像，以 worker/index.ts 为准”。
- 鉴权/存档未抽公共层（存储后端本质不同：生产 D1+KV，本地进程内 Map；且并行代理同期在改）；替代约束：校验规则两端逐字相同，限流常量与错误文案/状态码一致。
- 模型名统一为 `gemini-2.5-flash`（`shared/gemini.ts:24` 的 `GEMINI_MODEL` 常量）；`gemini-4-hydrogen` 全仓 0 处；server.ts 已无 `GoogleGenAI` 调用。
- Gemini 调用：单次 `AbortSignal.timeout(10_000)`；最多重试 1 次，仅超时与 5xx 重试，4xx（含 429）不重试；未配 key → 503 统一文案；其余失败（含 JSON 解析失败）→ 502 统一文案 `传音玉简灵力不稳，请改用快捷论道互动。`，上游原始错误不透传。
- 验证：共享模块桩测试 21/21 断言通过；Worker 接线测试 4/4 通过；esbuild 打包通过；本地实测无 key → 503、假 key → 502 且耗时 20.02 秒（= 2×10 秒超时，符合重试 1 次）。
- 遗留：`@google/genai` 依赖残留于 package.json，已无代码引用，建议后续单独清理；`npm install` 需 `--legacy-peer-deps`（既有 esbuild peer 冲突），安装产生了 `node_modules/` 与 `package-lock.json`（原项目只有 `bun.lock`）；真实上游 4xx 分支未由真 key 覆盖，部署后建议用真实 key 做一次真调用确认 200 路径。

## 第 4 步：拆 App.tsx + 测试（P0/P1）— 详见 REFACTOR.md

- `src/App.tsx`：2862 → **508 行**（600 行以内目标达成）；`src/components/ChronicleArena.tsx`：1134 → 260 行；`src/utils/gameCalculations.ts`：1000 → 1018 行（仅 +3 个纯函数，无逻辑改动）。
- 新建：`src/hooks/useGameState.ts`（390 行：状态 + 云同步 8s 防抖 + 打坐/寿元 tick + 自动挂机 tick + 开局/登录/登出）；`src/handlers/`（types.ts + breakthrough / cultivation / alchemy / sect / companions / combat，39 个 handler 逐字搬运）；`src/utils/chronicle.ts`、`src/utils/migrateState.ts`；`src/components/TopBar.tsx`、`DaoBodySidebar.tsx`；`src/components/arena/` 8 文件（Explore / SecretRealms / Ruins / Trials / Meridians / ChronicleLog / RealmAtlasModal / utils）。
- 测试：`tests/gameCalculations.test.ts`，**22 个单测 6 组全部通过**（突破钳制/递减、打坐倍率、暴击 75% 上限、炼丹 98% 上限、扫荡 4000 上限、试炼 12 层软上限、战斗 12/16 回合上限、败场 15%、遗址公式、渡劫丹跨阶衰减、长生阈值 51）；`tsx --test` Node 原生 test，零新依赖；package.json 仅加一条 `"test"` 脚本。
- 未改任何玩法数值。唯一附带改动是文案：第 1 步把寿元流速改为 60 秒/年后界面仍写“15秒/年”，顺手改成“60秒/年”。
- 遗留：图谱弹窗称 `index>=48` 寿元无限，与已锁定的 51 阈值不一致（单测已锁定 51），需后续统一；未做浏览器真机点击回归。

## 第 5 步：内容线（P1）— 详见 CONTENT.md

- 怪物 7 → **20 只**（新增 13 只，补齐 tier 6/7/9/10；各 tier 数量 1:3、2:3、3:3、4:3、5:2、6:2、7:1、8:1、9:1、10:1；新怪最高 2,620 修为/场 < 扫荡上限 4,000；各 tier 挂机倍率 1.42–4.2×，在模拟报告 3–5× 设计带内；7 只旧怪数值逐项核对未动）。
- 奇遇 6 → **30 条**（炼气 8 / 筑基 6 / 金丹 4 / 元婴 3 / 化神 3 + 原有 6；按区域/境界分池，90 秒冷却，6 条一次性★；文案参考 Excel 事件库 SJ001-SJ060 结构与名字）。
- 主线新增 **13 节点**（灵根初测→拜入山门→初入修途→妖林历练→秘境初开→筑基之劫→宗门大比→金丹大道→莲池之约→正魔之争→结婴之难→化神之机→九天雷劫；每节点只给目标 + 奖励；奖励合计修为 694,450、灵石 7,570，节点 3 起奖励为目标阶段需求的 20%）。项目此前根本没有主线/任务结构，主线以新增 `MainStoryNode` + `MAIN_STORY_NODES` 承载，奖励复用奇遇按名匹配逻辑。
- `scripts/check-content.mjs`：727 项检查，0 失败（数量、字段完整、无重复 id/标题、掉落与奖励物品存在、旧怪数值硬编码比对、单场修为 ≤4000、各 tier 倍率 ≤5×、12 回合击杀/生存校验、奇遇分池与奖励上限、主线 order 连续与 20% 规则）。
- 遗留：“每段 3–4 只”与“约 20 只”总量冲突（高 tier 每段仅 1–2 只，如需每段 3–4 只需再补约 12 只怪并重算高 tier 曲线）；主线止于渡劫初期，未覆盖真仙境（ZX024 飞升结局未做）；未做真机 10 小时计时校准。

## 第 6 步：需求曲线重做（P0 遗留第 1 项）— 详见 simulation-report.md §10

- **基准画像**：混合 B 为主、只打坐 A 为辅。分段目标：炼气 0.5h、筑基 2h、金丹 6h、元婴 20h、化神 60h、炼虚 75h、合体 95h、大乘 125h、渡劫 155h、真仙 200h，合计 738.5h；中间四段按每小阶耗时等比插值（化神 15h/阶 → 真仙 50h/阶，比值约 1.27）。
- **目标冲突（已记录）**：六段给定目标合计已 288.5h，故“合计 250–350h”的旧验收区间与分段目标数学上不兼容；本步以分段目标为准，实测合计 860.1h，250–350h 区间作废。
- **新曲线**：段内每小阶目标耗时按 1.25 倍递增分配段目标，再按该阶混合 B 收入反推 `required`；段界处用“上一阶 ×1.05”下限抬升 16 阶保单调。分段合计旧 → 新：炼气 6,055→155,772、筑基 58,850→1,235,001、金丹 86,500→5,608,418、元婴 235,000→24,406,979、化神 638,000→92,223,760、炼虚 1,637,000→159,626,163、合体 3,850,000→222,505,590、大乘 8,340,000→283,686,879、渡劫 17,430,000→387,535,490、真仙 37,500,000→505,195,687；**总量 69,781,405 → 1,682,179,739（×24.1）**，51 阶单阶 12,500,000 → **138,849,580**。
- **结构性改动（选打坐与挂机互斥，不上体力/衰减）**：`useGameState.ts` 打坐 tick 遇 `autoHunt` 跳过修为；`App.tsx` 两处开关互相关闭；`migrateState.ts` 双开旧档以挂机为准；刷怪区加一行说明。混合 B 收入口径改 max(打坐, 挂机) + 扫荡；模拟 POST 怪物表同步为 20 只全表。
- **实测耗时（混合 B）**：炼气 0.5h、筑基 2.1h、金丹 6.0h、元婴 20.0h、化神 60.0h、炼虚 86.9h、合体 116.1h、大乘 143.2h、渡劫 183.7h、真仙 241.7h，合计 **860.1h**；十段偏差 0%、+2.7%、0%、0%、0%、+15.9%、+22.2%、+14.6%、+18.5%、+20.8%，全部在 ±30% 内。只打坐 A 20,453.3h、只打坐 B 3,956.5h、纯挂机 B 920.7h。
- **寿元复核**：流速 1/60 与长生阈值 idx51 未动；`lifespanGain` 按同段新/旧需求总量比同步放大，总增益 111,418 → 2,810,569。只打坐 A 全程无死亡，终局年龄 1,121,681 / 上限 2,810,689；混合 B 47,557 / 2,810,689。
- **联动**：两端 `REALM_REQUIRED_CULTIVATION` 同步换新表，51 阶校验上限 15,625,000 → **173,561,975**（冒烟实测 173,561,975 通过、173,561,976 拒）；`ageYears`/`maxLifespan` 校验上限 1,000,000 → 10,000,000；`migrateState` 把超限旧档修为钳制到新需求 ×1.25；`check-content.mjs` 主线 20% 检查改为只保留 ≤25% 上界（奖励未重做，占比已掉到 0.3%–2%）。
- **验证**：`tsc` ✅、`build` ✅、`npm test` 27/27 ✅（新增 5 单测）、模拟验收 PASS ✅、`check-content` 727/0 ✅、本地冒烟 ✅。
- **未修（下一步）**：固定奖励占比进一步跌落（九转丹 38,000 vs 新真仙单阶 138,849,580 = 0.027%）；洞府/道友/炼丹印钞点仍在；C 画像未校准；未做真实存档计时校准与浏览器真机点击回归。

## 第 7 步：印钞点封顶与固定奖励缩放（CHANGELOG 未完成项第 2、3 项）— 详见 simulation-report.md §11

- **洞府阵法**：等级上限 50、加成上限 +3.0 qiMult，费用由线性 `Lv×110` 改为递增 `110×Lv×(1+(Lv-1)×0.08)`；到顶后拒绝升级。C 画像 Lv30 阵修 +8.7 → +3.0（qiMult 16.77 → 11.07，打坐 tier10 523.2/s → 345.4/s）；B 画像 Lv10 +1.35 不变；Lv100 旧档 +14.85 → 3.0。费用 Lv10 1100 → 1892、Lv50 5500 → 27060。
- **道友羁绊**：全部道友合计上限 qi ≤2.0、渡劫 ≤12、灵石 ≤80%。极端堆叠单测（12 名亲密度 1000、51 境）：qi 原始 +259.2 → +2.0，渡劫 +48 → +12，灵石 +34,560% → +80%。B 画像不受影响。
- **炼丹成功率**：加成超 30 部分只计 40%（与渡劫同口径），上限 98% → 95%；丹道等级上限 30。同一状态（剑修、丹道 30 级）：原始 +153 → +79.2，九转丹 98% → 95%。
- **防御公式**：四处同款抽成公共函数 `incomingMonsterDamage`，怪伤 = max(怪攻×10%, 怪攻−防御×0.72)。炼气 2 → 2、金丹 2 → 42、化神 2 → 200、大乘 2 → 1200、真仙 2 → 11000/回合。
- **固定奖励缩放**（统一 helper `realmScaledCultivation` / `meditationSecondsCultivation`）：丹药按当前阶 required 比例 5%–35%（聚气丹 140/175% → 121/5%，九转丹 38000/0.027% → 48,597,353/35%）；秘境胜场为自身打坐 120/150/180/240/300 秒等值；遗址勘探 20 秒、发掘胜场 60 秒、开宝库 120 秒、败场 10 秒；奇遇 15–45 秒等值（原固定值在 40–3200 内插值）；灵宠追击取旧公式与境界攻击×份额较大者（麒麟 20 阶真仙 537 → 28,260）；主线按目标阶 18%（节点 1–2 为 5%），合计 694,450/0.04% → 19,641,676/1.17%。
- **偏离说明**：任务书示例的“奇遇 2%–8%”“秘境 15%”若按字面执行会造新印钞点（奇遇 90 秒一触发给 2% ≈ 打坐速率 32 倍），本步可重复动作一律按“打坐秒数等值”发放，详见 simulation-report.md §11.4。
- **模拟**：混合 B 860.1h 不变（十段偏差全在 ±30% 内）；C 画像纯打坐 1,890.7h（B 的 0.48 倍，快 2.09 倍），混合 C 860.1h（混合 C/混合 B = 1.00×，≤10× ✅）。
- **联动**：两端 `SAVE_NUM_LIMITS`：`caveArrayLevel` 999 → 50、`alchemyLevel` 999 → 30、`alchemyExp` 99,900 → 3,000；`migrateState` 旧档超限钳制；`check-content.mjs` 主线检查改回 15%–25% 与合计 <2%，新增丹药/秘境检查 28 项。
- **验证**：`tsc` ✅、`build` ✅、`npm test` 37/37 ✅（新增 10 单测，同步更新 3 个旧单测）、模拟 PASS ✅、`check-content` 765/0 ✅。
- **未修（下一步）**：主线真仙境补完、高 tier 怪物补到每段 3–4 只、图谱文案统一、真机点击回归、清理 `@google/genai`、安全进阶；C 画像打坐 2.09 倍于 B 是合法养成差距，暂不处理。

## 第 8 步：主线补完与高 tier 怪物（P1 未完成项第 4、5 项）— 详见 simulation-report.md §12、CONTENT.md §2/§4

- **主线 13 → 18 节点**：新增真仙段 5 节点 main_014–main_018（真仙初窥 idx48、仙凡之隔 idx49、天道试炼 idx50、仙界接引 idx51、飞升抉择 idx51），奖励沿用第 7 步规则（目标阶 required × 18%）：20,917,462 / 21,963,335 / 23,061,502 / 24,992,924 / 24,992,924；全线合计 19,632,631 → **135,560,778（占通关总需求 8.06%）**，灵石合计 52,570。注：第 7 步报告误记旧合计为 19,641,676，以检查脚本实算 19,632,631 为准（相差 9,045）。
- **飞升三结局（ZX024）**：最终节点 main_018 携带 `choices`（仅此节点有），飞升（飞升上仙，灵石 +50,000、悟性 +100、九转造化仙丹）/ 留守（人间守道者，+30,000/+80、渡劫护心丹）/ 轮回（轮回问道者，+20,000/+120、化婴玄丹）。机制：`MainStoryEndingChoice` + `PlayerState.mainStoryEnding` / `mainStoryCompleted`；不选不能领，选定后锁定，再领任意结局均返回“结局已定”；称号在主线卡片通关文案展示；`handleClaimMainStory` 新增 `choiceId` 参数（App 侧接线透传，ArenaExplore 最终节点渲染三选一按钮）。
- **合计上限 <2% → <10%**：真仙段 5 节点各 18% 使合计必然突破旧 <2% 上限（单节点 18% 规则在真仙单阶 1.39 亿上的数学必然），`check-content.mjs` 合计检查改为 <10%（实测 8.06%），单节点仍守 15%–25%。
- **怪物 20 → 32 只**：新增 12 只高 tier 怪（名字取自 Excel 妖兽表未用名），每段 3–4 只达成（1:3、2:3、3:3、4:3、5:4、6:4、7:3、8:3、9:3、10:3）。奖励贴着同 tier 旧最优怪（偏差 -2.3%~-11.5%，不超顶），每 tier 最优怪仍是旧怪，挂机收入天花板不变；攻防锚点沿用第 5 步区间（防御为有效攻击 8–16%，攻击为玩家防御 0.35–0.9 倍），12 回合击杀与生存校验全部通过，掉落均在 `ITEMS_CATALOG` 内。
- **图谱文案统一**：`RealmAtlasModal.tsx` 寿元文案与 `TribulationModal.tsx` 的 `nextGrantsInfinite` 判断均由 `index >= 48` 改为 `>= 51`，与 `gameCalculations.ts` 的 `isInfiniteLifespan` 一致；只改文案与判断，未改长生逻辑。
- **模拟复核**：模拟脚本怪物表更新为 32 只全表（新怪插在各 tier 最优怪之前，`bestMonster` 取数组中最后一个可击杀者，故最优怪不变；游戏内挂机由玩家自选怪物，与表顺序无关）；混合 B 十段与合计 **860.1h 不变**，偏差全在 ±30% 内，混合 C/混合 B = 1.00×。
- **验证**：`tsc` ✅、`build` ✅、`npm test` 44/44 ✅（新增 7 单测，同步更新 1 个旧单测：主线合计 <2% → <10%）、模拟 PASS ✅、`check-content` 994/0 ✅（新增 229 项）。
- **未修（下一步）**：真机点击回归、清理 `@google/genai`、安全进阶；新主线奖励未计入模拟收入（全领约 -8% 总耗时，真仙段约 -23%，仍在 ±30% 带内）；C 画像打坐 2.09 倍于 B 仍是合法养成差距。

## 第 9 步：依赖清理与安全进阶（P1 未完成项第 7、8 项）— 详见 SECURITY.md §7、BACKEND.md

- **依赖清理（grep 有证据才删）**：`package.json` 移除 3 个无引用依赖——`@google/genai` ^3.7.0（全仓零引用，`shared/gemini.ts` 只用全局 fetch/AbortSignal）、`autoprefixer` ^10.4.21、`motion` ^12.23.24（`src/` 内无任何 `motion` 导入）。保留 `esbuild`：无直接导入，但是 Worker 打包检查的指定工具与 Vite 的打包依赖。**未升级其他任何依赖版本**。
- **锁文件二选一（与任务建议相反，有证据）**：保留 `package-lock.json`、删除 `bun.lock`。理由：`.github/workflows/deploy.yml` 跑 `npm ci`，必须有 `package-lock.json`；全仓（脚本、工作流、文档）没有任何地方用 bun，`bun.lock` 是原项目遗留。`package-lock.json` 用 `npm install --package-lock-only --legacy-peer-deps` 重新生成：145,403 → **120,498 字节**，lockfileVersion 3，241 个包，三者残留 grep 为 0；`npm ci --legacy-peer-deps` 实测装下 131 个包，`node_modules/@google`、`motion`、`autoprefixer` 均不存在。
- **论道限流（两端一致，复用既有限流 helper，未另写一套）**：每账号每分钟 **5 次**、每 IP 每分钟 **20 次**，超限 429（文案“每位道友每分钟最多论道 5 次”/“同一网络每分钟最多论道 20 次”）。前端 `CompanionPanel` 未登录时不发 token，走 IP 桶；登录后发 Bearer token，走账号桶。实测（本地冒烟，无 key 故每次 503）：同一账号前 5 次 503、第 6 次 429；未登录同一 IP 前 20 次 503、第 21 次 429。
- **登录失败锁定（两端一致）**：同一 IP+用户名连续失败 **5 次 → 锁定 15 分钟**，锁定期内无论密码对错均 429，文案“登录失败次数过多，请 15 分钟后再试”（不透露账号是否存在）；格式错误 400 不计入；成功登录清零。纯逻辑抽为 `shared/login-lockout.ts` 两端共用；server 用内存 Map，Worker 优先 KV（`login_lock:<ip>:<username>`，TTL 900s），KV 不可用时退回内存并注明局限。**未做验证码**：需选第三方服务（Turnstile / reCAPTCHA），留待用户决定，见 SECURITY.md §7。实测：5 次 401 后第 6 次 429，锁定期内正确密码也 429；4 次失败后成功登录清零，随后 5 次失败仍只是 401。
- **存档签名（防上限内编造数值；完整服务端权威模拟超本次范围，不做）**：新增 `shared/save-signing.ts`，两端共用，无新依赖，WebCrypto **HMAC-SHA256**（Node 与 Workers 均可跑），规范序列化（递归按键排序，与字段插入顺序无关）。密钥只来自环境：server 用 `SAVE_SIGNING_SECRET` 环境变量，Worker 用同名绑定/变量（CI 新增 `wrangler secret put` 同步步骤，仅当仓库已配该 secret 时执行），**密钥不写代码、不进仓库**，`.env.example` 只有占位符（`openssl rand -hex 32`，至少 16 位）。服务端每次保存签发新签名并返回；前端 `src/utils/saveSignature.ts` 用 localStorage 键 `qingyun_wendao_lu_save_signature_v1` 存最新签名，下次保存时带上，登出/登录过期时清除。判定顺序：未配密钥 → 只做范围校验（启动记日志警告）；无已存签名 → 接受（首存/旧档）；出示签名与服务端重算一致（恒定时间比较）→ 接受；无签名且本账号未消耗过一次性迁移宽容 → 接受一次并标记；否则 **400**。**迁移策略**：旧档不丢弃，接受一次并在保存时补新签名；出示有效签名后宽容标志复位（即每次重新建立签名链后可再获一次宽容——见 SECURITY.md §7 的攻击面说明）。D1 加两列（`save_signature TEXT`、`legacy_unsigned_save_accepted INTEGER NOT NULL DEFAULT 0`，迁移 `migrations/0003_save_signature.sql`；CI 由只施 0001 改为按序施 0001/0002/0003，0003 用 `SELECT save_signature FROM accounts LIMIT 1` 探针防重复列失败）。实测（fake D1/KV 单测 + 本地冒烟）：注册签发 64 位 hex 签名，登录返回同一签名；无签名接受一次→带签通过→错签 400→无签名又接受一次→紧接着无签名 400→带新签通过；入库后篡改 D1 存档则 GET 存档 500；未配密钥时注册/保存签名均为 null、无签名保存两次都通过。
- **Worker 限流存储升级（只改存储层，不改阈值）**：Worker 的内存 Map 限流升级为 **KV 持久化计数**（`ratelimit:<key>` → `{count, windowStart}`，TTL 60s），KV 不可用或抛错时退回内存 Map 并注明；阈值不变（注册/登录/存档写入仍每 IP 每分钟 10 次）。server 端保持内存 Map（本地无 KV）。局限：KV 先读后写有小竞态，限流仍是近似值，严格限流需 Cloudflare Rate Limiting 规则。
- **验证**：`tsc` ✅、`build` ✅、`npm test` **56/56** ✅（新增 12 单测：签名 5、锁纯逻辑 1、Worker 签名链 3、Worker 限流与锁定 4；测试脚本改为 `tsx --test tests/gameCalculations.test.ts tests/security.test.ts`）、模拟未动（数值曲线未改，混合 B 仍 860.1h）、本地冒烟 **45 项检查全过**（配密钥轮 39 项 + 未配密钥轮 6 项，两轮服务均已停、端口 3000 已释放）。回归清单已写好：`docs/regression-checklist.md`（供下一步浏览器真机回归）。
- **未修（下一步）**：浏览器真机点击回归（清单已备好）；部署后用真实 key 做一次 Gemini 真调用确认 200 路径（本步无真 key，未测）；完整服务端权威模拟（签名只能防“无签名链的从零编造”，持有效签名的旧档仍可在范围上限内篡改——见 SECURITY.md §7）；Worker 限流 KV 竞态；验证码待用户选服务。

## 并行冲突处理

- 五路子代理并行期间多次改同一批文件（`server.ts` / `worker/index.ts` / `App.tsx` / `cultivationData.ts` / `handlers/*` / `arena/*`），期间出现短暂编译失败（内容代理向拆分中的 `handlers/cultivation.ts` 追加主线 handler、后端代理遇到 server.ts 中间态缺失符号），均按“编译通过为准”就地修复、去重，最终整合复核 tsc/build/test 全绿，无残留冲突。
- 后端代理验证用的本地开发服务器（`tsx server.ts`，假 key，PID 7289）已由协调员停止，端口 3000 已释放。

## 未完成项与下一步（按优先级）

1. **需求曲线重做**（P0 遗留，最大项）：✅ 第 6 步已完成（见上节与 simulation-report.md §10）。混合 B 31.2h → 860.1h，十段偏差全在 ±30% 内。残留：250–350h 区间与分段目标不兼容已记录作废；固定奖励占比跌落与 C 画像未校准转入后续步骤。
2. **未修的印钞点**：✅ 第 7 步已完成（见上节与 simulation-report.md §11）。洞府上限 50 级/+3.0、道友全局上限、炼丹递减与 95% 上限、丹道 30 级。
3. **失效系统重做**：✅ 第 7 步已完成（见上节与 simulation-report.md §11）。防御公式改为怪攻 10% 下限；六类固定奖励全部随境界缩放。
4. **主线补完**：✅ 第 8 步已完成（见上节与 simulation-report.md §12）。真仙境 5 节点 + 飞升三结局，主线 13 → 18 节点通关；高 tier 怪物 20 → 32 只，每段 3–4 只。
5. **文案统一**：✅ 第 8 步已完成。图谱弹窗与渡劫弹窗的长生阈值文案统一为 `index >= 51`。
6. **真机回归**：浏览器点击回归（开局→打坐→突破→炼丹→宗门→道侣→讨伐→扫荡→主线领取）；部署后用真实 key 做一次 Gemini 真调用确认 200 路径；登录过期端到端验证。回归清单已备好：`docs/regression-checklist.md`（第 9 步写就，含账号/密码约定与每步期望结果）。
7. **清理**：✅ 第 9 步已完成（见上节）。`@google/genai`、`autoprefixer`、`motion` 已移除；保留 `package-lock.json`、删除 `bun.lock`（`npm ci` 要求，前者是唯一被实际使用的锁文件）。
8. **安全进阶**（超 P0 范围）：✅ 第 9 步已完成（见上节）。存档签名（HMAC-SHA256）、Worker KV 限流、登录失败锁定、论道限流。残留：验证码（待用户选第三方服务）、完整服务端权威模拟（超本次范围）。
9. **改名残留（2026-12-07 墨渊仙途 → 青云问道录）**：`wrangler.toml` 的 `name` / `database_name`、`.github/scripts/cf-provision.mjs` 的 `moyuan-xiantu-db` / `moyuan-xiantu-kv`、`.github/workflows/deploy.yml` 里的 D1 名字刻意未动——改了会断已部署的 Cloudflare D1/KV 资源，需另行重新开资源才能改；工作目录 `~/workspace/moyuan-xiantu/` 未改名；主题旧键 `moyuan_xiantu_theme_v1` 仅作为迁移常量保留在 `src/App.tsx`（读到旧值即搬到新键后删除）。

## 文件清单（新增 / 主要改动）

- 新增：`scripts/simulate-balance.mjs`、`scripts/check-content.mjs`、`shared/gemini.ts`、`tests/gameCalculations.test.ts`、`src/hooks/useGameState.ts`、`src/handlers/`（7 文件）、`src/utils/chronicle.ts`、`src/utils/migrateState.ts`、`src/components/TopBar.tsx`、`src/components/DaoBodySidebar.tsx`、`src/components/arena/`（8 文件）。
- 报告：`simulation-report.md`、`SECURITY.md`、`BACKEND.md`、`REFACTOR.md`、`CONTENT.md`、`CHANGELOG.md`（本文件）。
- 改动：`src/App.tsx`、`src/components/ChronicleArena.tsx`、`src/data/cultivationData.ts`、`src/utils/gameCalculations.ts`、`src/types/game.ts`、`server.ts`、`worker/index.ts`、`package.json`（仅加 `"test"` 脚本）。
- 第 8 步（主线补完与高 tier 怪物）新增/改动：`src/types/game.ts`（`MainStoryEndingChoice`、`choices`、`mainStoryEnding` / `mainStoryCompleted`）、`src/handlers/cultivation.ts`（`choiceId` 参数与结局锁定）、`src/components/arena/ArenaExplore.tsx`（三选一按钮与通关称号）、`src/App.tsx`（`choiceId` 接线）、`src/components/arena/RealmAtlasModal.tsx` 与 `src/components/TribulationModal.tsx`（阈值文案 48 → 51）、`scripts/simulate-balance.mjs`（32 只怪）、`scripts/check-content.mjs`（+229 项检查）、`tests/gameCalculations.test.ts`（+7 单测）；报告：`simulation-report.md` §12、`CONTENT.md` §2/§4、`CHANGELOG.md` 本节。
- 第 9 步（依赖清理与安全进阶）新增/改动：`shared/save-signing.ts`、`shared/login-lockout.ts`、`migrations/0003_save_signature.sql`、`src/utils/saveSignature.ts`、`tests/security.test.ts`（+12 单测）、`docs/regression-checklist.md`；改动：`package.json`（删 3 依赖、测试脚本加 `tests/security.test.ts`）、`package-lock.json`（重新生成）、`server.ts`、`worker/index.ts`、`src/hooks/useGameState.ts`、`src/components/AccountAuthModal.tsx`、`src/components/CompanionPanel.tsx`、`src/App.tsx`、`.github/workflows/deploy.yml`（D1 迁移按序施 0001–0003、密钥同步步骤）、`.env.example`（`SAVE_SIGNING_SECRET` 占位符）；删除：`bun.lock`；报告：`SECURITY.md` §7、`BACKEND.md`、`CHANGELOG.md` 本节。
