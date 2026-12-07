# 青云问道录 · 水墨文字修仙录

一款水墨风文字修仙游戏：从炼气一层开始，打坐吐纳、斩妖夺宝、炼丹悟道，一路破境飞升。

**在线游玩：https://xiuxian.axcs.top**

## 玩法

- **修行**：引灵吐纳、自动刷怪、试炼扫荡，三种修为来源各有取舍；打坐与挂机互斥
- **境界**：52 阶境界，从炼气一层到真仙圆满，混合游玩约 860 小时登顶（数值经模拟校准）
- **历练**：五大地界按境界开放（青岚山脉·炼气、太古剑冢·筑基、云梦泽畔·金丹、幽冥古墟·元婴、天机仙坊·化神），山野奇遇、秘境探宝、上古遗址、试炼圣地、奇经八脉
- **山野刷怪**：32 种妖兽，讨伐得修为、灵石、内丹、灵材与灵宠幼崽；支持自动刷怪
- **炼丹炼器**：17 种丹方、35 种丹药法器，丹纹、丹毒、成丹率皆有讲究；洞府聚灵阵、法宝、灵宠助战
- **宗门道友**：拜入宗门做任务、晋升；结识道友、赠礼结缘，道侣同修；道友对话由 AI 驱动
- **主线**：18 节仙途主线，终章三选一结局——飞升上仙、人间守道者、轮回问道者

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19 + Vite + TypeScript + Tailwind CSS |
| 后端 | Cloudflare Worker（`worker/index.ts`）+ D1（账号与存档）+ KV（会话/限流） |
| 本地开发 | Express（`server.ts`，Vite 中间件 + 同款 API） |
| AI 对话 | Google Gemini（`gemini-2.5-flash`） |

## 本地运行

```bash
npm ci
npm run dev        # 启动本地服务（默认 http://localhost:3000）
npm run build      # 生产构建
npm test           # 数值与安全测试
npm run lint       # tsc --noEmit
```

环境变量（见 `.env.example`，勿提交 `.env`）：

- `GEMINI_API_KEY`：道友 AI 对话所需，未配置时对话接口返回 503
- `SAVE_SIGNING_SECRET`：存档 HMAC 签名密钥（至少 16 位，建议 `openssl rand -hex 32`），未配置时只做范围校验

## 部署

推送到 `main` 分支后，GitHub Actions 自动部署到 Cloudflare（Worker + 静态资源），自定义域名 `xiuxian.axcs.top`。

需在仓库 Settings → Secrets and variables → Actions 中配置：

- `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN`：部署与建库所需
- `CUSTOM_DOMAIN`：自定义域名
- `GEMINI_API_KEY`（可选）：启用道友 AI 对话
- `SAVE_SIGNING_SECRET`（可选）：启用存档签名

## 安全

- 存档 HMAC-SHA256 签名 + 范围校验，服务端验签；旧档一次性迁移宽容
- 注册/登录/保存限流 10 次/分钟；登录失败 5 次锁定 15 分钟
- 道友对话限流 5 次/分钟/账号、20 次/分钟/IP
- 会话有效期 24 小时，浏览器刷新后自动恢复登录

## 项目结构

```
src/
  App.tsx                 # 顶层：主题/分页/弹窗，状态来自 useGameState
  hooks/useGameState.ts   # 游戏状态、云同步、打坐/挂机 tick、登录态持久化
  components/
    arena/                # 历练子页：探索、刷怪、秘境、遗址、试炼、经脉
    ChronicleArena.tsx    # 修行历练（含历练子导航）
    SettingsPanel.tsx     # 设置：账号管理、洗髓池、道途转修、偏好
  data/cultivationData.ts # 境界、丹药、怪物、奇遇、主线等全部数值与内容
  utils/gameCalculations.ts  # 派生属性、战斗模拟
worker/                   # Cloudflare Worker 后端（鉴权/存档/对话）
migrations/               # D1 迁移：账号、会话、存档签名
docs/                     # 回归检查清单、数值模拟报告
```

## 数值说明

数值曲线以“混合游玩 B”（正常使用各系统）为基准校准：炼气 0.5h、筑基 2h、金丹 6h、元婴 20h、化神 60h、炼虚 75h、合体 95h、大乘 125h、渡劫 155h、真仙 200h。详见 `docs/balance-simulation-2026-12-07.md`。

欢迎提 Issue 或 PR。
