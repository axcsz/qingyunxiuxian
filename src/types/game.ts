export type ThemeMode = "light" | "dark";

export type RaceId = "human" | "demon_beast" | "fiend";

export interface RaceDef {
  id: RaceId;
  name: string;
  tagline: string;
  description: string;
  qiBonusPct: number;
  attackBonusPct: number;
  hpBonusPct: number;
  lifespanBonus: number;
  alchemyBonus: number;
  insightBonus: number;
  tribulationBonus: number;
  stoneBonusPct: number;
  petAttackBonusPct: number;
}

export type CultivationPathId = "sword" | "zither" | "array" | "talisman" | "alchemy" | "body";

export interface CultivationPathDef {
  id: CultivationPathId;
  name: string;
  title: string;
  description: string;
  artifactName: string;
  artifactType: ArtifactState["type"];
  attackBonusPct: number;
  defenseBonusPct: number;
  hpBonusPct: number;
  qiBonusPct: number;
  critBonusPct: number;
  alchemyBonus: number;
  pillEffectBonusPct: number;
  tribulationBonus: number;
  affinityBonusPct: number;
  caveArrayMult: number;
  stoneBonusPct: number;
  insightBonus: number;
  lifespanBonus: number;
}

export type SpiritRootRarity = "凡品" | "灵品" | "宝品" | "地品" | "天品" | "仙品";

export interface SpiritRoot {
  id: string;
  name: string;
  rarity: SpiritRootRarity;
  elements: string[];
  qiMultiplier: number;
  tribulationBonus: number;
  insightBonus: number;
  description: string;
}

export interface RealmStage {
  index: number;
  major: string;
  minor: string;
  tier: number;
  requiredCultivation: number;
  lifespanGain: number;
  maxHpBonus: number;
  attackBonus: number;
  defenseBonus: number;
  baseTribulationRate: number;
  isMajorBreakthrough: boolean;
  thunderCount: 0 | 3 | 6 | 9;
}

export type ItemCategory = "herb" | "ore" | "pill" | "gift" | "core";

export interface CombatBuffDef {
  attackPct?: number;
  defensePct?: number;
  critPct?: number;
  critDamagePct?: number;
  /** 闪避百分比（神行丹 +5）：战斗中闪避妖兽反扑的概率。 */
  dodgePct?: number;
  insightPct?: number;
  /** 增益持续毫秒（写在丹药上）；玩家身上的生效实例另存 expiresAt。 */
  durationMs: number;
  label: string;
  /** 到期后转入的虚弱（攻击减益 + 持续毫秒），虚弱本身不再带 weakness。 */
  weakness?: { attackPct: number; durationMs: number };
  /** 到期时按当前气血百分比扣血（如疯魔丹 50 即减半，最低剩 10）。 */
  hpLossOnEndPct?: number;
}

/** 丹药品质：下/中/上/极品。炼成时掷出（见 pillQuality.ts），行囊按品质分开存放。 */
export type PillQuality = "下品" | "中品" | "上品" | "极品";

/** 灵草年份（小说标准）：十年/百年/千年/万年/十万年，年份越久药力越强。 */
export type HerbYears = "十年" | "百年" | "千年" | "万年" | "十万年";

export interface GameItem {
  id: string;
  name: string;
  category: ItemCategory;
  rarity: SpiritRootRarity;
  /** 丹药显式品阶 1–9（不填时由 rarity 映射：凡=1…仙=6；7–9 品丹须填，如 DY053–056）。 */
  grade?: number;
  /** 灵草年份（小说标准）：十年/百年/千年/万年/十万年；仅灵草填。 */
  herbYears?: HerbYears;
  /** 灵草等级 1–9 级（1 级=炼气……9 级=渡劫）；表格品阶 1–6 品对应 1–6 级，7–9 品丹主药按丹方品阶（如造化果 9 级）。 */
  herbLevel?: number;
  description: string;
  effectText: string;
  sourceHint?: string;
  cultivationGain?: number;
  /** 第 7 步：丹药修为 = 当前阶 required × cultivationPct（旧固定 cultivationGain 不再用于结算，仅作参考）。 */
  cultivationPct?: number;
  hpRestore?: number;
  /** 表格导入：按最大气血百分比回复（如回春丹 30%），与固定 hpRestore 相加后结算。 */
  hpRestorePct?: number;
  tribulationBoost?: number;
  tribulationTier?: number;
  affinityBoost?: number;
  insightBoost?: number;
  lifespanBoost?: number;
  /** 丹毒变化值（正加负减）：表格丹按丹毒·中品基准，解毒类为负值；服丹后计入 PlayerState.pillToxicity。 */
  toxicity?: number;
  /** 终身服用上限（颗）：达上限后拒绝服用、不消耗。 */
  lifetimeLimit?: number;
  /** 造化类丹药：服用时从四项随机效果池里取几项不同效果（造化丹 1，玄天造化丹 2）。 */
  creationRolls?: number;
  /** 洗髓丹：灵根升一档（凡→灵→宝→地→天→仙）。 */
  rootTierUp?: boolean;
  /** 化形丹：出战灵宠 level +1。 */
  petLevelUp?: boolean;
  /** 九转还魂丹：仅寿元耗尽时可服，复活并延寿。 */
  revivePill?: boolean;
  /** 战斗/悟性临时增益（单槽，服用新丹替换旧增益）。 */
  combatBuff?: CombatBuffDef;
  /** 毒丹（化功散/断肠丹）：行囊中使用后“涂毒备战”，下一场刷怪战斗带毒，用后消耗。 */
  poisonKind?: "seal" | "dot";
  /** 断肠丹：每回合掉目标最大气血百分比（中品基准 5，按品质缩放）。 */
  poisonDotPct?: number;
  /** 定颜丹：服下后容颜定格在服丹时刻（只作展示，不影响寿元流速）。 */
  faceFreeze?: boolean;
  /** 气血上限加成百分比（塑骨/淬骨/洗髓/造化丹根骨项），与 bonusMaxHpPct 共用 +30 上限。 */
  bonusMaxHpPct?: number;
  price: number;
}

export interface AlchemyRecipe {
  id: string;
  pillId: string;
  name: string;
  rarity: SpiritRootRarity;
  /** 丹药显式品阶 1–9（不填时由 rarity 映射；7–9 品丹方须填）。 */
  grade?: number;
  minAlchemyLevel: number;
  baseSuccessRate: number;
  ingredients: { itemId: string; count: number }[];
  spiritStoneCost: number;
  description: string;
}

export interface HerbGardenDef {
  id: string;
  name: string;
  regionLabel: string;
  minRealmIndex: number;
  stoneCost: number;
  yieldMin: number;
  yieldMax: number;
  herbs: { itemId: string; weight: number }[];
  description: string;
}

/** 宗门地名总表导入：64 处地点（展示用数据，不参与境界门槛/打坐公式）。
    region 按进入最低境界的档位归属现有五大地界；area 保留表格「所属区域」原文；
    sect 保留表格「关联宗门」原文（表格宗门体系与游戏八大宗门不同名，不强行对应）。 */
export interface PlaceDef {
  id: string;
  name: string;
  category: "宗门" | "野外区域" | "秘境" | "城镇坊市" | "禁地" | "特殊地点";
  region: string;
  area: string;
  element: string;
  minRealmIndex: number;
  danger: string;
  auraRate: number;
  facilities: string;
  materials: string;
  monsters: string;
  learnables: string;
  entry: string;
  sect: string;
  description: string;
}

export type GearSlot = "robe" | "boots" | "pendant" | "crown";

export interface DharmaGearDef {
  id: string;
  name: string;
  slot: GearSlot;
  rarity: TreasureRarity;
  /** 法装器阶（小说 ladder），与灵宝同一套等阶。 */
  tier: ArtifactTier;
  description: string;
  baseAttack: number;
  baseDefense: number;
  baseHp: number;
  qiBonusPct: number;
  critBonusPct: number;
  alchemyBonus: number;
  stoneBonusPct: number;
  tribulationBonus: number;
  price: number;
}

export interface OwnedGear {
  gearId: string;
  level: number;
  equipped: boolean;
}

export interface AncientRuinDef {
  id: string;
  name: string;
  eraLabel: string;
  minRealmIndex: number;
  realmRequirementLabel: string;
  exploreStoneCost: number;
  guardianName: string;
  guardianHp: number;
  guardianAttack: number;
  guardianDefense: number;
  herbPool: string[];
  gearPool: string[];
  loreSummary: string;
  description: string;
}

export interface AncientRuinProgress {
  progress: number;
  clears: number;
}

export interface AncientRuinResult {
  ruinName: string;
  actionLabel: string;
  success: boolean;
  progressAdded: number;
  currentProgress: number;
  vaultOpened: boolean;
  events: string[];
  cultivationGained: number;
  stonesGained: number;
  insightGained: number;
  drops: string[];
  gearFound: string | null;
}

export interface ArtifactState {
  name: string;
  type: "飞剑" | "玉佩" | "古琴" | "墨鼎" | "星盘" | "灵符" | "战印";
  tierIndex: number;
  level: number;
  attackBonus: number;
  defenseBonus: number;
  tribulationWard: number;
}

export type TreasureRarity = "凡品" | "灵品" | "宝品" | "地品" | "天品" | "仙品";

// 法宝器阶（小说 ladder）：法器 → 灵器 → 法宝 → 灵宝 → 仙器 → 神器 → 圣器 → 道器。
// 表格法宝总表只给到仙器；神器及以上目前没有物品，先搭梯子、只作定义与展示。
export type ArtifactTier = "法器" | "灵器" | "法宝" | "灵宝" | "仙器" | "神器" | "圣器" | "道器";

// 传说阶（只作定义与展示，不参与强化上限表）：先天灵宝、先天至宝、混沌至宝。
// 另有后天/先天之分：先天之宝生而带道韵，同阶强于后天；本游戏暂不分先天/后天。
export type LegendaryArtifactTier = "先天灵宝" | "先天至宝" | "混沌至宝";

export const ARTIFACT_TIER_ORDER: ArtifactTier[] = [
  "法器", "灵器", "法宝", "灵宝", "仙器", "神器", "圣器", "道器",
];

// 器阶与品级对应（表格导入口径：法器→凡品、灵器→灵品、法宝→宝品、灵宝→地品、仙器→天品；
// 仙品为仙器中顶级，故亦属仙器）。
export const ARTIFACT_TIER_BY_RARITY: Record<TreasureRarity, ArtifactTier> = {
  "凡品": "法器",
  "灵品": "灵器",
  "宝品": "法宝",
  "地品": "灵宝",
  "天品": "仙器",
  "仙品": "仙器",
};

// 强化上限（重数上限）：表格只给到仙器+12（法器+3、灵器+5、法宝+7、灵宝+9、仙器+12），
// 神器+15、圣器+18、道器+21 是按 +3 递进续的，不是表格原文。
// 审计 2-中-6 / 3-L1（2026-12-08）：此表由 handleRefineArtifact 强制执行，
// 到上限后拒绝精炼（陨铁晋升品阶时重数以新品阶上限为限）；服务端校验同步收紧。
export const ARTIFACT_TIER_REFINE_CAP: Record<ArtifactTier, number> = {
  "法器": 3,
  "灵器": 5,
  "法宝": 7,
  "灵宝": 9,
  "仙器": 12,
  "神器": 15,
  "圣器": 18,
  "道器": 21,
};

// 本命法宝品阶下标（src/data/cultivationData.ts 的 ARTIFACT_TIER_NAMES：
// 凡器 / 灵器 / 法宝 / 古宝 / 仙器）对应的强化上限，与上表同口径：
// 凡器→法器+3、灵器→灵器+5、法宝→法宝+7、古宝→灵宝+9、仙器→仙器+12。
// 本命法宝品阶最高只到仙器（下标 4），故神器及以上三档不在此列。
export const ARTIFACT_TIER_INDEX_REFINE_CAP: readonly number[] = [3, 5, 7, 9, 12];

/** 灵宝重数上限 +9（表格口径；温养与重复寻获升重皆受此限，抽宝/秘境/试炼所得亦然）。 */
export const MAX_TREASURE_LEVEL = 9;

/** 灵宠阶数上限 9 阶（审计 6-高-2 / 3-L4）：喂养与化形丹升级皆封顶，
 *  与灵宝 +9、灵草 1–9 级同口径。旧档超限灵宠不回溯钳制（同 E 批口径），但不可再升。 */
export const MAX_PET_LEVEL = 9;

export interface SpiritTreasureDef {
  id: string;
  name: string;
  rarity: TreasureRarity;
  /** 法宝器阶（小说 ladder），由表格品阶映射；显示时用器阶名。 */
  tier: ArtifactTier;
  category: "攻伐" | "护道" | "聚灵" | "气运";
  description: string;
  baseAttack: number;
  baseDefense: number;
  baseHp: number;
  qiBonusPct: number;
  tribulationBonus: number;
  /** 装备/抽取最低境界下标（54 件全有：法器 0 炼气、灵器 10 筑基、法宝 20 金丹、灵宝 24 元婴、仙器/神器 28 化神、圣器 32 炼虚、道器 36 合体）。
      抽奖 rollSpiritTreasure(realmIndex) 按此过滤（3-H3，2026-12-08）。 */
  minRealmIndex?: number;
}

export interface OwnedTreasure {
  treasureId: string;
  level: number;
  equipped: boolean;
}

export interface SpiritPetDef {
  id: string;
  name: string;
  rarity: SpiritRootRarity;
  element: string;
  title: string;
  description: string;
  skillName: string;
  baseAttack: number;
  baseHp: number;
  qiBonusPct: number;
  critBonusPct: number;
  /** 第 7 步：灵宠攻击随境界缩放份额——追击伤害下限 = 境界 attackBonus × realmAttackShare × 等级系数。 */
  realmAttackShare: number;
}

export interface OwnedPet {
  petId: string;
  level: number;
  exp: number;
  active: boolean;
}

export interface MonsterDef {
  id: string;
  name: string;
  realmLabel: string;
  recommendedTier: number;
  region: string;
  hp: number;
  attack: number;
  defense: number;
  cultivationReward: number;
  stoneReward: number;
  dropItems: { itemId: string; chance: number }[];
  petDropId?: string;
  petDropChance?: number;
  description: string;
}

export type SectAlignment = "正道" | "丹道" | "隐修" | "魔道" | "天机" | "妖道" | "符道" | "禅武";

export interface SectDef {
  id: string;
  name: string;
  alignment: SectAlignment;
  motto: string;
  bonusText: string;
  specialty?: string;
  qiBonus: number;
  alchemyBonus: number;
  tribulationBonus: number;
  affinityBonus: number;
  attackBonusPct?: number;
  stoneBonusPct?: number;
  techniques: {
    id: string;
    name: string;
    costContribution: number;
    qiMultiplierAdd: number;
    attackAdd: number;
    description: string;
  }[];
}

export type CompanionBuffType = "qi" | "attack" | "alchemy" | "stones" | "tribulation";

export interface CompanionDef {
  id: string;
  name: string;
  title: string;
  sect: string;
  raceLabel?: string;
  pathLabel?: string;
  personality: string;
  bio: string;
  favoredCategory: ItemCategory;
  buffType: CompanionBuffType;
  buffName: string;
  buffDescription: string;
}

export interface CompanionRelation {
  companionId: string;
  affinity: number;
  realmIndex: number;
  isDaoPartner: boolean;
  lastMood: string;
  history: { role: "player" | "companion"; text: string }[];
}

export interface EncounterChoice {
  label: string;
  riskHint: string;
  outcomeText: string;
  cultivationDelta: number;
  spiritStonesDelta: number;
  hpDelta: number;
  insightDelta: number;
  karmaDelta: number;
  rewardType: "none" | "herb" | "ore" | "pill" | "affinity" | "core";
  rewardName?: string;
}

export interface ActiveEncounter {
  id: string;
  title: string;
  region: string;
  narrative: string;
  choices: EncounterChoice[];
  /** 境界分池：仅当玩家境界下标 >= 此值才进入抽取池；缺省为 0（全境界可遇） */
  minRealmIndex?: number;
  /** 境界分池上限；缺省不限 */
  maxRealmIndex?: number;
  /** 一次性奇遇：结算后记入 PlayerState.seenEncounters，不再抽取 */
  once?: boolean;
}

/** 飞升结局分支选项（第 8 步：仅最终节点 main_018 携带；三选一，选定后锁定）。 */
export interface MainStoryEndingChoice {
  id: string;
  label: string;
  /** 结局称号：领取后记入 PlayerState.mainStoryEnding，在主线卡片展示。 */
  endingTitle: string;
  text: string;
  rewardStones: number;
  rewardInsight: number;
  rewardType: EncounterChoice["rewardType"];
  rewardName?: string;
}

/** 仙途主线节点（极简主线：目标 + 奖励，按 order 顺序串联；奖励发放复用奇遇的按名匹配物品逻辑） */
export interface MainStoryNode {
  id: string;
  order: number;
  chapter: string;
  title: string;
  region: string;
  objective: string;
  narrative: string;
  minRealmIndex: number;
  requiresSect: boolean;
  /** 第 7 步：主线修为 = 目标阶 required × rewardCultivationPct（单节点 5%–18%，见 simulation-report.md §11.3）。 */
  rewardCultivationPct: number;
  rewardStones: number;
  rewardInsight: number;
  rewardType: EncounterChoice["rewardType"];
  rewardName?: string;
  /** 第 8 步：仅最终节点携带；有此字段的节点必须三选一领取，见 handleClaimMainStory。 */
  choices?: MainStoryEndingChoice[];
}

export interface BattleReport {
  monsterName: string;
  victory: boolean;
  rounds: string[];
  cultivationGained: number;
  stonesGained: number;
  drops: string[];
  hpRemaining: number;
}

export interface SecretRealmDef {
  id: string;
  name: string;
  realmRequirementLabel: string;
  minRealmIndex: number;
  entryCostStones: number;
  guardianName: string;
  guardianHp: number;
  guardianAttack: number;
  guardianDefense: number;
  rewardStonesMin: number;
  rewardStonesMax: number;
  /** 第 7 步：秘境修为 = 自身打坐 rewardCultivationSeconds 秒的等值修为（按打坐速率缩放，见 §11.3）。 */
  rewardCultivationSeconds: number;
  rewardInsight: number;
  dropPool: { itemId: string; chance: number }[];
  treasureChance: number;
  petDropId?: string;
  petDropChance?: number;
  description: string;
}

export interface SecretRealmResult {
  realmName: string;
  victory: boolean;
  events: string[];
  cultivationGained: number;
  stonesGained: number;
  insightGained: number;
  drops: string[];
  treasureFound: string | null;
  petCaptured: string | null;
}

export type TrialGroundId = "demon_tower" | "thunder_abyss" | "illusion_realm" | "chaos_battlefield";

export interface TrialGroundDef {
  id: TrialGroundId;
  name: string;
  subtitle: string;
  unlockRequirementText: string;
  minRealmIndex: number;
  status: "open" | "reserved";
  rewardHighlight: string;
  description: string;
}

export interface ChronicleEntry {
  id: string;
  yearText: string;
  category:
    | "修行"
    | "奇遇"
    | "渡劫"
    | "丹器"
    | "宗门"
    | "道侣"
    | "讨伐"
    | "灵宝"
    | "闯塔"
    | "经脉"
    | "占卜"
    | "秘境"
    | "试炼"
    | "采药"
    | "遗址"
    | "主线";
  text: string;
}

export interface TowerFloorDef {
  floor: number;
  name: string;
  guardianName: string;
  realmLabel: string;
  hp: number;
  attack: number;
  defense: number;
  firstClearStones: number;
  firstClearCultivation: number;
  firstClearItemId?: string;
  firstClearTreasure?: boolean;
  sweepStones: number;
  sweepCultivation: number;
  description: string;
}

export interface MeridianDef {
  id: string;
  name: string;
  acupoint: string;
  maxLevel: number;
  description: string;
  attackPerLevel: number;
  defensePerLevel: number;
  hpPerLevel: number;
  qiBonusPctPerLevel: number;
  critPctPerLevel: number;
  alchemyBonusPerLevel: number;
  stoneBonusPctPerLevel: number;
  tribulationPerLevel: number;
}

/** 单槽战斗增益的生效实例（PlayerState.activeCombatBuff）：丹药 combatBuff + 到期时间戳。 */
export interface ActiveCombatBuff {
  attackPct?: number;
  defensePct?: number;
  critPct?: number;
  critDamagePct?: number;
  /** 闪避百分比（神行丹 +5）：战斗中闪避妖兽反扑的概率。 */
  dodgePct?: number;
  insightPct?: number;
  expiresAt: number;
  label: string;
  weakness?: { attackPct: number; durationMs: number };
  hpLossOnEndPct?: number;
}

/** 涂毒备战（PlayerState.armedPoison）：行囊中毒丹使用后，下一场刷怪战斗带毒，用后消耗。 */
export interface ArmedPoison {
  /** seal：化功散，封住妖兽灵力、使其无法反扑；dot：断肠丹，每回合掉血。 */
  kind: "seal" | "dot";
  /** 断肠丹：每回合掉目标最大气血百分比（已按服下那颗的品质缩放）。 */
  dotPct?: number;
  label: string;
}

export interface ActiveFortune {
  id: string;
  hexagram: string;
  title: string;
  effectText: string;
  qiBonusPct: number;
  attackBonusPct: number;
  stoneBonusPct: number;
  alchemyBonus: number;
  tribulationBonus: number;
  expiresAt: number;
}

export interface AccountSession {
  username: string;
  token: string;
  lastSyncedAt: number | null;
  expiresAt?: number;
}

export interface PlayerState {
  initialized: boolean;
  name: string;
  race: RaceId;
  cultivationPath: CultivationPathId;
  spiritRoot: SpiritRoot;
  gachaDrawsLeft: number;
  realmIndex: number;
  cultivation: number;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  insight: number;
  luck: number;
  karma: number;
  ageYears: number;
  maxLifespan: number;
  spiritStones: number;
  caveArrayLevel: number;
  isMeditating: boolean;
  autoHunt: boolean;
  selectedMonsterId: string;
  alchemyLevel: number;
  alchemyExp: number;
  /** 炼丹炉品级下标 0–4（法器→仙器，见 pillQuality.ts FURNACE_TIERS；旧档默认 0）。 */
  furnaceTierIndex?: number;
  /** 行囊丹药按品质分开的颗数：pillId → {品质: 颗数}；缺失/不足的部分按中品计（旧档、奖励与掉落所得丹均按中品）。 */
  pillQualityCounts?: Record<string, Partial<Record<PillQuality, number>>>;
  sectId: string | null;
  sectContribution: number;
  sectRankIndex: number;
  learnedTechniques: string[];
  artifact: ArtifactState;
  gear?: Record<string, OwnedGear>;
  treasures: Record<string, OwnedTreasure>;
  pets: Record<string, OwnedPet>;
  inventory: Record<string, number>;
  companionProfiles: Record<string, CompanionDef>;
  companions: Record<string, CompanionRelation>;
  tribulationPillArmed: boolean;
  currentRegion: string;
  towerFloor: number;
  lastTowerSweepAt: number;
  trialFloors?: Record<string, number>;
  lastTrialSweepAt?: Record<string, number>;
  lastSecretRealmAt?: number;
  secretRealmClears?: Record<string, number>;
  lastGatherAt?: number;
  ancientRuins?: Record<string, AncientRuinProgress>;
  lastRuinAt?: number;
  meridians: Record<string, number>;
  activeFortune: ActiveFortune | null;
  /** 丹毒 0–200：服丹累积（GameItem.toxicity），每分钟 -1；渐进惩罚：每满 50 毒一档，修炼速度 -10%/档、突破成功率 -2%/档；≥200 时禁止服丹（解毒类除外）。 */
  pillToxicity?: number;
  /** 单槽战斗增益（服新丹替换旧增益，含养神丹与战斗丹互斥）；到期后按 weakness/hpLossOnEndPct 结算。 */
  activeCombatBuff?: ActiveCombatBuff;
  /** 涂毒备战（化功散/断肠丹）：下一场刷怪战斗带毒，用后消耗；试炼/秘境不消耗。 */
  armedPoison?: ArmedPoison;
  /** 定颜丹定格的容颜年龄（岁）：只作展示，寿元流速与大限判定仍按 ageYears。 */
  faceFixedAge?: number;
  /** 各丹药终身已服颗数（lifetimeLimit 校验用）。 */
  pillUseCounts?: Record<string, number>;
  /** 上一次服下修为丹的时间戳（服丹冷却用，0 表示从未服过；冷却时长按丹药品阶 10–26 分钟，见 cultivationPillCooldownMs）。 */
  lastCultivationPillAt?: number;
  /** 根骨气血上限加成百分比（塑骨/淬骨/洗髓/造化丹），上限 +30%。 */
  bonusMaxHpPct?: number;
  lastDivinationAt: number;
  /** 上一次结算奇遇的时间戳（奇遇 90 秒冷却，复用占卜 lastDivinationAt 的同款机制） */
  lastEncounterAt?: number;
  /** 上次手动引灵吐纳时间戳（审计 1-M4/1-M6：手动吐纳带 10 秒冷却，挂机中拒绝）。 */
  lastManualMeditateAt?: number;
  /** 上次领取宗门庶务的时间戳（审计 2-中-9 / 3-M1：庶务冷却） */
  lastSectTaskAt?: number;
  /** 上次道友互动（切磋/双修/论道）的时间戳（审计 3-M2：互动冷却） */
  lastCompanionInteractAt?: number;
  /** 已领过入门贡献的宗门 id（审计 3-M3：入门贡献每宗仅首次，杜绝循环拜入白嫖） */
  sectJoinRewarded?: string[];
  /** 已触发过的一次性奇遇标题（ActiveEncounter.once） */
  seenEncounters?: string[];
  /** 已领取奖励的主线节点 id（MAIN_STORY_NODES） */
  mainStoryClaimed?: string[];
  /** 第 8 步：飞升结局选择（MainStoryEndingChoice.id），选定后锁定，不可更改。 */
  mainStoryEnding?: string;
  /** 第 8 步：主线通关标记（最终节点领取后置 true）。 */
  mainStoryCompleted?: boolean;
  chronicles: ChronicleEntry[];
}
