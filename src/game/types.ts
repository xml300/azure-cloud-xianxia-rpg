export type BiomeId = 'sect' | 'bamboo' | 'rift' | 'ruins' | 'secret_realm';

export interface BiomeInfo {
  id: BiomeId;
  name: string;
  cnName: string;
  qiMultiplier: number;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
}

export const BIOMES: Record<BiomeId, BiomeInfo> = {
  sect: {
    id: 'sect',
    name: 'Jade Mist Peak',
    cnName: '青云峰',
    qiMultiplier: 1.5,
    skyColor: 0x9ec7cf,
    fogColor: 0xbad9db,
    fogDensity: 0.005,
  },
  bamboo: {
    id: 'bamboo',
    name: 'Emerald Bamboo Valley',
    cnName: '翠竹幽谷',
    qiMultiplier: 1.25,
    skyColor: 0x8ec2b8,
    fogColor: 0xaad4c6,
    fogDensity: 0.0058,
  },
  rift: {
    id: 'rift',
    name: 'Crimson Demon Rift',
    cnName: '赤魔裂谷',
    qiMultiplier: 1.75,
    skyColor: 0x6e423e,
    fogColor: 0x874e47,
    fogDensity: 0.0064,
  },
  ruins: {
    id: 'ruins',
    name: 'Ancient Sword Ruins',
    cnName: '古剑遗墟',
    qiMultiplier: 1.9,
    skyColor: 0x7e9db8,
    fogColor: 0x9fb8cc,
    fogDensity: 0.0054,
  },
  secret_realm: {
    id: 'secret_realm',
    name: 'Celestial Sword Realm',
    cnName: '太虚剑境',
    qiMultiplier: 2.8,
    skyColor: 0x2f4d66,
    fogColor: 0x3b5d78,
    fogDensity: 0.0036,
  },
};

export type DaoId = 'sword' | 'thunder' | 'flame' | 'lotus';

export interface DaoDefinition {
  id: DaoId;
  name: string;
  cnName: string;
  accentColor: number;
  bladeColor: number;
  emissiveColor: number;
  summary: string;
  attackMult: number;
  skillMult: number;
  flightMult: number;
  shieldMult: number;
  meditateMult: number;
}

export const DAO_DEFS: Record<DaoId, DaoDefinition> = {
  sword: {
    id: 'sword',
    name: 'Azure Sword Dao',
    cnName: '青云剑道',
    accentColor: 0x59c4ac,
    bladeColor: 0x7af0d6,
    emissiveColor: 0x35b89e,
    summary: '+20% Sword & Myriad damage, +15% Sword Flight speed.',
    attackMult: 1.2,
    skillMult: 1.1,
    flightMult: 1.15,
    shieldMult: 1.0,
    meditateMult: 1.05,
  },
  thunder: {
    id: 'thunder',
    name: 'Nine-Heavens Thunder Dao',
    cnName: '九天雷道',
    accentColor: 0x7ad4ff,
    bladeColor: 0xa8e8ff,
    emissiveColor: 0x3a9fd6,
    summary: '+25% Qi Art damage; sword strikes trigger 25% Chain Lightning.',
    attackMult: 1.05,
    skillMult: 1.25,
    flightMult: 1.1,
    shieldMult: 1.0,
    meditateMult: 1.0,
  },
  flame: {
    id: 'flame',
    name: 'Crimson Flame Dao',
    cnName: '赤炎焚天道',
    accentColor: 0xf07848,
    bladeColor: 0xffa066,
    emissiveColor: 0xd94b20,
    summary: '+15% Attack Power; all hits inflict scorching Flame Burn DoT.',
    attackMult: 1.15,
    skillMult: 1.15,
    flightMult: 1.05,
    shieldMult: 0.95,
    meditateMult: 1.0,
  },
  lotus: {
    id: 'lotus',
    name: 'Jade Lotus Dao',
    cnName: '青莲长生道',
    accentColor: 0x8be09f,
    bladeColor: 0xb8f5c7,
    emissiveColor: 0x3da864,
    summary: '+35% Shield strength, +30% Meditation & Herb potency, passive HP regen.',
    attackMult: 1.0,
    skillMult: 1.05,
    flightMult: 1.0,
    shieldMult: 1.35,
    meditateMult: 1.3,
  },
};

export interface SwordGrade {
  level: number;
  name: string;
  cnName: string;
  bonusAttack: number;
  stoneCost: number;
  lengthScale: number;
}

export const SWORD_GRADES: SwordGrade[] = [
  { level: 0, name: 'Mortal Jade Blade', cnName: '凡品青剑', bonusAttack: 0, stoneCost: 0, lengthScale: 1.0 },
  { level: 1, name: 'Spirit-Grade Sword', cnName: '灵品飞剑', bonusAttack: 16, stoneCost: 45, lengthScale: 1.1 },
  { level: 2, name: 'Earth-Grade Sword', cnName: '地阶灵剑', bonusAttack: 38, stoneCost: 110, lengthScale: 1.2 },
  { level: 3, name: 'Heaven-Grade Sword', cnName: '天阶神剑', bonusAttack: 74, stoneCost: 220, lengthScale: 1.3 },
  { level: 4, name: 'Immortal-Grade Sword', cnName: '仙品道剑', bonusAttack: 130, stoneCost: 400, lengthScale: 1.42 },
];

export interface CultivationStage {
  index: number;
  realm: string;
  cnRealm: string;
  stage: string;
  seal: string;
  subtitle: string;
  qiRequired: number;
  maxHp: number;
  maxQi: number;
  attack: number;
  flightSpeed: number;
  myriadCount: number;
  isMajorBreakthrough: boolean;
  tribulationStrikes: number;
}

export const CULTIVATION_STAGES: CultivationStage[] = [
  {
    index: 0,
    realm: 'Qi Condensation',
    cnRealm: '炼气期',
    stage: 'Early',
    seal: '气',
    subtitle: '炼气初期 · Drawing Spirit Qi',
    qiRequired: 100,
    maxHp: 120,
    maxQi: 100,
    attack: 18,
    flightSpeed: 18,
    myriadCount: 5,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
  {
    index: 1,
    realm: 'Qi Condensation',
    cnRealm: '炼气期',
    stage: 'Mid',
    seal: '气',
    subtitle: '炼气中期 · Meridian Flow',
    qiRequired: 160,
    maxHp: 155,
    maxQi: 130,
    attack: 24,
    flightSpeed: 20,
    myriadCount: 6,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
  {
    index: 2,
    realm: 'Qi Condensation',
    cnRealm: '炼气期',
    stage: 'Peak',
    seal: '气',
    subtitle: '炼气圆满 · Ready for Foundation',
    qiRequired: 230,
    maxHp: 195,
    maxQi: 165,
    attack: 31,
    flightSpeed: 22,
    myriadCount: 7,
    isMajorBreakthrough: true,
    tribulationStrikes: 3,
  },
  {
    index: 3,
    realm: 'Foundation Establishment',
    cnRealm: '筑基期',
    stage: 'Early',
    seal: '基',
    subtitle: '筑基初期 · Dao Pillar Formed',
    qiRequired: 340,
    maxHp: 265,
    maxQi: 220,
    attack: 42,
    flightSpeed: 25,
    myriadCount: 8,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
  {
    index: 4,
    realm: 'Foundation Establishment',
    cnRealm: '筑基期',
    stage: 'Peak',
    seal: '基',
    subtitle: '筑基圆满 · Condensing the Core',
    qiRequired: 480,
    maxHp: 340,
    maxQi: 280,
    attack: 54,
    flightSpeed: 27,
    myriadCount: 9,
    isMajorBreakthrough: true,
    tribulationStrikes: 4,
  },
  {
    index: 5,
    realm: 'Golden Core',
    cnRealm: '金丹期',
    stage: 'Early',
    seal: '丹',
    subtitle: '金丹初期 · Radiant Spirit Core',
    qiRequired: 680,
    maxHp: 460,
    maxQi: 360,
    attack: 72,
    flightSpeed: 30,
    myriadCount: 11,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
  {
    index: 6,
    realm: 'Golden Core',
    cnRealm: '金丹期',
    stage: 'Peak',
    seal: '丹',
    subtitle: '金丹圆满 · Shedding Mortality',
    qiRequired: 920,
    maxHp: 580,
    maxQi: 440,
    attack: 92,
    flightSpeed: 33,
    myriadCount: 12,
    isMajorBreakthrough: true,
    tribulationStrikes: 5,
  },
  {
    index: 7,
    realm: 'Nascent Soul',
    cnRealm: '元婴期',
    stage: 'Early',
    seal: '婴',
    subtitle: '元婴初期 · Immortal Embryo Awakened',
    qiRequired: 1240,
    maxHp: 760,
    maxQi: 560,
    attack: 122,
    flightSpeed: 36,
    myriadCount: 14,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
  {
    index: 8,
    realm: 'Nascent Soul',
    cnRealm: '元婴期',
    stage: 'Peak',
    seal: '婴',
    subtitle: '元婴圆满 · Touching Heaven Laws',
    qiRequired: 1620,
    maxHp: 940,
    maxQi: 680,
    attack: 150,
    flightSpeed: 38,
    myriadCount: 15,
    isMajorBreakthrough: true,
    tribulationStrikes: 6,
  },
  {
    index: 9,
    realm: 'Soul Formation',
    cnRealm: '化神期',
    stage: 'Early',
    seal: '神',
    subtitle: '化神初期 · Spirit Merges with Heaven',
    qiRequired: 2150,
    maxHp: 1220,
    maxQi: 840,
    attack: 192,
    flightSpeed: 41,
    myriadCount: 16,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
  {
    index: 10,
    realm: 'Soul Formation',
    cnRealm: '化神期',
    stage: 'Peak',
    seal: '神',
    subtitle: '化神圆满 · Gazing into the Void',
    qiRequired: 2800,
    maxHp: 1520,
    maxQi: 1020,
    attack: 235,
    flightSpeed: 44,
    myriadCount: 18,
    isMajorBreakthrough: true,
    tribulationStrikes: 7,
  },
  {
    index: 11,
    realm: 'Void Refinement',
    cnRealm: '炼虚期',
    stage: 'Sovereign',
    seal: '虚',
    subtitle: '炼虚合道 · Tempering Space & Sword',
    qiRequired: 3600,
    maxHp: 1960,
    maxQi: 1260,
    attack: 295,
    flightSpeed: 48,
    myriadCount: 20,
    isMajorBreakthrough: true,
    tribulationStrikes: 9,
  },
  {
    index: 12,
    realm: 'Mahayana Immortal',
    cnRealm: '大乘期',
    stage: 'Transcendent',
    seal: '仙',
    subtitle: '大乘圆满 · Sovereign Above Nine Heavens',
    qiRequired: 5000,
    maxHp: 2600,
    maxQi: 1600,
    attack: 380,
    flightSpeed: 54,
    myriadCount: 24,
    isMajorBreakthrough: false,
    tribulationStrikes: 0,
  },
];

export type HerbId =
  | 'jade_dew'
  | 'azure_lotus'
  | 'crimson_flame'
  | 'starlight_core'
  | 'foundation_pill'
  | 'nine_turn_pill';

export interface HerbDefinition {
  id: HerbId;
  name: string;
  cnName: string;
  color: number;
  glowColor: number;
  hpRestore: number;
  qiRestore: number;
  cultivationGain: number;
  isPill?: boolean;
  tribResistDuration?: number;
  atkBuffDuration?: number;
  description: string;
}

export const HERB_DEFS: Record<HerbId, HerbDefinition> = {
  jade_dew: {
    id: 'jade_dew',
    name: 'Jade Dew Grass',
    cnName: '玉露草',
    color: 0x4fd1a5,
    glowColor: 0x8ef5d4,
    hpRestore: 50,
    qiRestore: 45,
    cultivationGain: 36,
    description: 'Restores 50 Vitality, 45 Qi, and grants +36 Cultivation.',
  },
  azure_lotus: {
    id: 'azure_lotus',
    name: 'Azure Spirit Lotus',
    cnName: '青灵莲',
    color: 0x56b9e6,
    glowColor: 0x9be2ff,
    hpRestore: 85,
    qiRestore: 80,
    cultivationGain: 68,
    description: 'Restores 85 Vitality, 80 Qi, and grants +68 Cultivation.',
  },
  crimson_flame: {
    id: 'crimson_flame',
    name: 'Crimson Flame Fruit',
    cnName: '赤焰果',
    color: 0xe86145,
    glowColor: 0xffa06b,
    hpRestore: 120,
    qiRestore: 110,
    cultivationGain: 115,
    description: 'Fiery rift treasure. Restores 120 HP/Qi and grants +115 Cultivation.',
  },
  starlight_core: {
    id: 'starlight_core',
    name: 'Celestial Sword Core',
    cnName: '太虚剑核',
    color: 0xf0c75e,
    glowColor: 0xfff0a8,
    hpRestore: 280,
    qiRestore: 280,
    cultivationGain: 290,
    description: 'Boss relic. Restores 280 HP/Qi and grants +290 Cultivation.',
  },
  foundation_pill: {
    id: 'foundation_pill',
    name: 'Foundation Dao Pill',
    cnName: '筑基灵丹',
    color: 0x62ebd0,
    glowColor: 0xa6fff0,
    hpRestore: 260,
    qiRestore: 220,
    cultivationGain: 210,
    isPill: true,
    tribResistDuration: 28,
    description: 'Alchemical Pill: +210 Cultivation, +260 HP/Qi, and 45% Tribulation Resist (28s).',
  },
  nine_turn_pill: {
    id: 'nine_turn_pill',
    name: 'Nine-Turn Golden Pill',
    cnName: '九转金丹',
    color: 0xf5cc62,
    glowColor: 0xfff1b0,
    hpRestore: 520,
    qiRestore: 480,
    cultivationGain: 480,
    isPill: true,
    atkBuffDuration: 28,
    description: 'Supreme Pill: +480 Cultivation, +520 HP/Qi, and +35% Attack Surge (28s).',
  },
};

export interface AlchemyRecipe {
  id: string;
  result: HerbId;
  ingredients: Partial<Record<HerbId, number>>;
  stoneCost: number;
}

export const ALCHEMY_RECIPES: AlchemyRecipe[] = [
  {
    id: 'craft_foundation_pill',
    result: 'foundation_pill',
    ingredients: { jade_dew: 2, azure_lotus: 1 },
    stoneCost: 20,
  },
  {
    id: 'craft_nine_turn_pill',
    result: 'nine_turn_pill',
    ingredients: { crimson_flame: 2, azure_lotus: 1 },
    stoneCost: 55,
  },
];

export interface Milestone {
  id: string;
  label: string;
  done: boolean;
}
