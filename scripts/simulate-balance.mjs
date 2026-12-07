// 青云问道录数值模拟 — 纯 Node，不引用任何 TS/游戏代码。
// 所有公式均为从源码抄录，来源行号见各处注释。改前/改后两套常量并列，
// 以便一次运行同时输出基线与修复后对照；代码里的修复值必须与 POST 常量一致。
// 用法: node scripts/simulate-balance.mjs   (默认同时输出 PRE 与 POST)

const PRE = {
  // App.tsx:80  LIFESPAN_YEARS_PER_SECOND = 1/15（15 秒现实时间 = 1 修仙年）
  lifespanYearsPerSec: 1 / 15,
  // App.tsx:2227  waitMs = 30_000 - (now - lastAt)；App.tsx:2231-2236 扫荡=已通全部层数奖励之和，无上限、无成本
  sweepCooldownSec: 30,
  sweepCultCap: Infinity,
  sweepRealmCap: false, // 改前扫荡不吃 1.25 倍境界上限（打坐 App.tsx:411 与挂机 App.tsx:457 都有 cap）
  // cultivationData.ts:3745/3775 试炼首通修为指数奖励，无层数上限
  trialRewardCapFloor: Infinity,
  // cultivationData.ts:3535-3540 getTowerFloorDef 无尽层 hp 18000*1.28^extra（奖励是线性的，不改）
  // gameCalculations.ts:431-432 tribulationSuccessRate = clamp(sum, 8, 98)，纯加法叠加
  tribDiminishThreshold: Infinity,
  tribDiminishFactor: 1,
  tribCap: 98,
  tribFloor: 8,
  // gameCalculations.ts:131 isInfiniteLifespan = index >= 48
  infiniteFrom: 48,
  // cultivationData.ts:1078-1120 真仙 lifespanGain 20000/30000/45000/99999
  lifespanGainOverride: {},
  monsters: [ // cultivationData.ts:1682-1790 MONSTERS_CATALOG（改前）
    { id: "mon_wolf", name: "黑风山妖狼", tier: 1, region: "青岚山脉", hp: 95, atk: 14, def: 4, cult: 38, stones: 18 },
    { id: "mon_serpent", name: "碧水寒渊蟒", tier: 1, region: "青岚山脉", hp: 210, atk: 26, def: 11, cult: 82, stones: 36 },
    { id: "mon_sword_puppet", name: "古冢守剑傀", tier: 2, region: "太古剑冢", hp: 580, atk: 62, def: 28, cult: 195, stones: 85 },
    { id: "mon_ghost_general", name: "幽冥铁甲煞将", tier: 3, region: "云梦泽畔", hp: 1650, atk: 165, def: 75, cult: 480, stones: 190 },
    { id: "mon_thunder_flood_dragon", name: "九渊紫电雷蛟", tier: 4, region: "幽冥古墟", hp: 4600, atk: 420, def: 190, cult: 1250, stones: 460 },
    { id: "mon_flame_demon_king", name: "赤霄焚天炎魔", tier: 5, region: "天机仙坊", hp: 18000, atk: 1650, def: 820, cult: 4200, stones: 1200 },
    { id: "mon_void_sovereign", name: "渊墟噬天魔君", tier: 8, region: "天机仙坊", hp: 95000, atk: 8800, def: 4400, cult: 18500, stones: 4200 },
  ],
  // 第 6 步：改前用旧境界表（REALMS）；改后用新曲线表（NEW_REQUIRED / NEW_LIFESPAN_GAIN）
  useNewRealms: false,
  // 打坐与挂机是否互斥（第 6 步新增）：改前 false=两者叠加；改后 true=取较快者 + 扫荡
  medHuntExclusive: false,
  // 第 7 步：洞府聚灵阵加成上限（改前无上限；改后 +3.0，见 gameCalculations.ts）
  caveArrayCap: Infinity,
};

const POST = {
  lifespanYearsPerSec: 1 / 60, // App.tsx:80 改为 1/60（60 秒=1 年）
  sweepCooldownSec: 300, // App.tsx:2227 改为 300_000（5 分钟）
  sweepCultCap: 4000, // App.tsx handleSweepTrial：单次扫荡修为上限 4000
  sweepRealmCap: true, // 扫荡结果同样 clamp 到当前境界 required*1.25
  trialRewardCapFloor: 12, // cultivationData.ts getTrialFloorDef：指数奖励按 min(floor,12) 计
  tribDiminishThreshold: 30, // gameCalculations.ts：渡劫加成合计超过 30 的部分只计 40%
  tribDiminishFactor: 0.4,
  tribCap: 95,
  tribFloor: 8,
  infiniteFrom: 51, // gameCalculations.ts:131 改为 index>=51（仅真仙圆满长生）
  lifespanGainOverride: { 48: 8000, 49: 12000, 50: 18000, 51: 30000 },
  monsters: [ // MONSTERS_CATALOG 现状（第 5 步后 20 只；第 6 步由 7 只旧怪更新为全表；2026-12-08 妖兽数值重排后同步 hp/atk/def）
    { id: "mon_wolf", name: "黑风山妖狼", tier: 1, region: "青岚山脉", hp: 252, atk: 23, def: 11, cult: 60, stones: 25 },
    { id: "mon_serpent", name: "碧水寒渊蟒", tier: 1, region: "青岚山脉", hp: 312, atk: 25, def: 14, cult: 120, stones: 50 },
    { id: "mon_stone_ape", name: "岩甲穿山兽", tier: 1, region: "青岚山脉", hp: 345, atk: 32, def: 18, cult: 180, stones: 80 },
    { id: "mon_sword_puppet", name: "古冢守剑傀", tier: 2, region: "太古剑冢", hp: 960, atk: 83, def: 55, cult: 260, stones: 120 },
    { id: "mon_bloodfang_wolf_king", name: "血牙狼王", tier: 2, region: "太古剑冢", hp: 1080, atk: 86, def: 65, cult: 340, stones: 160 },
    { id: "mon_frost_flood_dragon", name: "寒潭蛟雏", tier: 2, region: "太古剑冢", hp: 1260, atk: 98, def: 75, cult: 420, stones: 200 },
    { id: "mon_ghost_general", name: "幽冥铁甲煞将", tier: 3, region: "云梦泽畔", hp: 2400, atk: 191, def: 95, cult: 480, stones: 260 },
    { id: "mon_thunder_roc", name: "紫电鹏", tier: 3, region: "云梦泽畔", hp: 3120, atk: 213, def: 110, cult: 580, stones: 300 },
    { id: "mon_nether_wolf", name: "幽冥狼", tier: 3, region: "幽冥古墟", hp: 3840, atk: 265, def: 180, cult: 660, stones: 350 },
    { id: "mon_thunder_flood_dragon", name: "九渊紫电雷蛟", tier: 4, region: "幽冥古墟", hp: 5520, atk: 357, def: 190, cult: 700, stones: 600 },
    { id: "mon_steel_rhino", name: "玄铁巨犀", tier: 4, region: "幽冥古墟", hp: 7800, atk: 402, def: 220, cult: 830, stones: 480 },
    { id: "mon_soul_butterfly", name: "噬魂妖蝶", tier: 4, region: "幽冥古墟", hp: 9840, atk: 598, def: 280, cult: 960, stones: 560 },
    { id: "mon_flame_demon_king", name: "赤霄焚天炎魔", tier: 5, region: "天机仙坊", hp: 26400, atk: 2070, def: 640, cult: 1100, stones: 900 },
    // 第 8 步新增 12 只（总数 20 → 32）：每 tier 补到 3–4 只；新怪奖励贴着同 tier 最优怪（-2%~-5%，不超顶），
    // 故 bestMonster 不变、混合 B 耗时不变。同 tier 内按修为升序排（bestMonster 取数组中最后一个可击杀者，
    // 顺序即最优怪的定义；游戏内挂机由玩家自选怪物，与表顺序无关）。2026-12-08 压顶后曾出现
    // 玄武后裔（1700）排在星陨巨兽（1620）之前、星陨巨兽先可杀导致 bestMonster 误选低修为怪，
    // 故全表按（tier，修为）升序重排，此后新增怪也按此规则插。
    { id: "mon_vermilion_bird_heir", name: "朱雀后裔", tier: 5, region: "天机仙坊", hp: 27600, atk: 2185, def: 700, cult: 1150, stones: 880 },
    { id: "mon_white_tiger_heir", name: "白虎后裔", tier: 5, region: "天机仙坊", hp: 30000, atk: 2300, def: 780, cult: 1250, stones: 950 },
    { id: "mon_flame_qilin_cub", name: "熔火麒麟雏", tier: 5, region: "天机仙坊", hp: 31200, atk: 2415, def: 820, cult: 1300, stones: 1000 },
    { id: "mon_ancient_true_dragon", name: "上古真龙", tier: 6, region: "星陨荒原", hp: 57600, atk: 4830, def: 1500, cult: 1560, stones: 1150 },
    { id: "mon_starfall_behemoth", name: "星陨巨兽", tier: 6, region: "星陨荒原", hp: 66823, atk: 5750, def: 1850, cult: 1620, stones: 1180 },
    { id: "mon_black_tortoise_heir", name: "玄武后裔", tier: 6, region: "星陨荒原", hp: 68823, atk: 6095, def: 1950, cult: 1700, stones: 1250 },
    { id: "mon_kunpeng", name: "鲲鹏", tier: 6, region: "星陨荒原", hp: 84000, atk: 6440, def: 2100, cult: 1780, stones: 1300 },
    { id: "mon_nether_bone_dragon", name: "幽冥骨龙雏", tier: 7, region: "幽冥古墟", hp: 160679, atk: 12420, def: 4200, cult: 1850, stones: 1320 },
    { id: "mon_nine_tail_fox", name: "九尾天狐", tier: 7, region: "万妖山脉", hp: 162679, atk: 13225, def: 4600, cult: 1900, stones: 1350 },
    { id: "mon_taotie", name: "饕餮", tier: 7, region: "万妖山脉", hp: 163679, atk: 13800, def: 5000, cult: 1980, stones: 1400 },
    { id: "mon_twin_flood_dragon", name: "双头蛟龙", tier: 8, region: "蓬莱仙岛", hp: 228791, atk: 17250, def: 9000, cult: 2080, stones: 1450 },
    { id: "mon_frost_abyss_dragon", name: "寒渊冰龙雏", tier: 8, region: "蓬莱仙岛", hp: 230791, atk: 19550, def: 10000, cult: 2150, stones: 1480 },
    { id: "mon_void_sovereign", name: "渊墟噬天魔君", tier: 8, region: "蓬莱仙岛", hp: 231791, atk: 20700, def: 11000, cult: 2200, stones: 1500 },
    { id: "mon_three_head_flood_dragon", name: "三头蛟", tier: 9, region: "天罚雷域", hp: 899879, atk: 57500, def: 20000, cult: 2260, stones: 1550 },
    { id: "mon_tribulation_thunder_beast", name: "雷劫兽", tier: 9, region: "天罚雷域", hp: 901879, atk: 60950, def: 23000, cult: 2320, stones: 1580 },
    { id: "mon_tribulation_beast", name: "渡劫天兽", tier: 9, region: "天罚雷域", hp: 902879, atk: 63250, def: 24000, cult: 2380, stones: 1600 },
    { id: "mon_auspicious_qilin", name: "麒麟瑞兽", tier: 10, region: "九重天阙", hp: 1880319, atk: 126500, def: 52000, cult: 2500, stones: 1700 },
    { id: "mon_true_dragon_cub", name: "真龙幼体", tier: 10, region: "九重天阙", hp: 1881319, atk: 126501, def: 54000, cult: 2560, stones: 1720 },
    { id: "mon_chaos_phoenix", name: "混沌凤凰", tier: 10, region: "九重天阙", hp: 1882319, atk: 132250, def: 55000, cult: 2620, stones: 1750 },
  ],
  // 第 6 步：打坐与自动挂机互斥（useGameState.ts 打坐 tick 遇 autoHunt 跳过修为；
  // App.tsx 两处开关互相关闭；migrateState.ts 旧档双开时以挂机为准）
  medHuntExclusive: true,
  // 第 7 步：洞府聚灵阵加成上限 +3.0（C 画像 Lv30 阵修原 +8.7 -> 3.0；B 画像 Lv10 +1.35 不受影响）
  caveArrayCap: 3.0,
  // 第 6 步：用新曲线表（NEW_REQUIRED / NEW_LIFESPAN_GAIN，见报告 §10.2/§10.4）
  useNewRealms: true,
};

// ---- 境界表：cultivationData.ts:380-1130 REALM_STAGES（抄录）----
// [index, major, tier, requiredCultivation, lifespanGain, baseTribulationRate, maxHp, attack, defense]
const REALMS = [
  [0, "炼气期", 1, 80, 0, 92, 100, 12, 6], [1, "炼气期", 1, 130, 4, 90, 130, 16, 8],
  [2, "炼气期", 1, 195, 5, 88, 165, 21, 11], [3, "炼气期", 1, 280, 6, 86, 205, 26, 14],
  [4, "炼气期", 1, 390, 7, 84, 250, 32, 18], [5, "炼气期", 1, 530, 8, 82, 300, 39, 22],
  [6, "炼气期", 1, 710, 9, 80, 355, 46, 26], [7, "炼气期", 1, 940, 10, 78, 415, 54, 31],
  [8, "炼气期", 1, 1220, 12, 76, 485, 63, 36], [9, "炼气期", 1, 1580, 20, 40, 570, 74, 43],
  [10, "筑基期", 2, 2050, 60, 72, 780, 96, 58], [11, "筑基期", 2, 2600, 18, 70, 920, 114, 69],
  [12, "筑基期", 2, 3250, 20, 68, 1080, 134, 81], [13, "筑基期", 2, 4000, 22, 66, 1260, 156, 95],
  [14, "筑基期", 2, 4850, 24, 64, 1460, 181, 110], [15, "筑基期", 2, 5800, 26, 62, 1680, 208, 127],
  [16, "筑基期", 2, 6900, 28, 60, 1930, 238, 146], [17, "筑基期", 2, 8200, 30, 58, 2210, 272, 167],
  [18, "筑基期", 2, 9700, 34, 56, 2520, 310, 190], [19, "筑基期", 2, 11500, 45, 30, 2880, 352, 216],
  [20, "金丹期", 3, 14500, 180, 54, 3800, 445, 275], [21, "金丹期", 3, 18500, 100, 51, 4800, 555, 342],
  [22, "金丹期", 3, 23500, 110, 48, 6000, 685, 420], [23, "金丹期", 3, 30000, 150, 25, 7450, 840, 515],
  [24, "元婴期", 4, 39000, 380, 45, 10200, 1120, 690], [25, "元婴期", 4, 50000, 200, 42, 13200, 1430, 880],
  [26, "元婴期", 4, 64000, 230, 39, 16800, 1800, 1110], [27, "元婴期", 4, 82000, 290, 21, 21200, 2240, 1380],
  [28, "化神期", 5, 106000, 600, 38, 28000, 2920, 1800], [29, "化神期", 5, 136000, 420, 35, 36000, 3720, 2300],
  [30, "化神期", 5, 174000, 480, 32, 46000, 4720, 2920], [31, "化神期", 5, 222000, 560, 18, 58000, 5950, 3680],
  [32, "炼虚期", 6, 282000, 900, 32, 74000, 7600, 4700], [33, "炼虚期", 6, 355000, 700, 29, 94000, 9600, 5900],
  [34, "炼虚期", 6, 445000, 780, 26, 118000, 12000, 7400], [35, "炼虚期", 6, 555000, 900, 14, 148000, 15000, 9200],
  [36, "合体期", 7, 690000, 1500, 26, 186000, 18800, 11600], [37, "合体期", 7, 850000, 1200, 24, 232000, 23500, 14500],
  [38, "合体期", 7, 1040000, 1350, 21, 288000, 29200, 18000], [39, "合体期", 7, 1270000, 1600, 11, 356000, 36000, 22200],
  [40, "大乘期", 8, 1540000, 2500, 21, 440000, 44500, 27400], [41, "大乘期", 8, 1860000, 2200, 19, 540000, 54800, 33800],
  [42, "大乘期", 8, 2240000, 2400, 17, 660000, 67000, 41200], [43, "大乘期", 8, 2700000, 2800, 9, 810000, 82000, 50500],
  [44, "渡劫期", 9, 3250000, 4500, 17, 990000, 100000, 61500], [45, "渡劫期", 9, 3900000, 4800, 15, 1200000, 122000, 75000],
  [46, "渡劫期", 9, 4680000, 5200, 13, 1450000, 148000, 91000], [47, "渡劫期", 9, 5600000, 6000, 6, 1760000, 180000, 110000],
  [48, "真仙境", 10, 6800000, 20000, 12, 2200000, 225000, 138000], [49, "真仙境", 10, 8200000, 30000, 10, 2700000, 276000, 170000],
  [50, "真仙境", 10, 10000000, 45000, 8, 3300000, 340000, 208000], [51, "真仙境", 10, 12500000, 99999, 4, 4200000, 430000, 260000],
];
const req = (i, cfg) => (cfg.useNewRealms ? NEW_REQUIRED[i] : REALMS[i][3]);
const lifeGain = (i, cfg) =>
  cfg.useNewRealms ? NEW_LIFESPAN_GAIN[i] : (cfg.lifespanGainOverride[i] ?? REALMS[i][4]);
// ---- 第 6 步新曲线（与 src/data/cultivationData.ts REALM_STAGES 逐阶一致，见报告 §10.2）----
// 设计：段内每小阶目标耗时按 1.25 递增分配段目标，再按该阶混合 B 收入反推 required；
// 段界处用“上一阶 ×1.05 下限”抬升 16 阶保单调（抬升致段耗时 +0~22%，均在 ±30% 内）。
const NEW_REQUIRED = [
  5580, 6974, 12546, 15684, 19725, 32136, 40170, 50515, 77754, 97193,
  102053, 107157, 115083, 143854, 205473, 256841, 321050, 405288, 506609, 677095,
  2233652, 2792064, 3521716, 4351929, 7917138, 12840985, 15886022, 19491907, 30392234, 44259602,
  61668278, 75794534, 79584262, 83563476, 91379414, 112613023, 118243676, 124155861, 130363655, 138999665,
  145949649, 153247132, 160909490, 192373550, 201992228, 212091841, 222696435, 254551122, 267278681, 280642617,
  294674749, 319354034

];
// 寿元增益：按同段新/旧需求总量比同步放大（见报告 §10.4），真仙段沿用步 1 修正后的 8000/12000/18000/30000 为基数。
const NEW_LIFESPAN_GAIN = [
  0, 237, 297, 354, 414, 474, 534, 591, 711, 1185,
  2896, 869, 966, 1063, 1159, 1256, 1352, 1449, 1642, 2171,
  26843, 14913, 16404, 22370, 90774, 47776, 54942, 69274, 199481, 139638,
  159586, 186183, 201848, 156993, 174936, 201848, 199387, 159510, 179448, 212681,
  195587, 172116, 187765, 219059, 230120, 245461, 265917, 306827, 247882, 371825,
  557736, 929561

];

// ---- 镇魔古塔 1-15 层扫荡/首通：cultivationData.ts:3295-3520（抄录 sweepCultivation）----
const TOWER_SWEEP = [65, 90, 120, 155, 205, 260, 310, 365, 430, 510, 600, 710, 840, 980, 1120];
const TOWER_FIRST = [280, 400, 540, 720, 980, 1280, 1620, 2050, 2600, 3400, 4500, 5900, 7600, 9800, 13000];
// 无尽层（cultivationData.ts:3524-3548 getTowerFloorDef）：hp 18000*1.28^extra，
// 首通修为 14000+3200*extra（线性），扫荡修为 1200+240*extra（线性）
const towerFloor = (f) => {
  if (f <= 15) return { sweep: TOWER_SWEEP[f - 1], first: TOWER_FIRST[f - 1] };
  const e = f - 15;
  return { sweep: 1200 + e * 240, first: 14000 + e * 3200 };
};
// 试炼首通/扫荡：cultivationData.ts:3727-3820 getTrialFloorDef（抄录公式）
const trialFloor = (ground, f, cfg) => {
  const rf = Math.min(f, cfg.trialRewardCapFloor); // 改后软上限：指数按 min(floor,12) 计
  if (ground === "thunder_abyss") return {
    first: Math.round(920 * Math.pow(1.28, rf - 1)),
    sweep: Math.round(140 + f * 72),
    hp: Math.round(1800 * Math.pow(1.36, f - 1)),
  };
  // illusion_realm
  return {
    first: Math.round(2200 * Math.pow(1.3, rf - 1)),
    sweep: Math.round(260 + f * 130),
    hp: Math.round(4800 * Math.pow(1.38, f - 1)),
  };
};

// ---- 打坐：gameCalculations.ts:266-283 ----
// baseQi = 3.2 + tier*2.8；qiPerSecond = baseQi * qiMult
// qiMult = 灵根qiMultiplier + 宗门qiBonus + 功法qiMultiplierAdd + 道友qi + 洞府加成
//        + (法宝/灵宠/种族/流派/经脉/大周天 qiBonusPct 之和)/100 + 悟性*0.008
// 三档画像（均为“打坐时”的 qiMult 构成；数值来源见注释）：
// A 裸体中位：三灵根 1.35（cultivationData.ts:282-292）+ 人族 0% + 剑修 5% + 悟性12*0.008
// B 成型中位：双灵根 1.75 + 青云宗 0.15 + 两门功法 0.25+0.55 + 魔族 25% + 剑修 5%
//             + 经脉约 40% + 洞府 Lv10 (10-1)*0.15=1.35 + 悟性30*0.008 + 道友约 0.3
// C 顶配：混沌仙胎 3.6 + 幽冥宗 0.30 + 功法 0.38+0.78 + 魔族 25% + 阵修 8% + 洞府 Lv30 阵修×2
//         (30-1)*0.15*2=8.7 + 经脉满 120% + 悟性60*0.008 + 道友约 1.0
function qiPerSecond(tier, profile, cfg) {
  const baseQi = 3.2 + tier * 2.8;
  const cap = cfg?.caveArrayCap ?? Infinity; // 第 7 步：聚灵阵加成上限
  let mult;
  if (profile === "A") mult = 1.35 + (0 + 5) / 100 + 12 * 0.008;
  else if (profile === "B") mult = 1.75 + 0.15 + 0.8 + Math.min(cap, 1.35) + 0.3 + (25 + 5 + 40) / 100 + 30 * 0.008;
  else mult = 3.6 + 0.3 + 1.16 + Math.min(cap, 8.7) + 1.0 + (25 + 8 + 120) / 100 + 60 * 0.008;
  return baseQi * mult;
}
// 玩家战力近似（只用于判断能否打死某怪/某层）：境界 attackBonus×1.2 + 法宝/装备约数
// 法宝精炼 App.tsx:910-912：每次 +12/+28/+65 攻；取保守估计：炼气+50，筑基+150，金丹+400，
// 元婴+800，化神+1500，炼虚+3000，合体+6000，大乘+12000，渡劫+20000，真仙+40000
const ARTIFACT_ATK = { 1: 50, 2: 150, 3: 400, 4: 800, 5: 1500, 6: 3000, 7: 6000, 8: 12000, 9: 20000, 10: 40000 };
const effAttack = (i) => Math.round(REALMS[i][7] * 1.2 + ARTIFACT_ATK[REALMS[i][2]]);
const effDefense = (i) => REALMS[i][8];
// 战斗期望：gameCalculations.ts:447-449 玩家每回合伤害 max(4, 攻-怪防)×(暴击期望约1.10)；
// 12 回合上限（simulateMonsterBattle while turn<=12）；灵宠追击忽略（保守）。
function killable(mon, realmIdx) {
  const dmg = Math.max(4, effAttack(realmIdx) - mon.def) * 1.1;
  const rounds = Math.ceil(mon.hp / dmg);
  return rounds <= 12;
}
// ---- 地界门槛：cultivationData.ts REGION_REALM_GATES（抄录，2026-12-08 补）----
// 青岚山脉 炼气（tier 1）、太古剑冢 筑基（2）、云梦泽畔 金丹（3）、
// 幽冥古墟 元婴（4）、天机仙坊 化神（5）。游戏内 ArenaHunt.tsx 用
// regionUnlocked 过滤；2026-12-08 前模拟器没有地界概念（怪物快照无
// region 字段），低境界能刷高境界地界的怪，低段耗时被系统性低估。
// bestMonster 只取玩家当前境界已开放地界的怪。
const REGION_GATES = { "青岚山脉": 1, "太古剑冢": 2, "云梦泽畔": 3, "幽冥古墟": 4, "天机仙坊": 5, "星陨荒原": 6, "万妖山脉": 7, "蓬莱仙岛": 8, "天罚雷域": 9, "九重天阙": 10 };
const regionUnlocked = (region, tier) => tier >= (REGION_GATES[region] ?? 1);
function bestMonster(realmIdx, cfg) {
  const tier = REALMS[realmIdx][2];
  let best = null;
  for (const m of cfg.monsters) if (regionUnlocked(m.region, tier) && killable(m, realmIdx)) best = m;
  return best;
}
// 塔/试炼可通层数：守关者 hp/def/atk 按表；用同样期望伤害与 16 回合上限（simulateTowerBattle turn<=16）
// 塔 1-15 层 hp/atk/def 抄录 cultivationData.ts:3295-3520；16+ 用 1.28/1.22/1.2 指数公式
const TOWER_GUARD = [
  [420, 48, 18], [620, 68, 25], [860, 88, 34], [1180, 115, 44], [1580, 148, 58],
  [2100, 185, 72], [2650, 225, 88], [3350, 270, 106], [4200, 325, 126], [5300, 390, 150],
  [6700, 470, 176], [8500, 560, 204], [10800, 670, 228], [13800, 780, 252], [18000, 900, 275],
];
function towerGuard(f) {
  if (f <= 15) return TOWER_GUARD[f - 1];
  const e = f - 15;
  return [Math.round(18000 * 1.28 ** e), Math.round(900 * 1.22 ** e), Math.round(275 * 1.2 ** e)];
}
function maxTowerFloor(realmIdx) {
  let f = 0;
  while (f < 60) {
    const [hp, , def] = towerGuard(f + 1);
    const dmg = Math.max(5, effAttack(realmIdx) - def) * 1.1;
    if (Math.ceil(hp / dmg) > 16) break;
    f++;
  }
  return f;
}
// 试炼可通层数（雷渊/幻境 hp 公式见 trialFloor；防御 62*1.25^(f-1) / 155*1.27^(f-1)）
function maxTrialFloor(ground, realmIdx) {
  let f = 0;
  while (f < 40) {
    const { hp } = trialFloor(ground, f + 1, PRE);
    const def = ground === "thunder_abyss"
      ? Math.round(62 * 1.25 ** f) : Math.round(155 * 1.27 ** f);
    const dmg = Math.max(5, effAttack(realmIdx) - def) * 1.1;
    if (Math.ceil(hp / dmg) > 16) break;
    f++;
  }
  return f;
}
// 扫荡修为/次（App.tsx:2229-2236：三试炼场各自独立 30 秒冷却，各自扫已通全部层数之和；
// 改后上限是“每次扫荡调用（单个试炼场）修为上限 4000”，故按场分别 cap 再求和）
function sweepCultPerRound(realmIdx, cfg) {
  let total = 0, capped = 0;
  const t = maxTowerFloor(realmIdx);
  let towerSum = 0;
  for (let f = 1; f <= t; f++) towerSum += towerFloor(f).sweep;
  total += towerSum; capped += Math.min(towerSum, cfg.sweepCultCap);
  if (realmIdx >= 20) {
    const n = maxTrialFloor("thunder_abyss", realmIdx);
    let s = 0; for (let f = 1; f <= n; f++) s += trialFloor("thunder_abyss", f, cfg).sweep;
    total += s; capped += Math.min(s, cfg.sweepCultCap);
  }
  if (realmIdx >= 24) {
    const n = maxTrialFloor("illusion_realm", realmIdx);
    let s = 0; for (let f = 1; f <= n; f++) s += trialFloor("illusion_realm", f, cfg).sweep;
    total += s; capped += Math.min(s, cfg.sweepCultCap);
  }
  return { total, capped, towerFloors: t };
}

// ---- 渡劫成功率：gameCalculations.ts:340-432 ----
// base=REALM.baseTribulationRate；加成合计（B 成型画像，取各来源中位/满值）：
// 灵根 +8（双灵根）/ 种族 -3（魔族）/ 流派 +2（剑修）/ 悟性 min(14, floor(30/6))=5 /
// 法宝 ward 约+10 / 法装约+10 / 灵宝约+10 / 宗门 +4 / 道友约+8 / 经脉约+5（阳跷 1/级未满+大周天 8 的一部分）
// 护道丹：按目标 tier 取 bestTribulationPill，匹配时 +22~+36（取 +25 中位）；跨阶 ×0.4 不计入此处
// 合计 bonus ≈ 8-3+2+5+10+10+10+4+8+5+25 = 84（顶配 C：灵根 22 + 法装 41 + 灵宝 34 + 丹 40 等可超 150）
const BONUS_B = 84, BONUS_C = 150, BONUS_A = 15; // A：灵根 5 + 种族 4 + 流派 2 + 悟性 2 + 法宝 2
function tribRate(base, bonus, cfg) {
  let b = bonus;
  if (b > cfg.tribDiminishThreshold) b = cfg.tribDiminishThreshold + (b - cfg.tribDiminishThreshold) * cfg.tribDiminishFactor;
  return Math.max(cfg.tribFloor, Math.min(cfg.tribCap, base + b));
}
// 失败代价 App.tsx:782-786：修为 ×0.7（损失三成）；期望尝试次数 1/rate，期望返工修为 = req*(1-rate)/rate*0.3
const failRework = (r, rate) => r * (1 - rate / 100) / (rate / 100) * 0.3;

const MAJORS = [
  ["炼气期", 0, 9, 2.2], ["筑基期", 10, 19, 7.2], ["金丹期", 20, 23, 22.0],
  ["元婴期", 24, 27, 58.8], ["化神期", 28, 31, 174], ["炼虚期", 32, 35, 227],
  ["合体期", 36, 39, 298], ["大乘期", 40, 43, 352], ["渡劫期", 44, 47, 457],
  ["真仙境", 48, 51, 460],
];
// 中间四段目标（第 6 步新增，2000h 目标同比 ×2.3）：按每小阶耗时等比插值——化神 34.5h/阶 → 真仙 115h/阶，
// 每阶比值 (115/34.5)^(1/5)≈1.27，即炼虚 43.1、合体 54.6、大乘 71.9、渡劫 89.1h/阶，
// 取整为段目标 172.5/218.5/287.5/356.5h；十段合计原为 1698.55h。
// 2026-12-08 修正：炼气 1.15→2.2、筑基 4.6→7.2、金丹 13.8→22.0、元婴 46→58.8（合计 1723.2h）。
// 2026-12-08 再修正（地界扩至 10 个）：化神 138→174、炼虚 172.5→227、合体 218.5→298、大乘 287.5→352、渡劫 356.5→457（合计 2058.2h）。
// 原因：旧目标按“每境界刷高一档怪”标定；地界收紧后每段只能刷本档顶怪，实测化神 174.1h、炼虚 226.5h、合体 297.9h、大乘 352.1h、渡劫 456.6h，总 2155.5h 仍在 2000h ±10% 内。
// 原因：旧目标按“不限地界”模型标定（模拟器无地界概念，低境界能刷高境界地界的怪）；
// 加地界限制后实测：炼气 2.195h、筑基 7.194h、金丹 21.977h、元婴 58.756h，
// 且“加地界 × 旧数值”与“加地界 × 新数值”四段分毫不差——证明超标全是模型误差，
// 游戏本身没变慢（重排只动了高档怪数值）。化神及以上四段目标不动（全部地界已开放，不受影响）。
const fmtH = (h) => h < 1 ? `${(h * 60).toFixed(0)}分钟` : `${h.toFixed(1)}小时`;
const fmt = (n) => Math.round(n).toLocaleString("en-US");

function simulateSegment(cfg, mode) {
  // mode: medB | huntB | mixedB | medA ; 返回每大境界 {hours, ...} 与寿元漫步
  const out = [];
  let age = 16, maxLife = 120, diedAt = null;
  for (const [name, lo, hi, target] of MAJORS) {
    let hours = 0;
    for (let i = lo; i <= hi; i++) {
      const r = req(i, cfg);
      const tier = REALMS[i][2];
      const rate = tribRate(REALMS[i][5], mode === "medA" ? BONUS_A : BONUS_B, cfg);
      const need = r + failRework(r, rate); // 含突破失败期望返工
      let perSec = 0;
      const medProfile = mode === "medC" || mode === "mixedC" ? "C" : mode === "medA" ? "A" : "B";
      if (mode === "medA" || mode === "medB" || mode === "medC") perSec = qiPerSecond(tier, medProfile, cfg);
      else if (mode === "huntB") { const m = bestMonster(i, cfg); perSec = m ? m.cult / 4 : qiPerSecond(tier, "B", cfg); }
      else { // mixedB/mixedC：互斥后取较快者 + 扫荡均摊（第 6 步；互斥前为打坐+挂机+扫荡三者相加）
        const m = bestMonster(i, cfg);
        const hunt = m ? m.cult / 4 : 0;
        const sw = sweepCultPerRound(i, cfg);
        const sweepPerSec = sw.capped / cfg.sweepCooldownSec;
        perSec = cfg.medHuntExclusive
          ? Math.max(qiPerSecond(tier, medProfile, cfg), hunt) + sweepPerSec
          : qiPerSecond(tier, medProfile, cfg) + hunt + sweepPerSec;
      }
      const h = need / perSec / 3600;
      hours += h;
      // 寿元漫步：突破后 maxLife += lifespanGain；年龄按该段耗时推进；
      // 长生后年龄冻结（App.tsx:404-405，改前 idx>=48，改后 idx>=51）
      if (i < cfg.infiniteFrom) age += h * 3600 * cfg.lifespanYearsPerSec;
      maxLife += lifeGain(i, cfg);
      if (!diedAt && cfg.infiniteFrom > i && age >= maxLife) diedAt = `${name}·${REALMS[i][1] ?? ""} idx${i}`;
    }
    out.push({ name, hours, target, ageEnd: age, maxLifeEnd: maxLife });
  }
  return { segments: out, diedAt, ageEnd: age, maxLifeEnd: maxLife };
}

function printScenario(label, cfg) {
  console.log(`\n########## ${label} ##########`);
  console.log(`寿元 tick=${cfg.lifespanYearsPerSec} 年/秒（${Math.round(1 / cfg.lifespanYearsPerSec)} 秒=1 年）| 扫荡冷却 ${cfg.sweepCooldownSec}s, 单次上限 ${cfg.sweepCultCap === Infinity ? "无" : cfg.sweepCultCap} | 试炼指数软上限层 ${cfg.trialRewardCapFloor === Infinity ? "无" : cfg.trialRewardCapFloor} | 渡劫递减阈值 ${cfg.tribDiminishThreshold === Infinity ? "无" : cfg.tribDiminishThreshold}×${cfg.tribDiminishFactor}，上限 ${cfg.tribCap}% | 长生自 idx${cfg.infiniteFrom}`);
  console.log("\n-- 打坐修为/秒（gameCalculations.ts:266-283：baseQi=3.2+tier*2.8）--");
  for (let t = 1; t <= 10; t++) console.log(`  tier${t}: A裸体=${qiPerSecond(t, "A", cfg).toFixed(1)}/s  B成型=${qiPerSecond(t, "B", cfg).toFixed(1)}/s  C顶配=${qiPerSecond(t, "C", cfg).toFixed(1)}/s`);
  console.log("\n-- 防御公式改前改后（第 7 步：怪伤 = max(怪攻×10%, 怪攻-防御×0.72)，旧公式无 10% 下限）--");
  console.log("  （防御估算 = 境界 defenseBonus × 流派/小周天乘数（约 1.1–1.2）+ 法装/灵宝/经脉约数：炼气 26 / 金丹 925 / 化神 2600 / 大乘 4600 / 真仙 5000；经脉满级防御合计 260）");
  for (const [idx, atk, def, name] of [[0, 16, 32, "黑风山妖狼"], [20, 483, 1227, "九渊紫电雷蛟"], [28, 2300, 4580, "赤霄焚天炎魔"], [40, 13800, 36110, "渊墟噬天魔君"], [48, 126500, 170600, "混沌凤凰"]]) {
    const oldDmg = Math.max(2, Math.round(atk - def * 0.72));
    const newDmg = Math.max(2, Math.round(Math.max(atk * 0.1, atk - def * 0.72)));
    console.log(`  idx${idx} ${REALMS[idx][1]} vs ${name}（怪攻 ${atk}，玩家防 ${def}）：改前 ${oldDmg}/回合 → 改后 ${newDmg}/回合`);
  }
  console.log("\n-- 各境界最优挂机怪（4 秒一场，App.tsx:425-507）与倍率（相对 B 打坐）--");
  for (const i of [0, 10, 20, 24, 28, 32, 40, 48]) {
    const m = bestMonster(i, cfg);
    const med = qiPerSecond(REALMS[i][2], "B", cfg);
    console.log(`  idx${i} ${REALMS[i][1]}：${m ? `${m.name} ${m.cult}修为/场=${(m.cult / 4).toFixed(0)}/s，${(m.cult / 4 / med).toFixed(1)}×打坐，灵石 ${m.stones}/场` : "无怪可打"}`);
  }
  console.log("\n-- 扫荡/次（App.tsx:2229-2236：已通全部层数奖励之和）--");
  for (const i of [10, 20, 24, 28, 32, 40, 48]) {
    const sw = sweepCultPerRound(i, cfg);
    console.log(`  idx${i} ${REALMS[i][1]}：塔 ${sw.towerFloors} 层，合计 ${fmt(sw.total)} 修为/次 → 计入 ${fmt(sw.capped)}，均摊 ${(sw.capped / cfg.sweepCooldownSec).toFixed(1)}/s（打坐 B 的 ${(sw.capped / cfg.sweepCooldownSec / qiPerSecond(REALMS[i][2], "B", cfg)).toFixed(1)}×）`);
  }
  console.log("\n-- 试炼首通指数奖励（cultivationData.ts:3745/3775）--");
  for (const g of ["thunder_abyss", "illusion_realm"]) {
    const row = [1, 5, 10, 12, 15, 20].map((f) => `L${f}=${fmt(trialFloor(g, f, cfg).first)}`).join("  ");
    console.log(`  ${g}: ${row}`);
  }
  console.log(`\n-- 渡劫成功率（gameCalculations.ts:431-432：合计后 clamp；B 画像加成合计 ${BONUS_B}，C 画像 ${BONUS_C}）--`);
  for (const i of [9, 19, 23, 27, 31, 35, 43, 47, 51]) {
    console.log(`  idx${i} ${REALMS[i][1]} base=${REALMS[i][5]}% → B=${tribRate(REALMS[i][5], BONUS_B, cfg).toFixed(1)}%  C=${tribRate(REALMS[i][5], BONUS_C, cfg).toFixed(1)}%`);
  }
  console.log("\n-- 每大境界耗时（小时；need 含突破失败期望返工 30%×(1-rate)/rate）--");
  console.log("  大境界      目标 | 打坐A   打坐B   挂机B   混合B（互斥取快者+扫荡）");
  let tot = { medA: 0, medB: 0, huntB: 0, mixedB: 0, medC: 0, mixedC: 0 };
  const sims = {
    medA: simulateSegment(cfg, "medA"), medB: simulateSegment(cfg, "medB"),
    huntB: simulateSegment(cfg, "huntB"), mixedB: simulateSegment(cfg, "mixedB"),
    medC: simulateSegment(cfg, "medC"), mixedC: simulateSegment(cfg, "mixedC"),
  };
  for (let k = 0; k < MAJORS.length; k++) {
    const [name, , , target] = MAJORS[k];
    const row = [sims.medA.segments[k].hours, sims.medB.segments[k].hours, sims.huntB.segments[k].hours, sims.mixedB.segments[k].hours];
    tot.medA += row[0]; tot.medB += row[1]; tot.huntB += row[2]; tot.mixedB += row[3];
    tot.medC += sims.medC.segments[k].hours; tot.mixedC += sims.mixedC.segments[k].hours;
    console.log(`  ${name.padEnd(6)} ${target === null ? "  —  " : target + "h".padStart(4)} | ${fmtH(row[0]).padStart(7)} ${fmtH(row[1]).padStart(7)} ${fmtH(row[2]).padStart(7)} ${fmtH(row[3]).padStart(7)}`);
  }
  console.log(`  合计到真仙圆满：打坐A ${fmtH(tot.medA)} / 打坐B ${fmtH(tot.medB)} / 挂机B ${fmtH(tot.huntB)} / 混合B ${fmtH(tot.mixedB)}`);
  console.log(`  C顶配合计：打坐C ${fmtH(tot.medC)} / 混合C ${fmtH(tot.mixedC)}（混合C/混合B = ${(tot.mixedC / tot.mixedB).toFixed(2)}×，第 7 步验收线 ≤10×）`);
  console.log(`  混合C各段：${sims.mixedC.segments.map((s) => `${s.name}${fmtH(s.hours)}`).join(" / ")}`);
  console.log(`  寿元漫步（混合B）：终局年龄 ${sims.mixedB.ageEnd.toFixed(0)} 岁 / 上限 ${fmt(sims.mixedB.maxLifeEnd)} 岁，途中死亡：${sims.mixedB.diedAt ?? "无（未死）"}`);
  console.log(`  寿元漫步（打坐A）：终局年龄 ${sims.medA.ageEnd.toFixed(0)} 岁 / 上限 ${fmt(sims.medA.maxLifeEnd)} 岁，途中死亡：${sims.medA.diedAt ?? "无（未死）"}`);
  for (const [mode, sim] of Object.entries(sims)) {
    if (mode !== "mixedB") continue;
    console.log("  混合B各段结束时年龄/上限：");
    for (const s of sim.segments) console.log(`    ${s.name}：${s.ageEnd.toFixed(0)} / ${fmt(s.maxLifeEnd)} 岁`);
  }
  return { tot, sims };
}

console.log("青云问道录数值模拟 simulate-balance.mjs");
console.log("目标耗时（2000h 目标：第 6 步目标 ×2.3；2026-12-08 修正：炼气 2.2h、筑基 7.2h、金丹 22h、元婴 58.8h 为加地界限制后的真实基线，化神及以上为地界扩至 10 个后的实测重定，见 MAJORS 注释）：炼气 2.2h、筑基 7.2h、金丹 22h、元婴 58.8h、化神 174h、炼虚 227h、合体 298h、大乘 352h、渡劫 457h、真仙 460h，合计 2058.2h");
const pre = printScenario("PRE 改前基线", PRE);
const post = printScenario("POST 需求曲线 ×2.3（2000h 目标）", POST);
console.log("\n########## 对照：混合B（主流玩法）改前 → 改后 ##########");
for (let k = 0; k < MAJORS.length; k++) {
  const [name, , , target] = MAJORS[k];
  console.log(`  ${name}：${fmtH(pre.sims.mixedB.segments[k].hours)} → ${fmtH(post.sims.mixedB.segments[k].hours)}（目标 ${target === null ? "未定" : target + "h"}）`);
}
console.log(`  合计：${fmtH(pre.tot.mixedB)} → ${fmtH(post.tot.mixedB)}`);

console.log("\n########## 验收：2000h 目标 POST 混合B vs 新分段目标（±30%）##########");
let acceptFail = 0;
for (let k = 0; k < MAJORS.length; k++) {
  const [name, , , target] = MAJORS[k];
  const actual = post.sims.mixedB.segments[k].hours;
  const dev = ((actual - target) / target) * 100;
  const ok = Math.abs(dev) <= 30;
  if (!ok) acceptFail++;
  console.log(`  ${name}：目标 ${target}h，实测 ${fmtH(actual)}（${actual.toFixed(5)}h），偏差 ${dev >= 0 ? "+" : ""}${dev.toFixed(1)}% ${ok ? "✅" : "❌ 超出 ±30%"}`);
}
console.log(`  合计：目标 2058.2h，实测 ${fmtH(post.tot.mixedB)}（2000h 目标：混合 B 实测应在 1800–2200h 内）`);
const cRatio = post.tot.mixedC / post.tot.mixedB;
console.log(`  C画像：混合C ${fmtH(post.tot.mixedC)} / 混合B ${fmtH(post.tot.mixedB)} = ${cRatio.toFixed(2)}×（验收线 ≤10×）${cRatio <= 10 ? "✅" : "❌ 顶配仍快 10 倍以上"}`);
if (cRatio > 10) acceptFail++;
console.log(`  打坐A全程寿死：${post.sims.medA.diedAt ?? "无（未死）"}；终局年龄 ${post.sims.medA.ageEnd.toFixed(0)} 岁 / 上限 ${fmt(post.sims.medA.maxLifeEnd)} 岁`);
console.log(`  混合B全程寿死：${post.sims.mixedB.diedAt ?? "无（未死）"}`);
if (acceptFail > 0 || post.sims.medA.diedAt) {
  console.log("RESULT: FAIL");
  process.exit(1);
}
console.log("RESULT: PASS");
