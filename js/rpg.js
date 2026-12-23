import {
  BADGE_DEFS,
  DEFAULT_HABITS,
  STAT_MAP,
  STREAK_CONSTANTS,
  TITLES,
  WEEKLY_QUEST_DEFS
} from './constants.js';

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDateLocal(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateLocal(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateStr, delta) {
  const dt = parseDateLocal(dateStr);
  dt.setDate(dt.getDate() + delta);
  return formatDateLocal(dt);
}

export function diffDays(startStr, endStr) {
  const a = parseDateLocal(startStr);
  const b = parseDateLocal(endStr);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

export function getIsoWeekKey(dateStr) {
  const dt = parseDateLocal(dateStr);
  const utc = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${pad2(weekNo)}`;
}

export function xpForNextLevel(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return 100 + (lv - 1) * 35;
}

export function totalXpForLevel(targetLevel) {
  const target = Math.max(1, Math.floor(Number(targetLevel) || 1));
  let sum = 0;
  for (let lv = 1; lv < target; lv += 1) {
    sum += xpForNextLevel(lv);
  }
  return sum;
}

export function levelFromTotalXp(totalXp) {
  const xp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;
  let remaining = xp;
  while (remaining >= xpForNextLevel(level)) {
    remaining -= xpForNextLevel(level);
    level += 1;
  }
  const nextLevelXp = xpForNextLevel(level);
  return {
    level,
    totalXp: xp,
    currentLevelXp: remaining,
    nextLevelXp,
    remainingXp: nextLevelXp - remaining,
    progress: nextLevelXp > 0 ? Math.min(1, remaining / nextLevelXp) : 0
  };
}

export function statLevelFromXp(statXp) {
  const xp = Math.max(0, Math.floor(Number(statXp) || 0));
  let level = 1;
  let remaining = xp;
  while (remaining >= 40 + (level - 1) * 20) {
    remaining -= 40 + (level - 1) * 20;
    level += 1;
  }
  const nextXp = 40 + (level - 1) * 20;
  return {
    level,
    xp,
    currentXp: remaining,
    nextXp,
    remainingXp: nextXp - remaining,
    progress: nextXp > 0 ? Math.min(1, remaining / nextXp) : 0
  };
}

export function getTitleForLevel(level) {
  let current = TITLES[0];
  for (let i = 0; i < TITLES.length; i += 1) {
    if (level >= TITLES[i].level) {
      current = TITLES[i];
    }
  }
  return current.name;
}

export function getRpgClass(statXp) {
  const entries = [
    ['str', Number(statXp?.str) || 0],
    ['sta', Number(statXp?.sta) || 0],
    ['int', Number(statXp?.int) || 0],
    ['life', Number(statXp?.life) || 0]
  ];
  const total = entries.reduce((sum, [, val]) => sum + val, 0);
  if (total < 50) {
    return { name: '旅立ちの民', accent: '#60A5FA', stat: null };
  }
  const sorted = [...entries].sort((a, b) => b[1] - a[1]);
  const [topKey, topVal] = sorted[0];
  const allActive = entries.every(([, val]) => val > 0);
  const topShare = topVal / total;
  if (allActive && topShare < 0.38) {
    return { name: '勇者', accent: '#F59E0B', stat: null };
  }
  const meta = STAT_MAP[topKey];
  return {
    name: meta ? meta.className : '旅立ちの民',
    accent: meta ? meta.color : '#60A5FA',
    stat: topKey
  };
}

export function calcHabitXp(habit, distanceKm = null) {
  if (!habit) return 0;
  if (habit.mode === 'distance_km') {
    const km = Math.max(0, Number(distanceKm) || 0);
    const baseXp = Number.isFinite(Number(habit.baseXp)) ? Number(habit.baseXp) : 10;
    const perKmXp = Number.isFinite(Number(habit.perKmXp)) ? Number(habit.perKmXp) : 5;
    if (km <= 0) return 0;
    return Math.round(baseXp + perKmXp * km);
  }
  return Math.max(0, Math.round(Number(habit.xp) || 0));
}

export function computeStreakAndShields(activeDatesInput, todayStr) {
  const uniqueDates = Array.from(
    new Set(
      Array.from(activeDatesInput || []).filter(
        (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && (!todayStr || d <= todayStr)
      )
    )
  ).sort();

  const maxShields = STREAK_CONSTANTS.maxShields;
  const intervalDays = STREAK_CONSTANTS.intervalDays;
  const bonusXp = STREAK_CONSTANTS.bonusXp;

  if (uniqueDates.length === 0) {
    return {
      currentStreak: 0,
      bestStreak: 0,
      shieldsHeld: 0,
      maxShields,
      shieldedDates: [],
      streakMilestonesReached: 0,
      streakBonusXp: 0,
      daysUntilNextBonus: intervalDays,
      lastActiveDate: null
    };
  }

  let streak = 1;
  let bestStreak = 1;
  let shieldsHeld = 0;
  let milestones = 0;
  const shieldedDates = [];

  for (let i = 1; i < uniqueDates.length; i += 1) {
    const prev = uniqueDates[i - 1];
    const curr = uniqueDates[i];
    const gap = diffDays(prev, curr);

    if (gap === 1) {
      streak += 1;
    } else if (gap === 2 && shieldsHeld > 0) {
      shieldsHeld -= 1;
      shieldedDates.push(addDays(prev, 1));
      streak += 1;
    } else {
      streak = 1;
    }

    if (streak > bestStreak) bestStreak = streak;
    if (streak % intervalDays === 0) {
      milestones += 1;
      shieldsHeld = Math.min(maxShields, shieldsHeld + 1);
    }
  }

  let currentStreak = streak;
  const lastActiveDate = uniqueDates[uniqueDates.length - 1];
  if (todayStr) {
    const gapToToday = diffDays(lastActiveDate, todayStr);
    if (gapToToday === 0 || gapToToday === 1) {
      currentStreak = streak;
    } else if (gapToToday === 2 && shieldsHeld > 0) {
      shieldsHeld -= 1;
      shieldedDates.push(addDays(lastActiveDate, 1));
      currentStreak = streak;
    } else {
      currentStreak = 0;
    }
  }

  const mod = currentStreak % intervalDays;
  const daysUntilNextBonus = currentStreak > 0 && mod === 0 ? intervalDays : intervalDays - mod;

  return {
    currentStreak,
    bestStreak,
    shieldsHeld,
    maxShields,
    shieldedDates,
    streakMilestonesReached: milestones,
    streakBonusXp: milestones * bonusXp,
    daysUntilNextBonus,
    lastActiveDate
  };
}

function emptyWeekTotals() {
  return {
    strength_count: 0,
    running_km: 0,
    mind_life_count: 0
  };
}

function accumulateQuestLog(bucket, log) {
  if (!log) return;
  if (log.habitId === 'training' || log.habitId === 'gym' || log.habitId === 'home_workout') {
    bucket.strength_count += 1;
  }
  if (log.habitId === 'running') {
    const km = Number(log.distanceKm) || 0;
    bucket.running_km += km;
  }
  if (log.stat === 'int' || log.stat === 'life') {
    bucket.mind_life_count += 1;
  }
}

export function computeWeeklyQuests(logs, currentWeekKey) {
  const byWeek = new Map();
  const safeLogs = Array.isArray(logs) ? logs : [];

  for (let i = 0; i < safeLogs.length; i += 1) {
    const log = safeLogs[i];
    if (!log || !log.date) continue;
    const weekKey = getIsoWeekKey(log.date);
    if (!byWeek.has(weekKey)) {
      byWeek.set(weekKey, emptyWeekTotals());
    }
    accumulateQuestLog(byWeek.get(weekKey), log);
  }

  let totalQuestBonusXp = 0;
  let completedQuestCount = 0;
  byWeek.forEach((totals) => {
    WEEKLY_QUEST_DEFS.forEach((def) => {
      const value = totals[def.matcher] || 0;
      if (value >= def.target) {
        totalQuestBonusXp += def.bonusXp;
        completedQuestCount += 1;
      }
    });
  });

  const currentTotals = byWeek.get(currentWeekKey) || emptyWeekTotals();
  const activeQuests = WEEKLY_QUEST_DEFS.map((def) => {
    const rawVal = currentTotals[def.matcher] || 0;
    const current = def.unit === 'km' ? Math.round(rawVal * 10) / 10 : rawVal;
    const completed = current >= def.target;
    const remaining = Math.max(0, Math.round((def.target - current) * 10) / 10);
    return {
      ...def,
      current,
      remaining,
      completed,
      progress: Math.min(1, current / def.target)
    };
  });

  return {
    currentWeekKey,
    activeQuests,
    totalQuestBonusXp,
    completedQuestCount
  };
}

export function computeAggregates(logs, period = 'all', refDateStr = formatDateLocal()) {
  const safeLogs = Array.isArray(logs) ? logs : [];
  const refWeekKey = getIsoWeekKey(refDateStr);
  const refMonth = refDateStr.slice(0, 7);

  let totalXp = 0;
  let actionCount = 0;
  let runKm = 0;
  const statXp = { str: 0, sta: 0, int: 0, life: 0 };

  for (let i = 0; i < safeLogs.length; i += 1) {
    const log = safeLogs[i];
    if (!log || !log.date) continue;
    if (period === 'week' && getIsoWeekKey(log.date) !== refWeekKey) continue;
    if (period === 'month' && log.date.slice(0, 7) !== refMonth) continue;

    const xp = Math.max(0, Math.round(Number(log.xp) || 0));
    totalXp += xp;
    actionCount += 1;
    if (log.habitId === 'running') {
      runKm += Math.max(0, Number(log.distanceKm) || 0);
    }
    if (statXp[log.stat] !== undefined) {
      statXp[log.stat] += xp;
    }
  }

  return {
    totalXp,
    actionCount,
    runKm: Math.round(runKm * 10) / 10,
    statXp
  };
}

export function computeProgress(state, todayStr = formatDateLocal()) {
  const logs = Array.isArray(state?.logs) ? state.logs : [];
  const rewards = Array.isArray(state?.rewards) ? state.rewards : [];
  const claimedSet = new Set(Array.isArray(state?.claimedRewardIds) ? state.claimedRewardIds : []);
  const currentWeekKey = getIsoWeekKey(todayStr);

  const statXp = { str: 0, sta: 0, int: 0, life: 0 };
  const activeDates = new Set();
  const todayCounts = {};
  const byDate = {};

  let actionXp = 0;
  let runKm = 0;
  let strengthCount = 0;
  let meditationCount = 0;
  let englishCount = 0;

  for (let i = 0; i < logs.length; i += 1) {
    const log = logs[i];
    if (!log || !log.date) continue;
    const xp = Math.max(0, Math.round(Number(log.xp) || 0));
    actionXp += xp;
    activeDates.add(log.date);
    if (statXp[log.stat] !== undefined) {
      statXp[log.stat] += xp;
    }
    if (log.habitId === 'running') {
      runKm += Math.max(0, Number(log.distanceKm) || 0);
    }
    if (log.habitId === 'training' || log.habitId === 'gym' || log.habitId === 'home_workout') {
      strengthCount += 1;
    }
    if (log.habitId === 'meditation') {
      meditationCount += 1;
    }
    if (log.habitId === 'english_conv' || log.habitId === 'english') {
      englishCount += 1;
    }
    if (log.date === todayStr) {
      todayCounts[log.habitId] = (todayCounts[log.habitId] || 0) + 1;
    }
    if (!byDate[log.date]) {
      byDate[log.date] = { date: log.date, totalXp: 0, count: 0, logs: [] };
    }
    byDate[log.date].totalXp += xp;
    byDate[log.date].count += 1;
    byDate[log.date].logs.push(log);
  }

  runKm = Math.round(runKm * 10) / 10;

  const streak = computeStreakAndShields(activeDates, todayStr);
  const weeklyQuests = computeWeeklyQuests(logs, currentWeekKey);
  const totalXp = actionXp + streak.streakBonusXp + weeklyQuests.totalQuestBonusXp;
  const levelInfo = levelFromTotalXp(totalXp);
  const title = getTitleForLevel(levelInfo.level);
  const rpgClass = getRpgClass(statXp);

  const statLevels = {
    str: statLevelFromXp(statXp.str),
    sta: statLevelFromXp(statXp.sta),
    int: statLevelFromXp(statXp.int),
    life: statLevelFromXp(statXp.life)
  };

  const metrics = {
    runKm,
    strengthCount,
    meditationCount,
    englishCount,
    level: levelInfo.level,
    bestStreak: streak.bestStreak
  };

  const badges = BADGE_DEFS.map((def) => {
    const rawVal = metrics[def.metric] || 0;
    const current = def.unit === 'km' ? Math.round(rawVal * 10) / 10 : rawVal;
    const unlocked = current >= def.target;
    const remaining = Math.max(0, Math.round((def.target - current) * 10) / 10);
    return {
      ...def,
      current,
      unlocked,
      remaining,
      remainingText: unlocked ? '獲得済み' : `あと${remaining}${def.unit}`,
      progress: Math.min(1, current / def.target)
    };
  });

  const sortedRewards = [...rewards].sort((a, b) => a.level - b.level);
  const rewardsStatus = sortedRewards.map((reward) => {
    const unlocked = levelInfo.level >= reward.level;
    const claimed = unlocked && claimedSet.has(reward.id);
    const levelsRemaining = Math.max(0, reward.level - levelInfo.level);
    const xpRemaining = Math.max(0, totalXpForLevel(reward.level) - totalXp);
    return {
      ...reward,
      unlocked,
      claimed,
      levelsRemaining,
      xpRemaining,
      statusLabel: claimed ? '受取済み' : unlocked ? '解放済み' : `あと${levelsRemaining}レベル`
    };
  });

  const nextReward = rewardsStatus.find((r) => !r.unlocked) || null;

  return {
    todayStr,
    totalXp,
    actionXp,
    streakBonusXp: streak.streakBonusXp,
    questBonusXp: weeklyQuests.totalQuestBonusXp,
    levelInfo,
    title,
    rpgClass,
    statXp,
    statLevels,
    streak,
    weeklyQuests,
    badges,
    rewardsStatus,
    nextReward,
    todayCounts,
    byDate,
    metrics,
    aggregates: {
      week: computeAggregates(logs, 'week', todayStr),
      month: computeAggregates(logs, 'month', todayStr),
      all: computeAggregates(logs, 'all', todayStr)
    }
  };
}

export function getHabitById(habits, habitId) {
  const list = Array.isArray(habits) ? habits : DEFAULT_HABITS;
  return list.find((h) => h && h.id === habitId) || null;
}
