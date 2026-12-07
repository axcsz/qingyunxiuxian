# 青云问道录重构记录（第 4 步 · P0/P1：拆 App.tsx + 测试）

- 日期：2026-12-07
- 改动范围：`src/App.tsx`、`src/utils/gameCalculations.ts`、`src/components/ChronicleArena.tsx` 拆分；新增 hooks / handlers / arena 子组件与单测。
- 未动：原 zip（`~/workspace/user/files/-_-.zip`，未碰）、`server.ts` / `worker/index.ts`（并行后端代理负责）、`src/data/cultivationData.ts` 的内容数据（并行内容代理负责，本步只读）。
- 数值：未改任何玩法数值。`simulation-report.md` 的改后值（扫荡 300,000ms/上限 4,000、寿元 1/60、长生 idx51、渡劫递减 30×0.4/上限 95% 等）全部保留，未回滚。

## 1. 行数前后对比

| 文件 | 拆前 | 拆后 | 变化 |
|---|---|---|---|
| `src/App.tsx` | 2862（任务简述称 2849，实测 2862） | **508** | −2354，目标 600 行以内 ✅ 达成 |
| `src/components/ChronicleArena.tsx` | 1134 | **260** | −874 |
| `src/utils/gameCalculations.ts` | 1000 | 1018 | +18（仅新增 3 个纯函数，见 §3） |
| 其余新增文件合计 | — | 约 2900 行 | 拆出代码的落点（非新增逻辑） |

## 2. 拆分结构图

```
src/App.tsx (508) —— 只剩：主题/分页/弹窗等 UI 状态 + 渲染装配 + 39 个一行 handler 包装器
  ├─ src/hooks/useGameState.ts (390)
  │    游戏状态 + 云同步 + 两条 tick + 开局。
  │    含：gameState/accountSession/sessionNotice/lastBattle/reincarnationStones、
  │    autoSyncToCloud（8s 防抖）、会话 1 天过期/滑动续期、打坐+寿元 tick（1s）、
  │    自动挂机 tick（4s）、handleAuthSuccess/handleLogoutAccount/handleBeginJourney。
  │    与 App 的联动靠 3 个回调：onSessionReset / onCharacterLoaded / onCloseAccountModal
  │    （hook 内用 optsRef 持有，避免过期闭包）。
  ├─ src/handlers/types.ts (13) —— HandlerCtx：{ state, derived, setGameState, setLastBattle }
  │    约定：handler 不直接闭包 App 的 state；App 每渲染构造一份 ctx 传入当前快照，
  │    快照只用于前置校验与文案；setGameState updater 内仍以 prev 为准，与原语义一致。
  ├─ src/handlers/breakthrough.ts (72) —— 突破/渡劫（handleAttemptBreakthrough）
  ├─ src/handlers/cultivation.ts (363) —— 奇遇结算、打坐、服食、灵根/流派、洞府、经脉、占卜
  │    + handleClaimMainStory（见 §6 并行冲突说明：由内容代理加入，App 侧仅接线）
  ├─ src/handlers/alchemy.ts (323) —— 炼丹/采药/法宝精炼/行囊买卖/法装
  ├─ src/handlers/sect.ts (121) —— 宗门：拜入/退出/庶务/晋升/参悟功法
  ├─ src/handlers/companions.ts (316) —— 道友：结识/赠礼/切磋/双修/论道/聊天
  ├─ src/handlers/combat.ts (682) —— 讨伐/灵宝/灵宠/遗址/秘境/试炼挑战与扫荡
  ├─ src/utils/chronicle.ts (52) —— withChronicle（纪事追加 + 道友随破境）
  ├─ src/utils/migrateState.ts (92) —— migrateState（旧存档/云端存档字段补齐与钳制）
  ├─ src/components/TopBar.tsx (102) —— 顶栏三区 + NAV_ITEMS + ActiveTab 类型
  ├─ src/components/DaoBodySidebar.tsx (289) —— 左侧道体栏（身份/修为/战力/命盘/主题音效账号条）
  └─ src/components/ChronicleArena.tsx (260) —— 壳：子模式导航 + notice + 装配
       └─ src/components/arena/
            ├─ utils.ts (10) —— getClearedFloor（镇魔塔兼容旧字段 towerFloor）
            ├─ ArenaExplore.tsx (327) —— 山野历练：奇遇、洞府、占卜、刷怪/挂机、战报
            ├─ ArenaSecretRealms.tsx (155) —— 太古秘境
            ├─ ArenaRuins.tsx (189) —— 上古遗址
            ├─ ArenaTrials.tsx (205) —— 试炼圣地（四场选择 + 挑战 + 扫荡 + 战报）
            ├─ ArenaMeridians.tsx (92) —— 奇经八脉
            ├─ ChronicleLog.tsx (50) —— 仙途纪事录
            └─ RealmAtlasModal.tsx (77) —— 境界图谱弹窗
```

拆分方法：全部逐字搬运（脚本按行号抽取，`gameState/derived/setGameState/setLastBattle`
改走 ctx，其余一字未动），每拆一步跑 `npx tsc --noEmit` 再继续。App 内 39 个 handler
保留同名一行包装器（如 `const handleBrewPill = (id) => handleBrewPillHandler(ctx, id)`），
各面板组件的 props 与调用点完全不变。

## 3. gameCalculations.ts 新增的纯函数（行为与原内联公式完全一致）

| 新增导出 | 作用 | 原位置 |
|---|---|---|
| `alchemySuccessRate(base, bonus)` | `min(98, base + bonus)` 炼丹成功率上限 | 原 `App.tsx handleBrewPill` 内联，App 已改调它 |
| `SWEEP_CULTIVATION_CAP = 4000` / `capSweepCultivation(total)` | 扫荡单次修为上限 | 原 `App.tsx handleSweepTrial` 内联 `const SWEEP_CULTIVATION_CAP = 4000`，App 已改调它 |
| `capCultivationToRealm(cult, required)` | `min(required×1.25, cult)` | 供测试覆盖；App 内打坐/挂机/扫荡三处仍用原内联写法（数值相同，未动） |

## 4. 测试清单（22 个，6 组，全部通过）

文件：`tests/gameCalculations.test.ts`。跑法：`npm test`
（即 `npx tsx --test tests/gameCalculations.test.ts`；用项目已有 `tsx` 依赖，
Node 原生 `node:test` + `node:assert`，**未引入任何测试框架**）。
`package.json` 只加了一条 `"test"` 脚本，其他脚本未动。

| # | 测试 | 测什么 | 结果 |
|---|---|---|---|
| 1 | 裸体炼气一层成率 | 明细首项 = 基础成率 92，最终成率 ∈[8,95] 且 ≥ 基础成率 | ✅ |
| 2 | 加成拉满也超不过 95% 上限 | 顶配状态（真仙圆满 + 高灵根 + 悟性 500 + 满背包渡劫丹）成率 ≤95 且 ≥8 | ✅ |
| 3 | 渡劫叠加递减 | 真仙圆满下加成>30 部分只计 40%，递减负项记入明细，明细之和 = 最终成率 | ✅ |
| 4 | 成率下限 8% | 真仙圆满裸体不跌破 8% | ✅ |
| 5 | qiPerSecond 为正且随灵根倍率上升 | 灵根 1.0 → 3.6，吐纳加快 | ✅ |
| 6 | 洞府聚灵阵升级提升 qiPerSecond | 洞府 1 → 30 阶，吐纳加快 | ✅ |
| 7 | 暴击率上限 75% | 悟性 10,000 时暴击 ≤75% | ✅ |
| 8 | 炼丹成功率上限 98% | `alchemySuccessRate(50,60)=98`、`(50,10)=60`、`(90,0)=90`、`(98,40)=98` | ✅ |
| 9 | 丹道等级提升炼丹加成 | 炼丹 1 → 10 级，加成上升 | ✅ |
| 10 | 扫荡单次上限 4000 | `capSweepCultivation(161402)=4000`、3000 原样、4000 原样 | ✅ |
| 11 | 扫荡多层累计同样受上限约束 | 镇魔塔前 20 层 sweep 之和 >4000，钳制后 =4000 | ✅ |
| 12 | 修为钳制到境界 required×1.25 | 999999/800→1000；500/800→500 | ✅ |
| 13 | 试炼首通 12 层软上限 | 雷渊/幻境 20 层与 13 层首通修为 = 12 层，且 >11 层 | ✅ |
| 14 | 怪物战斗最多 12 回合 | 战力拉满胜妖狼，rounds ≤36 条，修为 = 全额奖励 | ✅ |
| 15 | 怪物战斗败场 | 最弱状态败给最强怪，修为 = 奖励×15%，灵石 = 0 | ✅ |
| 16 | 怪物胜场灵石不低于基础奖励 | 灵石倍率 ≥1 | ✅ |
| 17 | 镇魔塔最多 16 回合，败场零收益 | 最弱状态战 20 层，rounds ≤48，修为/灵石 = 0 | ✅ |
| 18 | 秘境败场 | 修为 = 奖励×15%，悟性 +1，灵石 = 0 | ✅ |
| 19 | 遗址勘探修为公式 | `55 + (minRealmIndex+1)×42`，进度单次 +22~32 | ✅ |
| 20 | 勘探进度满 100 必开主殿 | 进度 90 再勘探必开宝库且进度归零 | ✅ |
| 21 | 渡劫丹 | 背包为空 → null；跨阶衰减 = max(4, round(原值×0.4))，匹配阶全额 | ✅ |
| 22 | 长生阈值 | realmIndex 50 有限、51 无限 | ✅ |

说明：战斗模拟含 `Math.random`，断言只依赖确定性边界（回合上限、败场 15% 等），
或把战力拉到必胜/必败极端以消除随机性影响。测试曾两次因我的预期算错而失败
（裸体仍有种族/流派渡劫加成；炼气基础成率 92 已近 95 上限），修正测试预期后通过，
被测代码本身未动。

## 5. 验证结果

- `npx tsc --noEmit`：✅ 通过（退出码 0）
- `npm run build`：✅ 通过（vite build；仅有 chunk >500kB 的既有 warning，与本次改动无关）
- `npm test`：✅ 22 通过 / 0 失败（6 组，约 0.24s）
- 每拆一步（utils → handlers → hook → 顶栏/侧栏 → arena → 测试）均单独跑过 tsc，
  其中 handlers 与 hook 两步曾因缩进/回调接线失败，修正后通过；最终三项在收尾时连跑一次全部通过。

## 6. 并行冲突（按“以编译通过为准”处理）

本步进行期间，并行内容代理也在改同一批文件（主线内容），其改动落入了我的新文件，
两次造成编译失败，均已按约定以编译通过为准接线、未回滚对方内容：

1. 对方在 `src/handlers/cultivation.ts` 末尾追加 `handleClaimMainStory`
   （配 `MAIN_STORY_NODES` 导入与“第 5 步”注释），并在 `src/types/game.ts` 加
   `mainStoryClaimed?: string[]`、`src/utils/migrateState.ts` 加默认值、
   `src/components/ChronicleArena.tsx` / `src/components/arena/ArenaExplore.tsx` 加
   必需 prop `onClaimMainStory`。我方在 `src/App.tsx` 补了同模式接线
   （导入别名 + 一行包装器 + `<ChronicleArena onClaimMainStory={...}>`），
   使 `App.tsx` 508 行中含这 4 行新增接线。
2. 对方同时在 `ChronicleArena.tsx` 的 `<ArenaExplore>` 调用处补了同一 prop，
   与我补的一行重复导致 `TS17001`（重复属性）；我删掉了自己补的那一行，保留对方的。
   最终 `tsc` / `build` / `test` 全部通过。

提醒协调员：主线领取链路（`MAIN_STORY_NODES` → `handleClaimMainStory` →
`ArenaExplore` 内主线 UI）是内容代理的功能，我只保证了编译与接线通过，
未验证主线 UI 是否完整渲染、奖励数值是否合理；请内容代理自查。

## 7. 附带修正（仅一处文案，不改数值）

- `src/App.tsx` 命盘“寿元流年”行原写“15秒/年”，第 1 步已把流速改为 60 秒/年，
  文案未同步；本步顺手改为“60秒/年”。数值未动。

## 8. 未完成 / 风险

1. **未再往下拆 App.tsx**：504 行已达目标（<600），剩余主要是渲染装配（主舞台各面板
   + 移动端导航 + 渡劫/寿尽/账号三个弹窗，约 190 行）与 39 个一行包装器（约 60 行），
   继续拆的收益低、回归风险高，故停在此处。
2. **预存不一致（拆分前就有，本步未改）**：`RealmAtlasModal`（原 `ChronicleArena` 图谱弹窗）
   文案称 `index >= 48` 寿元无限，而 `gameCalculations.ts` 的长生阈值是 `>= 51`
   （测试 #22 已锁定 51）。图谱文案应以 51 为准，建议后续步骤统一；本步刻意未动，
   以免与内容代理正在改的境界文案冲突。
3. **HandlerCtx 快照语义**：handler 用 App 每渲染的 `gameState/derived` 快照做前置校验，
   与拆分前闭包语义相同；但若将来某 handler 需要“点击瞬间最新 state”而非渲染快照，
   需改为在 updater 内读 `prev`。目前 39 个 handler 均无此需求（已逐一核对：前置校验
   用的都是快照字段，写操作都在 updater 内）。
4. **`useGameState` 的 opts 回调**：App 每次渲染传新的内联回调，hook 用 `optsRef`
   持有最新版；会话过期/登出路径依赖此机制，已编译通过但未做真实登录过期端到端验证
   （需账号与后端联调，建议后续回归时覆盖一次登录→过期→自动登出）。
5. **未做浏览器/真机回归**：本步只做了 `tsc` + `build` + 单测，未在浏览器里实际
   点过各面板（无浏览器操作权限）。建议协调员/后续步骤做一次点击回归
   （开局→打坐→突破→炼丹→宗门→道侣→讨伐→试炼扫荡→主线领取）。
6. **并行编辑风险仍在**：内容代理仍在改 `cultivationData.ts` / `types/game.ts` /
   我的 handlers 与 arena 文件；本次收尾时三项验证全部通过，但若对方后续再改
   `ChronicleArenaProps` 等接口，需重新跑 `tsc` 确认。
