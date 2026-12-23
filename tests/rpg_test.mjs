import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_HABITS,
  DEFAULT_REWARDS,
  TITLES,
  BADGE_DEFS
} from '../js/constants.js';
import {
  addDays,
  calcHabitXp,
  computeAggregates,
  computeProgress,
  computeStreakAndShields,
  computeWeeklyQuests,
  getIsoWeekKey,
  getRpgClass,
  getTitleForLevel,
  levelFromTotalXp,
  statLevelFromXp,
  totalXpForLevel,
  xpForNextLevel
} from '../js/rpg.js';
import { cloneDefaults, exportBackupJson, parseBackupJson } from '../js/store.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== HABIT QUEST Unit & Offline Integrity Tests ===');

test('Level curve matches spec (Lv1->2 = 100XP, strictly increasing)', () => {
  assert.equal(xpForNextLevel(1), 100);
  assert.ok(xpForNextLevel(2) > xpForNextLevel(1));
  assert.ok(xpForNextLevel(10) > xpForNextLevel(5));
  assert.equal(totalXpForLevel(1), 0);
  assert.equal(totalXpForLevel(2), 100);
  assert.equal(levelFromTotalXp(99).level, 1);
  assert.equal(levelFromTotalXp(99).remainingXp, 1);
  assert.equal(levelFromTotalXp(100).level, 2);
  assert.equal(levelFromTotalXp(100).currentLevelXp, 0);
  assert.equal(levelFromTotalXp(235).level, 3);
});

test('Titles match exact thresholds (1,3,5,7,10,15,20,30)', () => {
  const expected = {
    1: '駆け出し冒険者',
    2: '駆け出し冒険者',
    3: '見習い卒業',
    4: '見習い卒業',
    5: '継続者',
    7: '習慣の騎士',
    10: '習慣の達人',
    14: '習慣の達人',
    15: '習慣の賢者',
    20: '伝説の継続者',
    29: '伝説の継続者',
    30: '習慣の化身',
    50: '習慣の化身'
  };
  Object.entries(expected).forEach(([lv, name]) => {
    assert.equal(getTitleForLevel(Number(lv)), name);
  });
  assert.equal(TITLES.length, 8);
});

test('All 8 symmetric built-in habits (2 per stat) exist with exact XP math', () => {
  const byId = Object.fromEntries(DEFAULT_HABITS.map((h) => [h.id, h]));
  assert.equal(DEFAULT_HABITS.length, 8);
  assert.equal(DEFAULT_HABITS.filter((h) => h.stat === 'str').length, 2);
  assert.equal(DEFAULT_HABITS.filter((h) => h.stat === 'sta').length, 2);
  assert.equal(DEFAULT_HABITS.filter((h) => h.stat === 'int').length, 2);
  assert.equal(DEFAULT_HABITS.filter((h) => h.stat === 'life').length, 2);
  assert.equal(calcHabitXp(byId.training), 25);
  assert.equal(calcHabitXp(byId.protein), 10);
  assert.equal(byId.protein.stat, 'str');
  assert.equal(calcHabitXp(byId.running, 0), 0);
  assert.equal(calcHabitXp(byId.running, 3), 25); // base 10 + 5*3
  assert.equal(calcHabitXp(byId.running, 5), 35); // base 10 + 5*5
  assert.equal(calcHabitXp(byId.running, 10), 60); // base 10 + 5*10
  assert.equal(calcHabitXp(byId.stretch), 5);
  assert.equal(calcHabitXp(byId.research), 10);
  assert.equal(calcHabitXp(byId.meditation), 10);
  assert.equal(calcHabitXp(byId.housework), 10);
  assert.equal(calcHabitXp(byId.early_sleep_rise), 15);
  assert.equal(byId.english_conv, undefined);
  assert.equal(byId.cooking, undefined);
  assert.equal(byId.cleaning, undefined);
});

test('Stat levels & dynamic RPG class classification', () => {
  assert.equal(statLevelFromXp(0).level, 1);
  assert.equal(statLevelFromXp(40).level, 2);
  assert.equal(getRpgClass({ str: 10, sta: 0, int: 0, life: 0 }).name, '旅立ちの民');
  assert.equal(getRpgClass({ str: 100, sta: 10, int: 0, life: 0 }).name, '剛腕の戦士');
  assert.equal(getRpgClass({ str: 10, sta: 120, int: 0, life: 0 }).name, '疾風のレンジャー');
  assert.equal(getRpgClass({ str: 0, sta: 0, int: 90, life: 10 }).name, '蒼穹の魔導士');
  assert.equal(getRpgClass({ str: 0, sta: 0, int: 0, life: 80 }).name, '日常の匠');
  assert.equal(getRpgClass({ str: 30, sta: 30, int: 30, life: 30 }).name, '勇者');
});

test('Streak 7-day +50XP bonus, Rest Shield earning (max 2), and 1-day auto protection', () => {
  // 7 consecutive days -> 1 milestone (+50XP), 1 shield
  const d7 = Array.from({ length: 7 }, (_, i) => addDays('2026-12-01', i));
  const r7 = computeStreakAndShields(d7, '2026-12-07');
  assert.equal(r7.currentStreak, 7);
  assert.equal(r7.shieldsHeld, 1);
  assert.equal(r7.streakBonusXp, 50);

  // Miss 1 day (Dec 8), log Dec 9 -> shield protects Dec 8!
  const withGap1 = [...d7, '2026-12-09'];
  const rGap1 = computeStreakAndShields(withGap1, '2026-12-09');
  assert.equal(rGap1.currentStreak, 8);
  assert.equal(rGap1.shieldsHeld, 0);
  assert.deepEqual(rGap1.shieldedDates, ['2026-12-08']);

  // Miss 2 days (Dec 8 & 9), log Dec 10 -> streak breaks!
  const withGap2 = [...d7, '2026-12-10'];
  const rGap2 = computeStreakAndShields(withGap2, '2026-12-10');
  assert.equal(rGap2.currentStreak, 1);
  assert.equal(rGap2.shieldsHeld, 1); // shield not wasted on unsaveable 2-day gap

  // 21 consecutive days -> 3 milestones (+150XP), shields capped at 2
  const d21 = Array.from({ length: 21 }, (_, i) => addDays('2026-11-01', i));
  const r21 = computeStreakAndShields(d21, '2026-11-21');
  assert.equal(r21.streakMilestonesReached, 3);
  assert.equal(r21.streakBonusXp, 150);
  assert.equal(r21.shieldsHeld, 2);

  // Haven't logged today yet (gap=1 from yesterday) -> streak still alive
  const rYesterday = computeStreakAndShields(d7, '2026-12-08');
  assert.equal(rYesterday.currentStreak, 7);

  // Missed yesterday with 1 shield -> protected through today
  const rProtectedToday = computeStreakAndShields(d7, '2026-12-09');
  assert.equal(rProtectedToday.currentStreak, 7);
  assert.equal(rProtectedToday.shieldsHeld, 0);
  assert.deepEqual(rProtectedToday.shieldedDates, ['2026-12-08']);
});

test('Weekly quests across ISO weeks + clean undo reversal (training & legacy logs)', () => {
  const logs = [
    { id: '1', habitId: 'training', stat: 'str', date: '2026-12-14', xp: 25 },
    { id: '2', habitId: 'home_workout', stat: 'str', date: '2026-12-16', xp: 15 },
    { id: '3', habitId: 'gym', stat: 'str', date: '2026-12-18', xp: 30 },
    { id: '4', habitId: 'running', stat: 'sta', date: '2026-12-15', xp: 35, distanceKm: 5 },
    { id: '5', habitId: 'running', stat: 'sta', date: '2026-12-19', xp: 35, distanceKm: 5 },
    { id: '6', habitId: 'research', stat: 'int', date: '2026-12-21', xp: 10 }, // Next ISO week
    { id: '7', habitId: 'protein', stat: 'str', date: '2026-12-17', xp: 10 } // Should NOT count toward weekly_strength
  ];
  const wk = getIsoWeekKey('2026-12-15');
  assert.equal(wk, getIsoWeekKey('2026-12-19'));
  assert.notEqual(wk, getIsoWeekKey('2026-12-21'));

  const q = computeWeeklyQuests(logs, wk);
  assert.equal(q.totalQuestBonusXp, 200); // strength (+100) + run (+100)
  assert.equal(q.activeQuests.find((x) => x.id === 'weekly_strength').current, 3);
  assert.equal(q.activeQuests.find((x) => x.id === 'weekly_strength').completed, true);
  assert.equal(q.activeQuests.find((x) => x.id === 'weekly_run').completed, true);
  assert.equal(q.activeQuests.find((x) => x.id === 'weekly_mind_life').completed, false);

  // Removing 1 training log reverses the +100XP strength quest bonus cleanly
  const undone = computeWeeklyQuests(logs.filter((l) => l.id !== '1'), wk);
  assert.equal(undone.totalQuestBonusXp, 100);
});

test('computeProgress derives rewards, badges, and aggregates deterministically', () => {
  const state = cloneDefaults();
  state.logs = [
    { id: 'l1', habitId: 'training', stat: 'str', date: '2026-12-23', xp: 25 },
    { id: 'l2', habitId: 'training', stat: 'str', date: '2026-12-23', xp: 25 },
    { id: 'l3', habitId: 'running', stat: 'sta', date: '2026-12-23', xp: 60, distanceKm: 10 },
    { id: 'l4', habitId: 'research', stat: 'int', date: '2026-12-23', xp: 10 }
  ];
  const p = computeProgress(state, '2026-12-23');
  assert.equal(p.actionXp, 120);
  assert.equal(p.questBonusXp, 100); // 10km running weekly quest unlocked!
  assert.equal(p.totalXp, 220);
  assert.equal(p.metrics.strengthCount, 2);
  assert.equal(p.metrics.researchCount, 1);
  assert.equal(p.levelInfo.level, 2); // Lv2 at 100, Lv3 at 235
  assert.equal(p.levelInfo.remainingXp, 15);
  assert.equal(p.badges.find((b) => b.id === 'run_10').unlocked, true);
  assert.equal(p.badges.find((b) => b.id === 'run_50').remainingText, 'あと40km');
  assert.equal(p.rewardsStatus.find((r) => r.level === 2).unlocked, true);
  assert.equal(p.nextReward.level, 5);
  assert.equal(p.nextReward.xpRemaining, totalXpForLevel(5) - 220);

  const aggMonth = computeAggregates(state.logs, 'month', '2026-12-23');
  assert.equal(aggMonth.totalXp, 120);
  assert.equal(aggMonth.actionCount, 4);
  assert.equal(aggMonth.runKm, 10);
  assert.ok(BADGE_DEFS.length >= 15);
  assert.ok(DEFAULT_REWARDS.length >= 3);
});

test('Legacy v3 -> v4 migration updates built-in habits while keeping logs and custom habits', () => {
  const legacyV3 = JSON.stringify({
    schemaVersion: 3,
    habits: [
      { id: 'cooking', name: '自炊', icon: '🍳', stat: 'life', mode: 'count', xp: 10, isBuiltIn: true, archived: false },
      { id: 'custom_sauna', name: 'サウナ', icon: '🔥', stat: 'life', mode: 'count', xp: 15, isBuiltIn: false, archived: false }
    ],
    rewards: [{ id: 'reward_lv2', level: 2, title: 'カフェ' }],
    claimedRewardIds: ['reward_lv2'],
    logs: [{ id: 'old1', habitId: 'cooking', habitName: '自炊', habitIcon: '🍳', stat: 'life', date: '2026-12-22', xp: 10, createdAt: 1 }]
  });
  const res = parseBackupJson(legacyV3);
  assert.equal(res.ok, true);
  assert.equal(res.state.schemaVersion, 4);
  assert.equal(res.state.logs.length, 1);
  assert.equal(res.state.claimedRewardIds.includes('reward_lv2'), true);
  assert.equal(res.state.habits.filter((h) => h.isBuiltIn).length, 8);
  assert.ok(res.state.habits.some((h) => h.id === 'housework'));
  assert.ok(res.state.habits.some((h) => h.id === 'research'));
  assert.ok(res.state.habits.some((h) => h.id === 'custom_sauna'));
  assert.ok(!res.state.habits.some((h) => h.id === 'english_conv'));
  assert.ok(!res.state.habits.some((h) => h.id === 'cooking'));
});

test('JSON backup export/import roundtrip & invalid rejection', () => {
  const state = cloneDefaults();
  state.logs.push({ id: 't1', habitId: 'reading', habitName: '読書30分', habitIcon: '📖', stat: 'int', date: '2026-12-23', xp: 10, createdAt: 1 });
  state.claimedRewardIds.push('reward_lv2');

  const json = exportBackupJson(state);
  const parsed = parseBackupJson(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state.logs.length, 1);
  assert.deepEqual(parsed.state.claimedRewardIds, ['reward_lv2']);

  assert.equal(parseBackupJson('').ok, false);
  assert.equal(parseBackupJson('{bad json').ok, false);
  assert.equal(parseBackupJson('{"foo":"bar"}').ok, false);
});

test('Zero external URLs across all app files (100% offline guarantee)', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const files = ['index.html', 'styles.css', 'sw.js', 'manifest.webmanifest', 'js/constants.js', 'js/rpg.js', 'js/store.js', 'js/charts.js', 'js/app.js'];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    // Only allow w3.org SVG namespace literal in charts.js
    const stripped = content.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '');
    const hit = stripped.match(/https?:\/\/[^\s"'<>]+/i);
    assert.equal(hit, null, `External URL found in ${rel}: ${hit?.[0]}`);
  }
});

console.log(`\nALL ${passed} TESTS PASSED.`);
