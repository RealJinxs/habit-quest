export const STORAGE_KEY = 'habit_rpg_v1';
export const SCHEMA_VERSION = 3;

export const STATS = [
  {
    key: 'str',
    label: '筋力',
    shortLabel: '筋力',
    color: '#3B82F6',
    softColor: 'rgba(59, 130, 246, 0.16)',
    description: '筋トレで鍛えるパワー',
    className: '剛腕の戦士'
  },
  {
    key: 'sta',
    label: '体力',
    shortLabel: '体力',
    color: '#38BDF8',
    softColor: 'rgba(56, 189, 248, 0.16)',
    description: 'ラン・運動で伸びるスタミナ',
    className: '疾風のレンジャー'
  },
  {
    key: 'int',
    label: '知力',
    shortLabel: '知力',
    color: '#818CF8',
    softColor: 'rgba(129, 140, 248, 0.16)',
    description: '読書・瞑想・英語で磨く知性',
    className: '蒼穹の魔導士'
  },
  {
    key: 'life',
    label: '生活',
    shortLabel: '生活',
    color: '#2DD4BF',
    softColor: 'rgba(45, 212, 191, 0.16)',
    description: '自炊・掃除・早起きの基盤力',
    className: '日常の匠'
  }
];

export const STAT_MAP = Object.fromEntries(STATS.map((s) => [s.key, s]));

export const DEFAULT_HABITS = [
  {
    id: 'training',
    name: 'トレーニング',
    icon: '🏋️',
    stat: 'str',
    mode: 'count',
    xp: 25,
    unitLabel: '1回',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'protein',
    name: 'プロテイン',
    icon: '🥤',
    stat: 'str',
    mode: 'count',
    xp: 10,
    unitLabel: '1杯',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'running',
    name: 'ランニング',
    icon: '🏃',
    stat: 'sta',
    mode: 'distance_km',
    baseXp: 10,
    perKmXp: 5,
    xp: 10,
    presets: [1, 3, 5, 10],
    unitLabel: 'km',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'stretch',
    name: '散歩・ストレッチ',
    icon: '🚶',
    stat: 'sta',
    mode: 'count',
    xp: 5,
    unitLabel: '1回',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'research',
    name: 'リサーチ30分',
    icon: '🔎',
    stat: 'int',
    mode: 'count',
    xp: 10,
    unitLabel: '30分',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'meditation',
    name: '瞑想',
    icon: '🧘',
    stat: 'int',
    mode: 'count',
    xp: 10,
    unitLabel: '1回',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'english_conv',
    name: '英会話',
    icon: '🗣️',
    stat: 'int',
    mode: 'count',
    xp: 10,
    unitLabel: '1回',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'cooking',
    name: '自炊',
    icon: '🍳',
    stat: 'life',
    mode: 'count',
    xp: 10,
    unitLabel: '1回',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'cleaning',
    name: '掃除',
    icon: '🧹',
    stat: 'life',
    mode: 'count',
    xp: 10,
    unitLabel: '1回',
    isBuiltIn: true,
    archived: false
  },
  {
    id: 'early_sleep_rise',
    name: '早寝早起き',
    icon: '🌅',
    stat: 'life',
    mode: 'count',
    xp: 15,
    unitLabel: '1セット',
    isBuiltIn: true,
    archived: false
  }
];

export const TITLES = [
  { level: 1, name: '駆け出し冒険者' },
  { level: 3, name: '見習い卒業' },
  { level: 5, name: '継続者' },
  { level: 7, name: '習慣の騎士' },
  { level: 10, name: '習慣の達人' },
  { level: 15, name: '習慣の賢者' },
  { level: 20, name: '伝説の継続者' },
  { level: 30, name: '習慣の化身' }
];

export const STREAK_CONSTANTS = {
  intervalDays: 7,
  bonusXp: 50,
  maxShields: 2
};

export const WEEKLY_QUEST_DEFS = [
  {
    id: 'weekly_strength',
    title: 'トレーニング',
    target: 3,
    unit: '回',
    bonusXp: 100,
    icon: '⚔️',
    stat: 'str',
    matcher: 'strength_count'
  },
  {
    id: 'weekly_run',
    title: 'ランニング合計',
    target: 10,
    unit: 'km',
    bonusXp: 100,
    icon: '👟',
    stat: 'sta',
    matcher: 'running_km'
  },
  {
    id: 'weekly_mind_life',
    title: '知力・生活系',
    target: 7,
    unit: '回',
    bonusXp: 80,
    icon: '📘',
    stat: 'int',
    matcher: 'mind_life_count'
  }
];

export const DEFAULT_REWARDS = [
  {
    id: 'reward_lv2',
    level: 2,
    title: 'お気に入りのカフェで一杯',
    note: 'まずは最初のレベルアップ祝い'
  },
  {
    id: 'reward_lv5',
    level: 5,
    title: '好きな本を1冊買う',
    note: '気になっていた一冊をご褒美に'
  },
  {
    id: 'reward_lv10',
    level: 10,
    title: 'ちょっといいご飯を食べに行く',
    note: '継続の達人到達ボーナス'
  }
];

export const BADGE_DEFS = [
  // Running distance
  { id: 'run_10', category: 'ランニング', label: '10km走破', icon: '🏃', metric: 'runKm', target: 10, unit: 'km' },
  { id: 'run_50', category: 'ランニング', label: '50kmランナー', icon: '💨', metric: 'runKm', target: 50, unit: 'km' },
  { id: 'run_100', category: 'ランニング', label: '100kmの伝説', icon: '⚡', metric: 'runKm', target: 100, unit: 'km' },

  // Strength count (training + legacy gym/home_workout)
  { id: 'str_10', category: 'トレーニング', label: '鉄の芽生え', icon: '💪', metric: 'strengthCount', target: 10, unit: '回' },
  { id: 'str_50', category: 'トレーニング', label: '鋼の習慣', icon: '🏋️', metric: 'strengthCount', target: 50, unit: '回' },
  { id: 'str_100', category: 'トレーニング', label: '不屈の剛腕', icon: '🛡️', metric: 'strengthCount', target: 100, unit: '回' },

  // Meditation count
  { id: 'med_10', category: '瞑想', label: '静寂の入門', icon: '🧘', metric: 'meditationCount', target: 10, unit: '回' },
  { id: 'med_50', category: '瞑想', label: '不動の心', icon: '🌙', metric: 'meditationCount', target: 50, unit: '回' },
  { id: 'med_100', category: '瞑想', label: '悟りの境地', icon: '🔮', metric: 'meditationCount', target: 100, unit: '回' },

  // English conversation count
  { id: 'eng_10', category: '英会話', label: '多言語の一歩', icon: '🗣️', metric: 'englishCount', target: 10, unit: '回' },
  { id: 'eng_50', category: '英会話', label: '異国の旅人', icon: '🧭', metric: 'englishCount', target: 50, unit: '回' },
  { id: 'eng_100', category: '英会話', label: '言葉の賢者', icon: '📚', metric: 'englishCount', target: 100, unit: '回' },

  // Level milestones
  { id: 'lv_3', category: 'レベル', label: 'Lv3 見習い卒業', icon: '🥉', metric: 'level', target: 3, unit: 'Lv' },
  { id: 'lv_5', category: 'レベル', label: 'Lv5 継続者', icon: '🥈', metric: 'level', target: 5, unit: 'Lv' },
  { id: 'lv_10', category: 'レベル', label: 'Lv10 達人', icon: '🥇', metric: 'level', target: 10, unit: 'Lv' },
  { id: 'lv_20', category: 'レベル', label: 'Lv20 伝説', icon: '👑', metric: 'level', target: 20, unit: 'Lv' },
  { id: 'lv_30', category: 'レベル', label: 'Lv30 化身', icon: '✨', metric: 'level', target: 30, unit: 'Lv' },

  // Streak milestones
  { id: 'streak_7', category: '連続記録', label: '7日連続達成', icon: '🔥', metric: 'bestStreak', target: 7, unit: '日' },
  { id: 'streak_30', category: '連続記録', label: '30日連続達成', icon: '🌟', metric: 'bestStreak', target: 30, unit: '日' }
];

export const CUSTOM_ICON_CHOICES = ['🔥', '🎯', '🛁', '🧠', '✍️', '🎧', '🥗', '💧', '🚶', '🚴', '🏊', '📓', '🛌', '🌿', '⭐'];
