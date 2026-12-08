// 第 5 步内容检查：怪物 / 奇遇 / 主线数量、字段完整、无重复 id、数值落在模拟表区间内。
// 纯 Node，不引用 TS/游戏代码；用正则解析 src/data/cultivationData.ts。
// 用法：node scripts/check-content.mjs（退出码 0 = 全部通过）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "src/data/cultivationData.ts"), "utf8");

let failures = 0;
let checks = 0;
function check(ok, label, detail = "") {
  checks++;
  if (ok) console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ""}`);
  else {
    failures++;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}
function section(name) {
  const start = src.indexOf(`export const ${name}`);
  const end = src.indexOf("\n];", start);
  if (start < 0 || end < 0) throw new Error(`section not found: ${name}`);
  return src.slice(start, end);
}
// 顶层对象块：按 "  {" 起始、"  }," 或 "  }\n]" 结束切分（数据表均为 2 空格缩进的扁平对象数组）
function entriesOf(sec) {
  const out = [];
  const re = /^  \{$/gm;
  let m;
  const starts = [];
  while ((m = re.exec(sec)) !== null) starts.push(m.index);
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1] : sec.length;
    out.push(sec.slice(starts[i], end));
  }
  return out;
}
function field(entry, name) {
  const m = entry.match(new RegExp(`${name}:\\s*("[^"]*"|[\\d.]+|true|false)`));
  if (!m) return undefined;
  const v = m[1];
  if (v.startsWith('"')) return v.slice(1, -1);
  if (v === "true" || v === "false") return v === "true";
  return Number(v);
}
function allFields(entry, name) {
  return [...entry.matchAll(new RegExp(`${name}:\\s*("[^"]*"|-?[\\d.]+)`, "g"))].map((m) =>
    m[1].startsWith('"') ? m[1].slice(1, -1) : Number(m[1])
  );
}

// ---------- 境界表（数值锚点） ----------
const realmSec = src.slice(src.indexOf("export const REALM_STAGES"), src.indexOf("export const ITEMS_CATALOG"));
const realmEntries = entriesOf(realmSec);
const req = realmEntries.map((e) => field(e, "requiredCultivation"));
const atk = realmEntries.map((e) => field(e, "attackBonus"));
const def = realmEntries.map((e) => field(e, "defenseBonus"));
const hp = realmEntries.map((e) => field(e, "maxHpBonus"));
const tierOf = realmEntries.map((e) => field(e, "tier"));
check(req.length === 52, "境界表 52 阶", `实得 ${req.length}`);
const qiPerSecB = (tier) => (3.2 + tier * 2.8) * 5.3; // 模拟报告 §1.2：B 画像 qiMult ≈ 5.3
const tierMidIdx = (tier) => {
  const idxs = tierOf.map((t, i) => (t === tier ? i : -1)).filter((i) => i >= 0);
  return idxs[Math.floor(idxs.length / 2)];
};

// ---------- 物品名（奖励按名匹配的合法性） ----------
const itemSec = src.slice(src.indexOf("export const ITEMS_CATALOG"), src.indexOf("export const SPIRIT_TREASURES_CATALOG"));
const itemIds = new Set(allFields(itemSec, "id"));
const itemNames = new Set([...itemSec.matchAll(/name:\s*"([^"]+)"/g)].map((m) => m[1]));

// ---------- 1. 怪物 ----------
console.log("\n[怪物]");
const monSec = section("MONSTERS_CATALOG");
const mons = entriesOf(monSec);
check(mons.length === 84, "怪物总数 84 只", `实得 ${mons.length}`);

// 第 1 步改后数值（simulation-report.md §7.3）：2000h 难度版，7 只旧怪血×1.2/攻×1.15（修为/灵石/防御不动）
const OLD_MONSTERS = {
  // 2026-12-08 数值重排后（用户令：同档内血/攻/防按 初期→中期→后期→大圆满 单调；
  // 2000h 的血×1.2/攻×1.15 旧值已由重排取代，档内数值集合不变，仅 13 处边界 +1
  // 及岩甲穿山兽防御 18→17（12 回合裸攻击杀校验）。修为/灵石一律未动。
  // 同日压档顶：6–10 档顶段血量压缩（20 只）以恢复跨档击杀，见 CHANGELOG 妖兽数值章节。
  mon_wolf: [252, 23, 11, 60, 25],
  mon_serpent: [312, 25, 14, 120, 50],
  mon_sword_puppet: [960, 83, 55, 260, 120],
  mon_ghost_general: [2400, 191, 95, 480, 260],
  mon_thunder_flood_dragon: [5520, 357, 190, 700, 600],
  mon_flame_demon_king: [26400, 2070, 640, 1100, 900],
  mon_void_sovereign: [231791, 20700, 11000, 2200, 1500],
};
const REGIONS = ["青岚山脉", "太古剑冢", "云梦泽畔", "幽冥古墟", "天机仙坊", "星陨荒原", "万妖山脉", "蓬莱仙岛", "天罚雷域", "九重天阙"];
const monIds = new Set();
const perTierTop = {};
for (const m of mons) {
  const id = field(m, "id");
  const tier = field(m, "recommendedTier");
  const cult = field(m, "cultivationReward");
  const stone = field(m, "stoneReward");
  const mhp = field(m, "hp");
  const matk = field(m, "attack");
  const mdef = field(m, "defense");
  check(!monIds.has(id), `怪物 id 无重复: ${id}`);
  monIds.add(id);
  check(
    typeof cult === "number" && typeof stone === "number" && mhp > 0 && matk > 0 && mdef >= 0,
    `怪物数值完整且为正: ${id}`,
    `修为${cult} 灵石${stone} 血${mhp} 攻${matk} 防${mdef}`
  );
  check(REGIONS.includes(field(m, "region")), `怪物区域合法: ${id}`, field(m, "region"));
  check(tier >= 1 && tier <= 10, `怪物 tier 1-10: ${id}`, `tier ${tier}`);
  check(
    Array.isArray(allFields(m, "itemId")) && allFields(m, "itemId").length > 0,
    `怪物有掉落: ${id}`
  );
  for (const drop of allFields(m, "itemId")) {
    check(itemIds.has(drop), `怪物掉落物品存在: ${id} -> ${drop}`);
  }
  const pet = field(m, "petDropId");
  if (pet) check(["pet_ink_fox", "pet_jade_tortoise", "pet_thunder_hawk", "pet_qilin"].includes(pet), `怪物灵宠掉落存在: ${id} -> ${pet}`);
  if (OLD_MONSTERS[id]) {
    const want = OLD_MONSTERS[id];
    const got = [mhp, matk, mdef, cult, stone];
    check(
      JSON.stringify(got) === JSON.stringify(want),
      `旧怪数值（2026-12-08 数值重排后）: ${id}`,
      `期望 ${want} 实得 ${got}`
    );
  }
  // 模拟表对齐：单场修为 ≤ 扫荡上限 4000；同 tier 最优怪挂机倍率 ≤ 5× 打坐 B
  check(cult <= 4000, `怪物单场修为 ≤ 扫荡上限 4000: ${id}`, `${cult}`);
  perTierTop[tier] = Math.max(perTierTop[tier] ?? 0, cult);
  // 击杀校验：tier 中段玩家裸攻（stage attackBonus × 1.2）12 回合内可杀
  const mid = tierMidIdx(tier);
  const effAtk = atk[mid] * 1.2;
  const dmgPerRound = Math.max(4, effAtk - mdef);
  const rounds = Math.ceil(mhp / dmgPerRound);
  check(rounds <= 12, `12 回合内可击杀（裸攻估算）: ${id}`, `${rounds} 回合（tier 中段裸攻 ${Math.round(effAtk)}）`);
  // 生存校验：怪物 12 回合总伤 < 玩家 tier 中段血量（第 7 步防御公式：max(怪攻×10%, 怪攻-防×0.72)）
  const monDmg = Math.max(2, Math.max(matk * 0.1, matk - def[mid] * 0.72));
  check(monDmg * 12 < hp[mid], `怪物 12 回合打不死人: ${id}`, `每回合 ${Math.round(monDmg)} vs 血量 ${hp[mid]}`);
}
for (const [tier, top] of Object.entries(perTierTop)) {
  const mult = top / 4 / qiPerSecB(Number(tier));
  check(mult <= 5.0, `tier ${tier} 最优怪挂机倍率 ≤ 5× 打坐 B`, `${mult.toFixed(2)}×（${top}/场）`);
}
const tierCounts = {};
for (const m of mons) tierCounts[field(m, "recommendedTier")] = (tierCounts[field(m, "recommendedTier")] ?? 0) + 1;
console.log(`  INFO  各 tier 怪物数: ${JSON.stringify(tierCounts)}（表格导入后：1 阶 17、2 阶 16、3 阶 10、4 阶 9、5–6 阶 6、7–10 阶 5）`);
const EXPECTED_TIER_COUNTS = { 1: 17, 2: 16, 3: 10, 4: 9, 5: 6, 6: 6, 7: 5, 8: 5, 9: 5, 10: 5 };
for (let t = 1; t <= 10; t++) {
  check(tierCounts[t] === EXPECTED_TIER_COUNTS[t], `tier ${t} 怪物 ${EXPECTED_TIER_COUNTS[t]} 只`, `实得 ${tierCounts[t] ?? 0}`);
}
// 妖兽境界标签（2026-12-07）：每档内按（修为，血量，攻击）排出的实力顺位，阶段须单调不降；
// 标签境界字须与档位对应；每档至少一只大圆满，且修为最高的怪必须是大圆满。
// 注：2026-12-08 起血量/攻击/防御三项亦按阶段单调（数值已按顺位重排，见下条规则；
// 坦克/脆皮的跨属性差异不再跨阶段存在）。
// 顺位相同的怪（数值全等）按阶段降序排，避免同数值怪因录入顺序误报。
const STAGE_ORDER = ["初期", "中期", "后期", "大圆满"];
const TIER_REALM_WORD = { 1: "炼气", 2: "筑基", 3: "金丹", 4: "元婴", 5: "化神", 6: "炼虚", 7: "合体", 8: "大乘", 9: "渡劫", 10: "真仙" };
const stageIdxOf = (label) => STAGE_ORDER.findIndex((s) => label.includes(s));
const monsByTier = {};
for (const m of mons) {
  const t = field(m, "recommendedTier");
  (monsByTier[t] ??= []).push(m);
}
for (const [tierStr, list] of Object.entries(monsByTier)) {
  const tier = Number(tierStr);
  const ranked = [...list].sort(
    (a, b) =>
      field(b, "cultivationReward") - field(a, "cultivationReward") ||
      field(b, "hp") - field(a, "hp") ||
      field(b, "attack") - field(a, "attack") ||
      stageIdxOf(field(b, "realmLabel")) - stageIdxOf(field(a, "realmLabel"))
  );
  let lastStage = STAGE_ORDER.length - 1;
  for (const m of ranked) {
    const label = field(m, "realmLabel");
    const si = stageIdxOf(label);
    check(si >= 0, `怪物标签含阶段字: ${field(m, "id")}`, label);
    check(
      si <= lastStage,
      `tier ${tier} 阶段随实力单调不降: ${field(m, "id")} ${label}`,
      `阶段 ${STAGE_ORDER[si]} 出现在更强的怪之后`
    );
    lastStage = Math.min(lastStage, si);
    check(
      label.includes(TIER_REALM_WORD[tier]),
      `怪物标签境界字与档位对应: ${field(m, "id")}`,
      `${label}（tier ${tier} 应为${TIER_REALM_WORD[tier]}）`
    );
  }
  check(
    ranked.some((m) => field(m, "realmLabel").includes("大圆满")),
    `tier ${tier} 至少一只大圆满`,
    ""
  );
  check(
    field(ranked[0], "realmLabel").includes("大圆满"),
    `tier ${tier} 修为最高的怪是大圆满: ${field(ranked[0], "id")}`,
    field(ranked[0], "realmLabel")
  );
}

// 妖兽数值单调（2026-12-08，用户纠正：同档内按 初期 → 中期 → 后期 → 大圆满 从低到高）：
// 档内按（阶段，修为奖励，血量，攻击）升序排实力顺位，血量/攻击/防御三项沿顺位单调不降，
// 且跨阶段时严格高于低阶段。数值来源：同档内三项数值各自按顺位重排（档内数值集合不变，
// 仅 13 处因阶段边界重值 +1）；同日又压了 6–10 档顶段血量（20 只）以恢复跨档击杀，
// 顶段数值集合随之压缩，但顺位与单调不变；修为奖励/灵石/掉落一律未动。
for (const [tierStr, list] of Object.entries(monsByTier)) {
  const tier = Number(tierStr);
  const rankedByStat = [...list].sort(
    (a, b) =>
      stageIdxOf(field(a, "realmLabel")) - stageIdxOf(field(b, "realmLabel")) ||
      field(a, "cultivationReward") - field(b, "cultivationReward") ||
      field(a, "hp") - field(b, "hp") ||
      field(a, "attack") - field(b, "attack")
  );
  for (const stat of ["hp", "attack", "defense"]) {
    for (let i = 1; i < rankedByStat.length; i++) {
      const prev = field(rankedByStat[i - 1], stat);
      const cur = field(rankedByStat[i], stat);
      const boundary =
        stageIdxOf(field(rankedByStat[i], "realmLabel")) >
        stageIdxOf(field(rankedByStat[i - 1], "realmLabel"));
      check(
        boundary ? cur > prev : cur >= prev,
        `tier ${tier} ${stat} 随阶段单调${boundary ? "（跨阶段严格高于）" : ""}: ${field(rankedByStat[i - 1], "id")} ${prev} → ${field(rankedByStat[i], "id")} ${cur}`,
        boundary ? "高阶段数值不高于低阶段" : "同阶段内数值倒挂"
      );
    }
  }
}
// 第 8 步：12 只新怪奖励贴着同 tier 旧最优怪（不超顶、偏差 ≤20%），加怪只给选择多样性、不加收入。
const OLD_TIER_TOP = { 5: 1300, 6: 1780, 7: 1980, 8: 2200, 9: 2380, 10: 2620 };
const NEW_MONSTERS = [
  "mon_white_tiger_heir", "mon_vermilion_bird_heir",
  "mon_black_tortoise_heir", "mon_starfall_behemoth",
  "mon_nine_tail_fox", "mon_nether_bone_dragon",
  "mon_frost_abyss_dragon", "mon_twin_flood_dragon",
  "mon_tribulation_thunder_beast", "mon_three_head_flood_dragon",
  "mon_true_dragon_cub", "mon_auspicious_qilin",
];
check(NEW_MONSTERS.length === 12, "第 8 步新怪 12 只", `实得 ${NEW_MONSTERS.length}`);
for (const id of NEW_MONSTERS) {
  const m = mons.find((x) => field(x, "id") === id);
  check(!!m, `新怪在表内: ${id}`);
  if (!m) continue;
  const tier = field(m, "recommendedTier");
  const cult = field(m, "cultivationReward");
  const top = OLD_TIER_TOP[tier];
  check(
    cult <= top && cult >= top * 0.8,
    `新怪奖励贴着同 tier 旧最优（偏差 ≤20%、不超顶）: ${id}`,
    `tier ${tier} 修为 ${cult} vs 旧最优 ${top}（偏差 ${(((cult - top) / top) * 100).toFixed(1)}%）`
  );
  check(perTierTop[tier] === top, `tier ${tier} 最优怪仍是旧怪（新怪未抬高收入天花板）`, `最优 ${perTierTop[tier]}`);
}

// ---------- 2. 奇遇 ----------
console.log("\n[奇遇]");
const encSec = section("LOCAL_ENCOUNTERS");
const encs = entriesOf(encSec);
check(encs.length === 82, "奇遇总数 82 条", `实得 ${encs.length}`);
const encTitles = new Set();
let onceCount = 0;
const poolByBand = { 炼气: 0, 筑基: 0, 金丹: 0, 元婴: 0, 化神: 0 };
for (const e of encs) {
  const title = field(e, "title");
  const region = field(e, "region");
  const minRealm = field(e, "minRealmIndex") ?? 0;
  check(!encTitles.has(title), `奇遇标题无重复: ${title}`);
  encTitles.add(title);
  check(REGIONS.includes(region), `奇遇区域合法: ${title}`, region);
  check(minRealm >= 0 && minRealm <= 51, `奇遇 minRealmIndex 合法: ${title}`, `${minRealm}`);
  if (field(e, "once") === true) onceCount++;
  const band = minRealm < 10 ? "炼气" : minRealm < 20 ? "筑基" : minRealm < 24 ? "金丹" : minRealm < 28 ? "元婴" : "化神";
  poolByBand[band]++;
  // 每个奇遇 3 个选项，字段完整
  const labels = allFields(e, "label");
  check(labels.length === 3, `奇遇 3 个选项: ${title}`, `实得 ${labels.length}`);
  for (const fname of ["cultivationDelta", "spiritStonesDelta", "hpDelta", "insightDelta", "karmaDelta", "rewardType"]) {
    check(allFields(e, fname).length === 3, `奇遇选项字段完整 ${fname}: ${title}`);
  }
  // 奖励名必须能在物品表按名匹配（否则结算会落到默认物品）；
  // "道友契机"是 affinity 选项的既定标记（原有 6 条亦如此），结算时忽略 rewardName，不查物品表。
  for (const rn of allFields(e, "rewardName")) {
    check(itemNames.has(rn) || rn === "道友契机", `奇遇奖励物品存在: ${title} -> ${rn}`);
  }
  // 奖励量级（第 7 步）：cultivationDelta 不再是固定修为，而是换算成“自身打坐秒数”的输入
  // （结算：秒数在 40–3200 输入区间内插值到 15–45 秒打坐等值，90 秒一触发约合 0.17–0.5 倍打坐速率）；
  // 此处只校验输入落在既有数据范围 40–3200 内。
  const deltas = allFields(e, "cultivationDelta");
  check(
    deltas.every((v) => Math.abs(v) >= 40 && Math.abs(v) <= 3200),
    `奇遇修为输入在 40–3200（15–45 秒打坐等值）: ${title}`,
    `范围 ${Math.min(...deltas)}–${Math.max(...deltas)}`
  );
}
check(onceCount === 21, "一次性奇遇 21 条", `实得 ${onceCount}`);
console.log(`  INFO  奇遇境界分池: ${JSON.stringify(poolByBand)}`);

// ---------- 3. 主线 ----------
console.log("\n[主线]");
const mainSec = section("MAIN_STORY_NODES");
const nodes = entriesOf(mainSec);
check(nodes.length === 28, "主线节点 28 个", `实得 ${nodes.length}`);
const nodeIds = new Set();
let totalCult = 0;
let totalStones = 0;
let prevMinRealm = -1;
nodes.forEach((n, i) => {
  const id = field(n, "id");
  const order = field(n, "order");
  const minRealm = field(n, "minRealmIndex");
  check(!nodeIds.has(id), `主线 id 无重复: ${id}`);
  nodeIds.add(id);
  check(order === i + 1, `主线 order 连续: ${id}`, `order ${order} 应为 ${i + 1}`);
  check(minRealm >= prevMinRealm, `主线境界门槛单调不减: ${id}`, `${prevMinRealm} -> ${minRealm}`);
  prevMinRealm = minRealm;
  check(minRealm >= 0 && minRealm <= 51, `主线 minRealmIndex 合法: ${id}`, `${minRealm}`);
  // 第 7 步：主线修为 = 目标阶 required × rewardCultivationPct（节点 1–2 为 5%，其余 18%）；
  // 单节点恢复到 15%–25% 区间（第 6 步的临时放宽作废）。
  // 第 8 步：真仙段 5 节点同为 18%，全线合计必然突破旧的 <2% 上限（新合计约 1.36 亿 ≈ 8.1%）：
  // 这是单节点 18% 规则在真仙单阶（1.39 亿）上的数学必然，不是放水；合计检查改为 <10%，单节点仍守 15%–25%。
  const pct = field(n, "rewardCultivationPct");
  const rs = field(n, "rewardStones");
  const rc = Math.round(req[minRealm] * pct);
  totalCult += rc;
  totalStones += rs;
  check(pct <= 0.25, `主线奖励不超目标阶段需求 25%: ${id}`, `${(pct * 100).toFixed(0)}%`);
  if (order >= 3) {
    check(pct >= 0.15, `主线奖励不低于目标阶段需求 15%: ${id}`, `${(pct * 100).toFixed(0)}%`);
  }
  const rn = field(n, "rewardName");
  if (rn) check(itemNames.has(rn), `主线奖励物品存在: ${id} -> ${rn}`);
  check(typeof field(n, "objective") === "string" && field(n, "objective").length > 0, `主线有目标: ${id}`);
});
check(field(nodes[1], "requiresSect") === true, "主线节点 2（拜入山门）需宗门");
check(nodes.filter((n) => field(n, "requiresSect") === true).length === 1, "仅拜师节点要求宗门");
const totalReq = req.reduce((a, b) => a + b, 0); // 通关总需求（第 6 步新曲线：1,682,179,739）
check(totalCult < totalReq * 0.1, "主线修为总和 < 通关总需求 10%（第 8 步：真仙段 18% 规则的数学必然，旧 <2% 已作废）", `合计 ${totalCult}（占比 ${(totalCult / totalReq * 100).toFixed(2)}%）`);
check(totalCult > totalReq * 0.05, "主线修为总和 > 通关总需求 5%", `合计 ${totalCult}（占比 ${(totalCult / totalReq * 100).toFixed(2)}%）`);
console.log(`  INFO  主线奖励合计: 修为 ${totalCult} / 灵石 ${totalStones}`);
// 第 8 步：最终节点 main_018 携带三结局分支（飞升 / 留守 / 轮回），其余节点无分支。
const finalNode = nodes[nodes.length - 1];
check(field(finalNode, "id") === "main_018", "最终节点为 main_018（飞升抉择）", field(finalNode, "id"));
// 在主线表内定位最终节点（全仓 indexOf 会先命中表头注释里的 main_018）。
const finalText = mainSec.slice(mainSec.indexOf('id: "main_018"'));
const choiceIds = [...finalText.matchAll(/id:\s*"(ending_[a-z]+)"/g)].map((m) => m[1]);
check(
  JSON.stringify(choiceIds) === JSON.stringify(["ending_ascend", "ending_remain", "ending_reincarnate"]),
  "最终节点三结局分支（飞升 / 留守 / 轮回）",
  choiceIds.join(", ")
);
const endingTitles = [...finalText.matchAll(/endingTitle:\s*"([^"]+)"/g)].map((m) => m[1]);
check(
  JSON.stringify(endingTitles) === JSON.stringify(["飞升上仙", "人间守道者", "轮回问道者"]),
  "三结局各有不同称号",
  endingTitles.join(" / ")
);
for (const [cid, stones, insight] of [["ending_ascend", 50000, 100], ["ending_remain", 30000, 80], ["ending_reincarnate", 20000, 120]]) {
  const seg = finalText.slice(finalText.indexOf(cid));
  const rs = Number(seg.match(/rewardStones:\s*(\d+)/)?.[1]);
  const ri = Number(seg.match(/rewardInsight:\s*(\d+)/)?.[1]);
  check(rs === stones && ri === insight, `结局奖励有区别: ${cid}`, `灵石 ${rs} / 悟性 ${ri}`);
}
const branchCount = (mainSec.match(/choices:\s*\[/g) ?? []).length;
check(branchCount === 1, "仅最终节点携带 choices 分支（主线表内）", `实得 ${branchCount} 处`);

// ---------- 4. 丹药比例 / 秘境秒数（第 7 步） ----------
console.log("\n[丹药 / 秘境缩放]");
const pillPcts = [...src.matchAll(/cultivationPct:\s*([\d.]+)/g)].map((m) => Number(m[1]));
// 7–9 品丹导入后：21 味表格丹带 cultivationPct（19 味旧表 + 九转紫金丹/九转金丹）+ 4 味保留旧丹 = 25 味。
check(pillPcts.length === 25, "丹药 cultivationPct 共 25 味", `实得 ${pillPcts.length}`);
for (const p of pillPcts) {
  check(p >= 0.03 && p <= 0.35, `丹药比例在 3%–35%: ${p}`, `聚气丹 5% / 九转丹 35%`);
}
const secretSecs = [...src.matchAll(/rewardCultivationSeconds:\s*(\d+)/g)].map((m) => Number(m[1]));
check(secretSecs.length === 5, "秘境 rewardCultivationSeconds 共 5 处", `实得 ${secretSecs.length}`);
for (const v of secretSecs) {
  check(v >= 60 && v <= 600, `秘境打坐等值秒数在 60–600 秒: ${v}`);
}
check(
  JSON.stringify(secretSecs) === JSON.stringify([120, 150, 180, 240, 300]),
  "秘境秒数按 tier 递增 120/150/180/240/300",
  secretSecs.join("/")
);


// ---------- 4b. 余下 5 颗丹（2026-12-08 导入；DY028/DY037/DY038/DY047/DY048） ----------
console.log("\n[余下 5 颗丹]");
const FIVE_PILLS = {
  pill_shenxing: { name: "神行丹", rarity: "凡品", price: 35, toxicity: 6 },
  pill_bigu: { name: "辟谷丹", rarity: "凡品", price: 10, toxicity: 2 },
  pill_duanchang: { name: "断肠丹", rarity: "凡品", price: 60, toxicity: 0 },
  pill_huagong: { name: "化功散", rarity: "灵品", price: 400, toxicity: 0 },
  pill_dingyan: { name: "定颜丹", rarity: "灵品", price: 1000, toxicity: 5 },
};
const FIVE_PILL_EXTRAS = {
  pill_shenxing: ["combatBuff", "dodgePct"],
  pill_duanchang: ["poisonKind", "poisonDotPct"],
  pill_huagong: ["poisonKind"],
  pill_dingyan: ["faceFreeze", "lifetimeLimit"],
};
for (const [id, want] of Object.entries(FIVE_PILLS)) {
  const m = itemSec.match(new RegExp(`${id}:\\s*\\{([\\s\\S]*?)\\n  \\},`));
  check(!!m, `丹药存在: ${want.name}`, id);
  if (!m) continue;
  const blk = m[1];
  check(field(blk, "name") === want.name, `丹药名: ${id}`, field(blk, "name"));
  check(field(blk, "rarity") === want.rarity, `丹药品级: ${want.name}`, field(blk, "rarity"));
  check(field(blk, "price") === want.price, `丹药坊市价（表格原文）: ${want.name}`, `${field(blk, "price")}`);
  check(field(blk, "toxicity") === want.toxicity, `丹药丹毒（表格原文）: ${want.name}`, `${field(blk, "toxicity")}`);
  check(field(blk, "category") === "pill", `丹药分类 pill: ${want.name}`);
  for (const key of FIVE_PILL_EXTRAS[id] ?? []) {
    check(blk.includes(key), `丹药带 ${key} 字段: ${want.name}`, id);
  }
  check(!/cultivationPct/.test(blk), `不带 cultivationPct（25 味计数不变）: ${want.name}`, id);
}
check(field(itemSec.match(/pill_duanchang:\s*\{([\s\S]*?)\n  \},/)[1], "poisonDotPct") === 5, "断肠丹每回合 5% 最大气血", "poisonDotPct 5");
const FIVE_MATS = ["herb_shenxingcao", "herb_gulingcao", "herb_duanchangcao", "core_dunang", "herb_huagongcao", "herb_fuxinhua", "herb_dingyanhua"];
for (const id of FIVE_MATS) check(itemIds.has(id), `材料存在: ${id}`);
const recipeSec = section("ALCHEMY_RECIPES");
const recipes = entriesOf(recipeSec);
const FIVE_RECIPES = {
  recipe_pill_shenxing: { pillId: "pill_shenxing", rate: 80 },
  recipe_pill_bigu: { pillId: "pill_bigu", rate: 90 },
  recipe_pill_duanchang: { pillId: "pill_duanchang", rate: 70 },
  recipe_pill_huagong: { pillId: "pill_huagong", rate: 60 },
  recipe_pill_dingyan: { pillId: "pill_dingyan", rate: 60 },
};
for (const [rid, want] of Object.entries(FIVE_RECIPES)) {
  const r = recipes.find((e) => field(e, "id") === rid);
  check(!!r, `丹方存在: ${rid}`);
  if (!r) continue;
  check(field(r, "pillId") === want.pillId, `丹方指向: ${rid}`, field(r, "pillId"));
  check(field(r, "baseSuccessRate") === want.rate, `丹方成功率（表格原文）: ${rid}`, `${field(r, "baseSuccessRate")}`);
  check(field(r, "spiritStoneCost") === 8, `丹方灵石成本 8（1–2 品规律）: ${rid}`);
  const ings = [...r.matchAll(/itemId:\s*"([^"]+)"/g)].map((m) => m[1]);
  check(ings.length > 0, `丹方有材料: ${rid}`, ings.join(" + "));
  for (const ing of ings) check(itemIds.has(ing), `丹方材料在物品表内: ${rid} → ${ing}`);
}
// 毒囊掉落：碧毒蛇 / 毒瘴蟾（炼气可刷，断肠丹材料线）
for (const monId of ["mon_ys004", "mon_ys005"]) {
  const m = mons.find((e) => field(e, "id") === monId);
  check(!!m && m.includes('"core_dunang"'), `毒囊掉落: ${monId}`);
}

// ---------- 4b. 灵草年份与等级（小说标准，2026-12-08） ----------
// 表格品阶 1–6 品对应 1–6 级；7–9 品丹主药按丹方品阶（造化果 9、金髓芝 7、渡厄花 7）；
// 年份：表格“年份/规格”≤50 年→十年、100 年→百年，名字/描述带年份的以名字为准（千年灵芝/万年玄玉芝/千年山参）。
console.log("\n[灵草年份与等级]");
const HERB_YEARS = ["十年", "百年", "千年", "万年", "十万年"];
const herbBlocks = [...itemSec.matchAll(/  (\w+): \{\s*\n([\s\S]*?)\n  \},/g)].map((m) => m[2]);
const herbEntries = herbBlocks.filter((b) => field(b, "category") === "herb");
check(herbEntries.length === 64, "灵草总数 64 味", `实得 ${herbEntries.length}`);
const HERB_LEVEL_OVERRIDE = { herb_zaohuaguo: 9, herb_jinsuizhi: 7, herb_duehua: 7 };
for (const h of herbEntries) {
  const id = field(h, "id");
  const nm = field(h, "name");
  check(HERB_YEARS.includes(field(h, "herbYears")), `灵草年份五档之一: ${nm}`, `${field(h, "herbYears")}`);
  const lv = field(h, "herbLevel");
  check(Number.isInteger(lv) && lv >= 1 && lv <= 9, `灵草等级 1–9: ${nm}`, `${lv}`);
  if (id in HERB_LEVEL_OVERRIDE) {
    check(lv === HERB_LEVEL_OVERRIDE[id], `7–9 品丹主药按丹方品阶: ${nm}`, `${lv}`);
  }
}


// ---------- 5. 灵宝 / 法装 / 地点（表格导入） ----------
console.log("\n[灵宝 / 法装 / 地点]");
const trSec = section("SPIRIT_TREASURES_CATALOG");
const treasures = entriesOf(trSec);
check(treasures.length === 54, "灵宝总数 54 件（原 48 + FB049–FB054 新法宝 6 件；法装 7 件在法装表，不计入）", `实得 ${treasures.length}`);
const trIds = new Set();
const trNames = new Set();
const VALID_RARITY = ["凡品", "灵品", "宝品", "地品", "天品", "仙品"];
const VALID_TIERS = ["法器", "灵器", "法宝", "灵宝", "仙器", "神器", "圣器", "道器"];
const TIER_BY_RARITY = { "凡品": "法器", "灵品": "灵器", "宝品": "法宝", "地品": "灵宝", "天品": "仙器", "仙品": "仙器" };
for (const t of treasures) {
  const id = field(t, "id");
  const nm = field(t, "name");
  check(!trIds.has(id), `灵宝 id 无重复: ${id}`);
  check(!trNames.has(nm), `灵宝名无重复: ${nm}`);
  trIds.add(id); trNames.add(nm);
  check(VALID_RARITY.includes(field(t, "rarity")), `灵宝品级合法: ${nm}`, field(t, "rarity"));
  check(VALID_TIERS.includes(field(t, "tier")), `灵宝器阶合法: ${nm}`, field(t, "tier"));
  // FB049–FB054：神器/圣器/道器一律仙品（6 档已满），器阶以 tier 字段区分，故仙品允许多个器阶。
  const tierOk =
    field(t, "rarity") === "仙品"
      ? ["仙器", "神器", "圣器", "道器"].includes(field(t, "tier"))
      : field(t, "tier") === TIER_BY_RARITY[field(t, "rarity")];
  check(tierOk, `灵宝器阶与品级对应: ${nm}`, `${field(t, "tier")} / ${field(t, "rarity")}`);
  check(["攻伐", "护道", "聚灵", "气运"].includes(field(t, "category")), `灵宝分类合法: ${nm}`, field(t, "category"));
}
// 抽奖权重须覆盖全部灵宝（否则新灵宝永远抽不到）
const gachaSec = src.slice(src.indexOf("export const TREASURE_GACHA_WEIGHTS"), src.indexOf("export const SPIRIT_PETS_CATALOG"));
const gachaIds = new Set([...gachaSec.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]));
check(gachaIds.size === treasures.length, "抽奖权重覆盖全部灵宝", `权重 ${gachaIds.size} / 灵宝 ${treasures.length}`);
for (const id of trIds) check(gachaIds.has(id), `灵宝在抽奖池内: ${id}`);
const gearSec = section("DHARMA_GEAR_CATALOG");
const gears = entriesOf(gearSec);
check(gears.length === 23, "法装总数 23 件（原 16 + 表格 7）", `实得 ${gears.length}`);
const gearIds = new Set();
for (const g of gears) {
  const id = field(g, "id");
  check(!gearIds.has(id), `法装 id 无重复: ${id}`);
  gearIds.add(id);
  check(["robe", "boots", "pendant", "crown"].includes(field(g, "slot")), `法装槽位合法: ${id}`, field(g, "slot"));
  check(VALID_RARITY.includes(field(g, "rarity")), `法装品级合法: ${id}`, field(g, "rarity"));
  check(VALID_TIERS.includes(field(g, "tier")), `法装器阶合法: ${id}`, field(g, "tier"));
  check(field(g, "tier") === TIER_BY_RARITY[field(g, "rarity")], `法装器阶与品级对应: ${id}`, `${field(g, "tier")} / ${field(g, "rarity")}`);
  check(typeof field(g, "price") === "number" && field(g, "price") > 0, `法装有售价: ${id}`);
}
const plSec = section("PLACES_CATALOG");
const places = entriesOf(plSec);
check(places.length === 64, "地点总数 64 处", `实得 ${places.length}`);
const plIds = new Set();
const plNames = new Set();
for (const pl of places) {
  const id = field(pl, "id");
  const nm = field(pl, "name");
  check(!plIds.has(id), `地点 id 无重复: ${id}`);
  check(!plNames.has(nm), `地点名无重复: ${nm}`);
  plIds.add(id); plNames.add(nm);
  check(REGIONS.includes(field(pl, "region")), `地点区域合法: ${nm}`, field(pl, "region"));
  const mi = field(pl, "minRealmIndex");
  check(mi >= 0 && mi <= 51, `地点 minRealmIndex 合法: ${nm}`, `${mi}`);
  check(typeof field(pl, "auraRate") === "number" && field(pl, "auraRate") > 0, `地点灵气倍率为正: ${nm}`);
}

// ---------- 6. 配方材料可获得性（2026-12-08 审计 2-中-3 / 3-H1 根因 D） ----------
// 口径：每张配方的每种材料必须至少有一个来源。来源包括：
//   药圃 HERB_GARDENS_CATALOG.herbs、怪物掉落 MONSTERS_CATALOG.dropItems、
//   遗址药圃 ANCIENT_RUINS_CATALOG.herbPool、秘境掉落池 SECRET_REALMS_CATALOG.dropPool、
//   奇遇奖励 LOCAL_ENCOUNTERS.rewardName（按名映射到物品 id，"道友契机"不是物品，跳过）、
//   主线奖励 MAIN_STORY_NODES.rewardName（按名映射）、
//   坊市 MARKET_ITEM_IDS（清单在 src/components/AlchemyForgePanel.tsx 的 marketItemIds，
//   此处为镜像——该文件不归本脚本解析，增减须同步）、
//   炼丹产物 ALCHEMY_RECIPES.pillId（某丹方的产物可作另一丹方的材料）。
// 注意：只校验“有无来源”，不校验掉率/权重/境界门槛是否与表格一致；
// 境界门槛由各来源自身的 minRealmIndex / 怪物 recommendedTier 保证。
console.log("\n[配方材料可获得性]");
const itemNameToId = new Map(
  [...itemSec.matchAll(/id:\s*"([^"]+)",\s*\n\s*name:\s*"([^"]+)"/g)].map((m) => [m[2], m[1]])
);
const sourceIds = new Set();
// 药圃
const gardenSec = section("HERB_GARDENS_CATALOG");
for (const gid of allFields(gardenSec, "itemId")) {
  check(itemIds.has(gid), `药圃条目物品存在: ${gid}`);
  sourceIds.add(gid);
}
// 怪物掉落（掉落存在性已在第 1 节逐条校验，此处只收来源）
for (const did of allFields(monSec, "itemId")) sourceIds.add(did);
// 遗址药圃
const ruinSec = section("ANCIENT_RUINS_CATALOG");
for (const pool of [...ruinSec.matchAll(/herbPool:\s*\[([^\]]*)\]/g)]) {
  for (const hid of [...pool[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])) {
    check(itemIds.has(hid), `遗址药圃物品存在: ${hid}`);
    sourceIds.add(hid);
  }
}
// 秘境掉落池
const secretSec = section("SECRET_REALMS_CATALOG");
for (const did of allFields(secretSec, "itemId")) {
  check(itemIds.has(did), `秘境掉落物品存在: ${did}`);
  sourceIds.add(did);
}
// 奇遇 / 主线奖励（按名映射）
for (const rn of allFields(encSec, "rewardName")) {
  if (rn === "道友契机") continue;
  const rid = itemNameToId.get(rn);
  check(!!rid, `奇遇奖励名可映射到物品: ${rn}`);
  if (rid) sourceIds.add(rid);
}
for (const rn of allFields(mainSec, "rewardName")) {
  const rid = itemNameToId.get(rn);
  check(!!rid, `主线奖励名可映射到物品: ${rn}`);
  if (rid) sourceIds.add(rid);
}
// 坊市（镜像 AlchemyForgePanel.tsx marketItemIds）
const MARKET_ITEM_IDS = [
  "herb_dewgrass", "herb_blood_ginseng", "herb_purple_flower", "herb_azure_vine",
  "herb_frost_orchid", "herb_sun_fruit", "herb_lingzhi", "herb_ghost_lotus",
  "ore_black_iron", "ore_star_sand", "ore_meteor_iron", "core_beast", "gift_tea",
];
for (const mid of MARKET_ITEM_IDS) {
  check(itemIds.has(mid), `坊市物品存在: ${mid}`);
  sourceIds.add(mid);
}
// 炼丹产物
for (const pid of allFields(recipeSec, "pillId")) sourceIds.add(pid);
// 每张配方的每种材料
for (const r of recipes) {
  const rid = field(r, "id");
  const ings = allFields(r, "itemId");
  check(ings.length > 0, `丹方有材料: ${rid}`);
  for (const ing of ings) {
    check(sourceIds.has(ing), `配方材料有来源: ${rid} -> ${ing}`);
  }
}
// 龙涎（herb_longxian）不得只剩主线一份来源：药圃 / 怪物掉落 / 秘境掉落至少两处
const longxianKinds = [
  gardenSec.includes('"herb_longxian"'),
  monSec.includes('"herb_longxian"'),
  secretSec.includes('"herb_longxian"'),
].filter(Boolean).length;
check(longxianKinds >= 2, "龙涎至少两处可重复来源（药圃/怪物/秘境）", `${longxianKinds} 处`);

// ---------- 汇总 ----------
console.log(`\n共 ${checks} 项检查，${failures} 项失败。`);
if (failures > 0) {
  console.log("RESULT: FAIL");
  process.exit(1);
}
console.log("RESULT: PASS");
