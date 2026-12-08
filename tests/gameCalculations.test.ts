// gameCalculations.ts 单测（Node 原生 test + assert，经 tsx 运行）。
// 跑法：npm test  （即 npx tsx --test tests/gameCalculations.test.ts）
// 不引入任何测试框架；被测函数均为 gameCalculations.ts 的导出纯函数/模拟器，
// 其中战斗模拟含 Math.random，但以下断言只依赖确定性边界（回合上限、败场 15% 等）
// 或把战力拉到必胜/必败的极端来消除随机性影响。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COMPANIONS_CATALOG,
  createInitialPlayerState,
  getTrialFloorDef,
  ITEMS_CATALOG,
  MAIN_STORY_NODES,
  MONSTERS_CATALOG,
  REALM_STAGES,
  SECRET_REALMS_CATALOG,
} from "../src/data/cultivationData";
import type { PlayerState, SpiritRoot } from "../src/types/game";
import {
  alchemySuccessRate,
  capCultivationToRealm,
  capSweepCultivation,
  caveArrayUpgradeCostFor,
  CAVE_ARRAY_BONUS_CAP,
  COMPANION_QI_CAP,
  COMPANION_STONE_CAP_PCT,
  computeDerivedStats,
  diminishBonus,
  getBestTribulationPill,
  incomingMonsterDamage,
  meditationSecondsCultivation,
  realmScaledCultivation,
  simulateAncientRuinAction,
  simulateMonsterBattle,
  simulateSecretRealmExpedition,
  simulateTowerBattle,
  SWEEP_CULTIVATION_CAP,
} from "../src/utils/gameCalculations";
import { ANCIENT_RUINS_CATALOG } from "../src/data/cultivationData";
import { migrateState } from "../src/utils/migrateState";
import { handleClaimMainStory } from "../src/handlers/cultivation";
import type { HandlerCtx } from "../src/handlers/types";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BARE_ROOT: SpiritRoot = {
  id: "test_root",
  name: "测试灵根",
  rarity: "凡品",
  elements: ["金"],
  qiMultiplier: 1.0,
  tribulationBonus: 0,
  insightBonus: 0,
  description: "测试用灵根",
};

/** 裸体初始状态（炼气一层、人族、剑修、无宗门/功法/经脉）。 */
function freshState(): PlayerState {
  return createInitialPlayerState("测试道友", BARE_ROOT, 0, "human", "sword");
}

/** 战力拉满的状态：必胜任何单体战斗。 */
function godState(): PlayerState {
  const s = freshState();
  s.realmIndex = 40;
  s.attack = 1_000_000;
  s.defense = 500_000;
  s.hp = 1_000_000;
  s.maxHp = 1_000_000;
  s.insight = 10;
  return s;
}

/** 战力拉到最低的状态：必败任何高阶战斗。 */
function weakState(): PlayerState {
  const s = freshState();
  s.realmIndex = 0;
  s.attack = 0;
  s.defense = 0;
  s.hp = 10;
  s.maxHp = 10;
  s.insight = 10;
  return s;
}

describe("突破成功率（钳制与叠加递减，见 simulation-report.md §6/§7.5）", () => {
  it("裸体炼气一层：明细首项为基础成率，最终成率在 [8, 95] 内且不低于基础成率", () => {
    const d = computeDerivedStats(freshState());
    assert.equal(d.tribulationBreakdown[0].value, REALM_STAGES[0].baseTribulationRate);
    assert.ok(d.tribulationSuccessRate >= 8 && d.tribulationSuccessRate <= 95);
    assert.ok(d.tribulationSuccessRate >= REALM_STAGES[0].baseTribulationRate);
  });

  it("加成拉满也超不过 95% 上限", () => {
    const s = godState();
    s.realmIndex = REALM_STAGES.length - 1; // 真仙圆满，基础成率最低
    s.spiritRoot = { ...BARE_ROOT, qiMultiplier: 3.6, tribulationBonus: 22 };
    s.insight = 500;
    s.alchemyLevel = 30;
    s.tribulationPillArmed = true;
    // 背包塞满渡劫丹
    for (const item of Object.values(ITEMS_CATALOG)) {
      if (item.tribulationBoost) s.inventory[item.id] = 5;
    }
    const d = computeDerivedStats(s);
    assert.ok(d.tribulationSuccessRate <= 95);
    assert.ok(d.tribulationSuccessRate >= 8);
  });

  it("加成合计超过 30 的部分只计 40%（递减项记入明细，明细之和等于最终成率）", () => {
    const s = freshState();
    // 用真仙圆满（基础成率仅 6%）避免触及 95% 上限钳制，使明细之和可与最终成率直接比较
    s.realmIndex = REALM_STAGES.length - 1;
    s.spiritRoot = { ...BARE_ROOT, tribulationBonus: 22 };
    s.insight = 84; // 悟性加成 min(14, 84/6)=14
    s.artifact = { ...s.artifact, tribulationWard: 20 };
    const d = computeDerivedStats(s);
    const sum = d.tribulationBreakdown.reduce((a, b) => a + b.value, 0);
    // 未触及 8/95 钳制时，明细之和应等于最终成率（递减项为负值）
    assert.equal(Math.round(sum * 10) / 10, d.tribulationSuccessRate);
    assert.ok(d.tribulationBreakdown.some((b) => b.label === "渡劫叠加递减" && b.value < 0));
  });

  it("成率下限 8%：基础成率再低也不会跌破", () => {
    const s = freshState();
    s.realmIndex = REALM_STAGES.length - 1;
    const d = computeDerivedStats(s);
    assert.ok(d.tribulationSuccessRate >= 8);
  });
});

describe("打坐灵气倍率", () => {
  it("qiPerSecond 为正，且灵根倍率越高吐纳越快", () => {
    const a = computeDerivedStats(freshState());
    const s = freshState();
    s.spiritRoot = { ...BARE_ROOT, qiMultiplier: 3.6 };
    const b = computeDerivedStats(s);
    assert.ok(a.qiPerSecond > 0);
    assert.ok(b.qiPerSecond > a.qiPerSecond);
  });

  it("洞府聚灵阵升级提升 qiPerSecond", () => {
    const a = computeDerivedStats(freshState());
    const s = freshState();
    s.caveArrayLevel = 30;
    const b = computeDerivedStats(s);
    assert.ok(b.qiPerSecond > a.qiPerSecond);
  });
});

describe("暴击与灵石倍率", () => {
  it("暴击率上限 75%", () => {
    const s = freshState();
    s.insight = 10_000;
    assert.ok(computeDerivedStats(s).critChancePct <= 75);
  });

  it("炼丹成功率上限 95%（第 7 步由 98% 下调，alchemySuccessRate）", () => {
    assert.equal(alchemySuccessRate(50, 60), 95);
    assert.equal(alchemySuccessRate(50, 10), 60);
    assert.equal(alchemySuccessRate(90, 0), 90);
    assert.equal(alchemySuccessRate(98, 40), 95);
  });

  it("丹道等级提升炼丹加成", () => {
    const a = computeDerivedStats(freshState());
    const s = freshState();
    s.alchemyLevel = 10;
    const b = computeDerivedStats(s);
    assert.ok(b.alchemySuccessBonus > a.alchemySuccessBonus);
  });
});

describe("扫荡上限（见 simulation-report.md §7.1）", () => {
  it("SWEEP_CULTIVATION_CAP 为 4000，超额钳制，不足原样", () => {
    assert.equal(SWEEP_CULTIVATION_CAP, 4000);
    assert.equal(capSweepCultivation(161_402), 4000);
    assert.equal(capSweepCultivation(3000), 3000);
    assert.equal(capSweepCultivation(4000), 4000);
  });

  it("扫荡多层累计修为同样受单次上限约束", () => {
    let total = 0;
    for (let f = 1; f <= 20; f++) {
      total += getTrialFloorDef("demon_tower", f).sweepCultivation;
    }
    assert.ok(total > 4000);
    assert.equal(capSweepCultivation(total), 4000);
  });

  it("修为钳制到境界 required×1.25（打坐/挂机/扫荡共用）", () => {
    assert.equal(capCultivationToRealm(999_999, 800), 1000);
    assert.equal(capCultivationToRealm(500, 800), 500);
  });

  it("试炼首通奖励 12 层软上限：20 层与 12 层修为相同", () => {
    for (const ground of ["thunder_abyss", "illusion_realm"] as const) {
      const l12 = getTrialFloorDef(ground, 12).firstClearCultivation;
      assert.equal(getTrialFloorDef(ground, 20).firstClearCultivation, l12);
      assert.equal(getTrialFloorDef(ground, 13).firstClearCultivation, l12);
      assert.ok(getTrialFloorDef(ground, 11).firstClearCultivation < l12);
    }
  });
});

describe("战斗回合上限与胜负收益", () => {
  it("怪物战斗最多 12 回合（rounds 条数 ≤ 36：每回合玩家+灵宠+怪物各至多 1 条）", () => {
    const s = godState();
    const d = computeDerivedStats(s);
    const wolf = MONSTERS_CATALOG[0];
    const { report } = simulateMonsterBattle(s, d, wolf);
    assert.equal(report.victory, true);
    assert.ok(report.rounds.length <= 36);
    assert.equal(report.cultivationGained, wolf.cultivationReward);
  });

  // 审计 1-M2（2026-12-08）：败场原给 15% 修为，手动连点约打坐 32 倍；改为败场 0。
  it("怪物战斗败场：修为 0、灵石 0", () => {
    const s = weakState();
    const d = computeDerivedStats(s);
    const boss = [...MONSTERS_CATALOG].sort((a, b) => b.attack - a.attack)[0];
    const { report } = simulateMonsterBattle(s, d, boss);
    assert.equal(report.victory, false);
    assert.equal(report.cultivationGained, 0);
    assert.equal(report.stonesGained, 0);
  });

  // 6-低-12：12 回合未分胜负的平局保留 15% 补偿（与败场区分）。
  it("怪物战斗平局：修为保留 15% 补偿、灵石 0", () => {
    const s = weakState();
    // 混沌凤凰攻击 132250，撑过 12 回合需气血 > 12×攻击。
    s.hp = 2_000_000;
    const d = computeDerivedStats(s);
    const boss = [...MONSTERS_CATALOG].sort((a, b) => b.attack - a.attack)[0];
    const { report } = simulateMonsterBattle(s, d, boss);
    assert.equal(report.victory, false);
    assert.equal(report.cultivationGained, Math.round(boss.cultivationReward * 0.15));
    assert.equal(report.stonesGained, 0);
  });

  it("怪物战斗胜场灵石不低于基础奖励（灵石倍率 ≥ 1）", () => {
    const s = godState();
    const d = computeDerivedStats(s);
    const wolf = MONSTERS_CATALOG[0];
    const { report } = simulateMonsterBattle(s, d, wolf);
    assert.ok(report.stonesGained >= wolf.stoneReward);
  });

  it("镇魔塔战斗最多 16 回合；败场修为与灵石均为 0", () => {
    const s = weakState();
    const d = computeDerivedStats(s);
    const floor20 = getTrialFloorDef("demon_tower", 20);
    const report = simulateTowerBattle(s, d, floor20);
    assert.equal(report.victory, false);
    assert.ok(report.rounds.length <= 48);
    assert.equal(report.cultivationGained, 0);
    assert.equal(report.stonesGained, 0);
  });

  it("秘境败场：修为为奖励的 15%，悟性 +1", () => {
    const s = weakState();
    const d = computeDerivedStats(s);
    const realm = SECRET_REALMS_CATALOG[SECRET_REALMS_CATALOG.length - 1];
    const { result } = simulateSecretRealmExpedition(s, d, realm);
    assert.equal(result.victory, false);
    assert.equal(
      result.cultivationGained,
      Math.round(d.qiPerSecond * realm.rewardCultivationSeconds * 0.15)
    );
    assert.equal(result.insightGained, 1);
    assert.equal(result.stonesGained, 0);
  });
});

describe("遗址勘探与渡劫丹", () => {
  it("神识勘探修为 = 自身打坐 20 秒等值（第 7 步，旧 55+(minRealm+1)×42 线性公式作废）", () => {
    const s = freshState();
    const d = computeDerivedStats(s);
    const ruin = ANCIENT_RUINS_CATALOG[0];
    const { result, nextProgress } = simulateAncientRuinAction(s, d, ruin, "survey");
    assert.equal(result.cultivationGained, Math.round(d.qiPerSecond * 20));
    assert.ok(result.progressAdded >= 22 && result.progressAdded <= 32);
    assert.equal(nextProgress, result.currentProgress);
  });

  it("勘探进度满 100 必开主殿宝库且进度归零", () => {
    const s = freshState();
    s.ancientRuins = { [ANCIENT_RUINS_CATALOG[0].id]: { progress: 90, clears: 0 } };
    const d = computeDerivedStats(s);
    const { result, nextProgress } = simulateAncientRuinAction(
      s,
      d,
      ANCIENT_RUINS_CATALOG[0],
      "survey",
    );
    assert.equal(result.vaultOpened, true);
    assert.equal(nextProgress, 0);
  });

  it("渡劫丹：背包为空返回 null；跨阶丹药加成衰减为 max(4, round(原值×0.4))", () => {
    const s = freshState();
    assert.equal(getBestTribulationPill(s.inventory, 1), null);
    const pill = Object.values(ITEMS_CATALOG).find((i) => i.tribulationBoost);
    assert.ok(pill);
    s.inventory[pill.id] = 1;
    const matched = getBestTribulationPill(s.inventory, pill.tribulationTier ?? 1);
    assert.ok(matched);
    assert.equal(matched.itemId, pill.id);
    assert.equal(matched.boost, pill.tribulationBoost);
    const mismatched = getBestTribulationPill(s.inventory, 99);
    assert.ok(mismatched);
    assert.equal(mismatched.isMatchedTier, false);
    assert.equal(
      mismatched.boost,
      Math.max(4, Math.round((pill.tribulationBoost ?? 0) * 0.4)),
    );
  });

  it("长生阈值：realmIndex 51 起寿元无限，50 仍有限", () => {
    const a = freshState();
    a.realmIndex = 50;
    assert.equal(computeDerivedStats(a).isInfiniteLifespan, false);
    const b = freshState();
    b.realmIndex = 51;
    assert.equal(computeDerivedStats(b).isInfiniteLifespan, true);
  });
});

describe("需求曲线重做（第 6 步，见 simulation-report.md §10）", () => {
  // 分段合计（与 scripts/simulate-balance.mjs 的 NEW_REQUIRED 逐阶一致，见报告 §10.2）
  const SEGMENT_TOTALS = [
    358277, 2840503, 12899361, 56136052, 212114648, 367140175, 511762857, 652479821,
    891331626, 1161950081,
  ];
  const SEGMENT_BOUNDS: Array<[number, number]> = [
    [0, 9], [10, 19], [20, 23], [24, 27], [28, 31], [32, 35], [36, 39], [40, 43],
    [44, 47], [48, 51],
  ];

  it("52 阶 requiredCultivation 严格单调递增（含段界抬升的 16 阶）", () => {
    assert.equal(REALM_STAGES.length, 52);
    for (let i = 1; i < REALM_STAGES.length; i++) {
      assert.ok(
        REALM_STAGES[i].requiredCultivation > REALM_STAGES[i - 1].requiredCultivation,
        `idx${i} 应大于 idx${i - 1}`
      );
    }
  });

  it("每大境界合计与模拟表一致（总需求 3,869,013,401）", () => {
    let total = 0;
    SEGMENT_BOUNDS.forEach(([lo, hi], k) => {
      const sum = REALM_STAGES.slice(lo, hi + 1).reduce(
        (a, s) => a + s.requiredCultivation,
        0
      );
      assert.equal(sum, SEGMENT_TOTALS[k]);
      total += sum;
    });
    assert.equal(total, 3869013401);
  });

  it("51 阶需求 319,354,034，修为钳制上限为其 1.25 倍 399,192,542.5", () => {
    assert.equal(REALM_STAGES[51].requiredCultivation, 319354034);
    assert.equal(capCultivationToRealm(399192542, 319354034), 399192542);
    assert.equal(capCultivationToRealm(399192543, 319354034), 399192542.5);
  });

  it("migrateState：超新上限的旧档修为被钳制到 required×1.25，合法旧档不动", () => {
    const s = freshState();
    s.realmIndex = 51;
    s.cultivation = 500_000_000; // 超过新上限 399,192,542.5
    assert.equal(migrateState(s).cultivation, 399192542.5);
    const ok = freshState();
    ok.realmIndex = 0;
    ok.cultivation = 50; // 0 阶上限 5580×1.25=6975
    assert.equal(migrateState(ok).cultivation, 50);
  });

  it("migrateState：打坐与挂机双开的旧档以挂机为准（吐纳改为暂停）", () => {
    const s = freshState();
    s.isMeditating = true;
    s.autoHunt = true;
    assert.equal(migrateState(s).isMeditating, false);
    assert.equal(migrateState(s).autoHunt, true);
    const m = freshState();
    m.isMeditating = true;
    m.autoHunt = false;
    assert.equal(migrateState(m).isMeditating, true);
  });
});

describe("第 7 步：印钞点封顶与固定奖励缩放（见 simulation-report.md §11）", () => {
  it("洞府聚灵阵：加成封顶 +3.0，100 级与 21 级（剑修）打坐速率相同", () => {
    const a = freshState();
    a.caveArrayLevel = 100;
    const b = freshState();
    b.caveArrayLevel = 21; // (21-1)×0.15=3.0，恰达上限
    assert.equal(computeDerivedStats(a).qiPerSecond, computeDerivedStats(b).qiPerSecond);
    assert.equal(CAVE_ARRAY_BONUS_CAP, 3.0);
  });

  it("洞府升级费随等级递增（旧线性 level×110 作废）", () => {
    assert.equal(caveArrayUpgradeCostFor(1), 110);
    assert.equal(caveArrayUpgradeCostFor(10), 1892);
    assert.equal(caveArrayUpgradeCostFor(50), 27060);
    assert.ok(caveArrayUpgradeCostFor(50) > caveArrayUpgradeCostFor(20));
  });

  it("migrateState：洞府超 50 级、丹道超 30 级的旧档向下钳制", () => {
    const s = freshState();
    s.caveArrayLevel = 100;
    s.alchemyLevel = 99;
    const m = migrateState(s);
    assert.equal(m.caveArrayLevel, 50);
    assert.equal(m.alchemyLevel, 30);
  });

  it("道友羁绊全局上限：12 名满羁绊道友合计 qi 加成 ≤2.0、灵石加成 ≤80%", () => {
    const base = COMPANIONS_CATALOG[0];
    const mk = (buffType: string) => {
      const s = freshState();
      s.companionProfiles = {};
      s.companions = {};
      for (let i = 0; i < 12; i++) {
        const id = `test_comp_${i}`;
        s.companionProfiles[id] = { ...base, id, name: `道友${i}`, buffType: buffType as never };
        s.companions[id] = {
          companionId: id, affinity: 1000, realmIndex: 51,
          isDaoPartner: false, lastMood: "投契", history: [],
        };
      }
      return s;
    };
    const before = computeDerivedStats(freshState()).qiPerSecond;
    const qiCapped = computeDerivedStats(mk("qi")).qiPerSecond;
    // baseQi（炼气一层）= 6.0，加成上限 2.0 -> 打坐速率增量恰为 12.0
    assert.ok(Math.abs(qiCapped - before - 6.0 * COMPANION_QI_CAP) < 0.11);
    assert.equal(computeDerivedStats(mk("stones")).totalStoneBonusPct, COMPANION_STONE_CAP_PCT);
  });

  it("炼丹加成递减：原始 +153（丹道 145 + 剑修流派 8）只计 +79.2，九转丹 95% 而非 98%", () => {
    assert.equal(diminishBonus(150), 78);
    assert.equal(diminishBonus(30), 30);
    const s = freshState();
    s.alchemyLevel = 30;
    assert.equal(computeDerivedStats(s).alchemySuccessBonus, 79.2);
    assert.equal(alchemySuccessRate(36, 79.2), 95);
  });

  it("防御公式：后期怪伤不低于怪攻 10%，前期小怪伤害不变", () => {
    const late = incomingMonsterDamage(110000, 143000, 2); // 真仙混沌凤凰 vs 满配防御
    assert.ok(late >= 9900 && late <= 12100, `真仙怪伤应为 11000±10%，实得 ${late}`);
    const mid = incomingMonsterDamage(12000, 32000, 2); // 大乘魔君 vs 满配防御
    assert.ok(mid >= 1080 && mid <= 1320, `大乘怪伤应为 1200±10%，实得 ${mid}`);
    const early = incomingMonsterDamage(14, 6, 2); // 炼气妖狼 vs 裸防
    assert.ok(early >= 8 && early <= 12, `炼气怪伤应约 10，实得 ${early}`);
  });

  it("丹药缩放：聚气丹炼气一段 5%、九转丹真仙单阶 35%", () => {
    assert.equal(ITEMS_CATALOG.pill_gather_qi.cultivationPct, 0.05);
    assert.equal(ITEMS_CATALOG.pill_nine_turn_immortal.cultivationPct, 0.35);
    assert.equal(realmScaledCultivation(5580, 0.05), 279);
    assert.equal(realmScaledCultivation(319354034, 0.35), 111773912);
    assert.equal(meditationSecondsCultivation(91, 120), 10920);
  });

  it("秘境胜场修为 = 自身打坐秒数等值（青莲古境 120 秒）", () => {
    const s = godState();
    s.realmIndex = 20;
    const d = computeDerivedStats(s);
    const realm = SECRET_REALMS_CATALOG[0];
    assert.equal(realm.rewardCultivationSeconds, 120);
    const { result } = simulateSecretRealmExpedition(s, d, realm);
    assert.equal(result.victory, true);
    assert.equal(result.cultivationGained, Math.round(d.qiPerSecond * 120));
  });

  it("灵宠攻击随境界缩放：麒麟真仙境追击不再是 537", () => {
    const s = freshState();
    s.realmIndex = 48; // 真仙初期，attackBonus 225000
    s.pets = { pet_qilin: { petId: "pet_qilin", level: 20, exp: 0, active: true } };
    const d = computeDerivedStats(s);
    // 225000×0.08×(1+19×0.03)=28260，远大于旧公式 85×(1+0.28×19)≈537
    assert.equal(d.activePetAttack, 28260);
    const low = freshState(); // 炼气一层：旧公式 18 仍占优
    assert.equal(computeDerivedStats(low).activePetAttack, 18);
  });

  it("主线单节点 5%/18%（≤25%），合计 < 通关总需求 10%（第 8 步：真仙段 18% 规则的数学必然，旧 <2% 作废）", () => {
    let total = 0;
    let totalReq = 0;
    for (const n of MAIN_STORY_NODES) {
      assert.ok(n.rewardCultivationPct <= 0.25, `${n.id} 单节点应 ≤25%`);
      if (n.order >= 3) assert.equal(n.rewardCultivationPct, 0.18);
      total += REALM_STAGES[n.minRealmIndex].requiredCultivation * n.rewardCultivationPct;
    }
    for (const r of REALM_STAGES) totalReq += r.requiredCultivation;
    assert.equal(MAIN_STORY_NODES.length, 28);
    assert.ok(total < totalReq * 0.1, `主线合计 ${Math.round(total)} 应 < 总需求 10%`);
    assert.ok(total > totalReq * 0.05, `主线合计 ${Math.round(total)} 应 > 总需求 5%`);
  });
});

describe("第 8 步：主线补完与高 tier 怪物（见 simulation-report.md §12）", () => {
  it("主线 28 节点：order 连续且境界门槛单调不减，真仙段 5 节点", () => {
    assert.equal(MAIN_STORY_NODES.length, 28);
    let prev = -1;
    MAIN_STORY_NODES.forEach((n, i) => {
      assert.equal(n.order, i + 1, `${n.id} order 应为 ${i + 1}`);
      assert.ok(n.minRealmIndex >= prev, `${n.id} 境界门槛应单调不减`);
      prev = n.minRealmIndex;
    });
    const trueImmortal = MAIN_STORY_NODES.filter((n) => n.minRealmIndex >= 48);
    assert.equal(trueImmortal.length, 5, "真仙境节点应为 5 个（main_014–main_018）");
    assert.deepEqual(
      trueImmortal.map((n) => n.id),
      ["main_014", "main_015", "main_016", "main_017", "main_018"]
    );
    // 新节点奖励数额（目标阶 required × 18%）
    const expected: Record<string, number> = {
      main_014: 48110163, main_015: 50515671, main_016: 53041455,
      main_017: 57483726, main_018: 57483726,
    };
    for (const n of trueImmortal) {
      const got = realmScaledCultivation(REALM_STAGES[n.minRealmIndex].requiredCultivation, n.rewardCultivationPct);
      assert.equal(got, expected[n.id], `${n.id} 奖励应为 ${expected[n.id]}`);
    }
  });

  it("飞升三结局互斥：不选不能领，选定后锁定，三个结局只能领一个", () => {
    const claimedAllButFinal = MAIN_STORY_NODES.filter((n) => n.id !== "main_018").map((n) => n.id);
    const makeCtx = (s: PlayerState) => {
      let cur: PlayerState | null = s;
      const ctx: HandlerCtx = {
        state: cur,
        derived: computeDerivedStats(cur),
        setGameState: (u) => {
          cur = typeof u === "function" ? (u as (p: PlayerState | null) => PlayerState | null)(cur) : u;
        },
        setLastBattle: () => {},
      };
      return { ctx, get: () => cur as PlayerState };
    };

    // 前置未领：不可跳关
    const early = godState();
    early.realmIndex = 51;
    const earlyCtx = makeCtx(early);
    assert.match(handleClaimMainStory(earlyCtx.ctx, "main_018", "ending_ascend"), /需先完成/);

    // 不选结局：拒绝
    const s = godState();
    s.realmIndex = 51;
    s.mainStoryClaimed = [...claimedAllButFinal];
    const { ctx, get } = makeCtx(s);
    assert.match(handleClaimMainStory(ctx, "main_018"), /需作出抉择/);
    assert.ok(!(get().mainStoryClaimed ?? []).includes("main_018"));
    // 未知结局：拒绝
    assert.match(handleClaimMainStory(ctx, "main_018", "ending_nope"), /未知/);
    // 选留守：领取成功，称号/通关标记/奖励全部落袋
    const stonesBefore = get().spiritStones;
    const insightBefore = get().insight;
    const cultBefore = get().cultivation;
    const msg = handleClaimMainStory(ctx, "main_018", "ending_remain");
    assert.match(msg, /人间守道者/);
    const after = get();
    assert.ok((after.mainStoryClaimed ?? []).includes("main_018"));
    assert.equal(after.mainStoryEnding, "ending_remain");
    assert.equal(after.mainStoryCompleted, true);
    assert.equal(after.spiritStones, stonesBefore + 30000);
    assert.equal(after.insight, insightBefore + 80);
    assert.equal(after.cultivation, cultBefore + 57483726);
    assert.equal(after.inventory.pill_tribulation_ward, 1);
    // 再选飞升：结局已定，状态一字不动
    const { ctx: ctx2, get: get2 } = makeCtx(after);
    assert.match(handleClaimMainStory(ctx2, "main_018", "ending_ascend"), /结局已定/);
    assert.equal(get2().mainStoryEnding, "ending_remain");
    assert.equal((get2().mainStoryClaimed ?? []).length, (after.mainStoryClaimed ?? []).length);
    // 旧档迁移：新字段有默认值
    const migrated = migrateState({ ...after, mainStoryEnding: undefined, mainStoryCompleted: undefined } as PlayerState);
    assert.equal(migrated.mainStoryCompleted, false);
  });

  it("最终节点三结局各有不同称号与奖励", () => {
    const final = MAIN_STORY_NODES[MAIN_STORY_NODES.length - 1];
    assert.equal(final.id, "main_018");
    assert.equal(final.choices?.length, 3);
    assert.deepEqual(final.choices?.map((c) => c.id), ["ending_ascend", "ending_remain", "ending_reincarnate"]);
    assert.deepEqual(final.choices?.map((c) => c.endingTitle), ["飞升上仙", "人间守道者", "轮回问道者"]);
    assert.deepEqual(
      final.choices?.map((c) => [c.rewardStones, c.rewardInsight]),
      [[50000, 100], [30000, 80], [20000, 120]]
    );
    assert.equal(MAIN_STORY_NODES.filter((n) => n.choices).length, 1, "仅最终节点携带 choices");
  });

  it("怪物 84 只（表格导入 36 只）", () => {
    assert.equal(MONSTERS_CATALOG.length, 84);
    const counts: Record<number, number> = {};
    for (const m of MONSTERS_CATALOG) counts[m.recommendedTier] = (counts[m.recommendedTier] ?? 0) + 1;
    for (let t = 1; t <= 10; t++) {
      assert.ok(counts[t] >= 5 && counts[t] <= 17, `tier ${t} 应有 5–17 只，实得 ${counts[t]}`);
    }
    assert.deepEqual(counts, { 1: 17, 2: 16, 3: 10, 4: 9, 5: 6, 6: 6, 7: 5, 8: 5, 9: 5, 10: 5 });
  });

  it("12 只新怪奖励贴着同 tier 旧最优（偏差 ≤20%、不超顶），不抬高收入天花板", () => {
    const oldTop: Record<number, number> = { 5: 1300, 6: 1780, 7: 1980, 8: 2200, 9: 2380, 10: 2620 };
    const newIds = [
      "mon_white_tiger_heir", "mon_vermilion_bird_heir",
      "mon_black_tortoise_heir", "mon_starfall_behemoth",
      "mon_nine_tail_fox", "mon_nether_bone_dragon",
      "mon_frost_abyss_dragon", "mon_twin_flood_dragon",
      "mon_tribulation_thunder_beast", "mon_three_head_flood_dragon",
      "mon_true_dragon_cub", "mon_auspicious_qilin",
    ];
    for (const id of newIds) {
      const m = MONSTERS_CATALOG.find((x) => x.id === id);
      assert.ok(m, `新怪应在表内: ${id}`);
      const top = oldTop[m!.recommendedTier];
      assert.ok(
        m!.cultivationReward <= top && m!.cultivationReward >= top * 0.8,
        `${id} 修为 ${m!.cultivationReward} 应在旧最优 ${top} 的 80%–100% 内`
      );
    }
    for (const [tier, top] of Object.entries(oldTop)) {
      const best = Math.max(
        ...MONSTERS_CATALOG.filter((m) => m.recommendedTier === Number(tier)).map((m) => m.cultivationReward)
      );
      assert.equal(best, top, `tier ${tier} 最优怪仍是旧怪 ${top}`);
    }
  });

  it("12 只新怪 12 回合可击杀且打不死人（第 7 步防御公式）", () => {
    const tierMid = (tier: number) => {
      const idxs = REALM_STAGES.map((s, i) => (s.tier === tier ? i : -1)).filter((i) => i >= 0);
      return REALM_STAGES[idxs[Math.floor(idxs.length / 2)]];
    };
    const newIds = new Set([
      "mon_white_tiger_heir", "mon_vermilion_bird_heir",
      "mon_black_tortoise_heir", "mon_starfall_behemoth",
      "mon_nine_tail_fox", "mon_nether_bone_dragon",
      "mon_frost_abyss_dragon", "mon_twin_flood_dragon",
      "mon_tribulation_thunder_beast", "mon_three_head_flood_dragon",
      "mon_true_dragon_cub", "mon_auspicious_qilin",
    ]);
    for (const m of MONSTERS_CATALOG.filter((x) => newIds.has(x.id))) {
      const mid = tierMid(m.recommendedTier);
      const effAtk = mid.attackBonus * 1.2;
      const rounds = Math.ceil(m.hp / Math.max(4, effAtk - m.defense));
      assert.ok(rounds <= 12, `${m.name} 应 12 回合内可杀，实需 ${rounds} 回合`);
      const monDmg = Math.max(2, Math.max(m.attack * 0.1, m.attack - mid.defenseBonus * 0.72));
      assert.ok(monDmg * 12 < mid.maxHpBonus, `${m.name} 12 回合总伤应低于玩家血量`);
      // 攻防锚点：第 5 步区间（防御 8–16% 有效攻击，攻击 0.35–0.9 倍防御）
      assert.ok(
        m.defense >= effAtk * 0.08 && m.defense <= effAtk * 0.16,
        `${m.name} 防御应在有效攻击 8–16% 内，实得 ${(m.defense / effAtk * 100).toFixed(1)}%`
      );
      assert.ok(
        m.attack >= mid.defenseBonus * 0.35 && m.attack <= mid.defenseBonus * 0.9,
        `${m.name} 攻击应在玩家防御 0.35–0.9 倍内，实得 ${(m.attack / mid.defenseBonus).toFixed(2)}×`
      );
    }
  });

  it("图谱长生阈值统一为 51：50 阶不长生，51 阶长生，文案无残留 48", () => {
    const at50 = freshState();
    at50.realmIndex = 50;
    assert.equal(computeDerivedStats(at50).isInfiniteLifespan, false);
    const at51 = freshState();
    at51.realmIndex = 51;
    assert.equal(computeDerivedStats(at51).isInfiniteLifespan, true);
    const atlas = readFileSync(
      fileURLToPath(new URL("../src/components/arena/RealmAtlasModal.tsx", import.meta.url)),
      "utf8"
    );
    assert.ok(atlas.includes(">= 51"), "图谱文案应为 index >= 51");
    assert.ok(!atlas.includes(">= 48"), "图谱文案不应残留 >= 48");
    const trib = readFileSync(
      fileURLToPath(new URL("../src/components/TribulationModal.tsx", import.meta.url)),
      "utf8"
    );
    assert.ok(trib.includes(">= 51"), "渡劫弹窗长生判断应为 >= 51");
    assert.ok(!trib.includes(">= 48"), "渡劫弹窗不应残留 >= 48");
  });
});
