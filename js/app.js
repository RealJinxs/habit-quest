import { CUSTOM_ICON_CHOICES, STATS, STAT_MAP } from './constants.js';
import {
  addDays,
  calcHabitXp,
  computeAggregates,
  computeProgress,
  formatDateLocal,
  getHabitById,
  pad2
} from './rpg.js';
import {
  cloneDefaults,
  exportBackupJson,
  loadState,
  parseBackupJson,
  saveState
} from './store.js';
import { renderRadarSvg } from './charts.js';

const app = {
  state: loadState(),
  activeTab: 'home',
  targetMode: 'today', // 'today' | 'yesterday'
  aggPeriod: 'week', // 'week' | 'month' | 'all'
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(), // 0-indexed
  selectedDate: formatDateLocal(),
  activeDistHabitId: null,
  activeDistDate: null,
  snackbarTimer: null,
  lastAddedLogId: null,
  pickedIcon: CUSTOM_ICON_CHOICES[0],
  audioCtx: null,
  swReady: false
};

const $ = (id) => document.getElementById(id);

function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getTodayStr() {
  return formatDateLocal();
}

function getActiveLogDate() {
  const today = getTodayStr();
  return app.targetMode === 'yesterday' ? addDays(today, -1) : today;
}

function formatJpDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const w = ['日', '月', '火', '水', '木', '金', '土'][dt.getDay()];
  return `${y}年${m}月${d}日(${w})`;
}

// --- Sound & Haptics ---
function ensureAudio() {
  if (!app.state.settings.sfx) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!app.audioCtx) app.audioCtx = new Ctx();
  if (app.audioCtx.state === 'suspended') {
    app.audioCtx.resume().catch(() => {});
  }
  return app.audioCtx;
}

function playTone(freq, duration = 0.08, type = 'triangle', gainPeak = 0.08, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // Ignore audio errors
  }
}

function sfxTap() {
  playTone(523.25, 0.07, 'triangle', 0.07, 0);
  playTone(783.99, 0.09, 'sine', 0.05, 0.045);
}

function sfxLevelUp() {
  playTone(523.25, 0.14, 'triangle', 0.09, 0);
  playTone(659.25, 0.14, 'triangle', 0.09, 0.08);
  playTone(783.99, 0.16, 'triangle', 0.09, 0.16);
  playTone(1046.5, 0.28, 'sine', 0.1, 0.24);
}

function buzz(pattern = 18) {
  if (!app.state.settings.haptics) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern);
  }
}

// --- Snackbar ---
function showSnackbar(text, undoLogId = null) {
  const bar = $('snackbar');
  const txt = $('snackbar-text');
  const undoBtn = $('snackbar-undo');
  txt.textContent = text;
  if (undoLogId) {
    app.lastAddedLogId = undoLogId;
    undoBtn.classList.remove('hidden');
  } else {
    undoBtn.classList.add('hidden');
  }
  bar.classList.remove('hidden');
  if (app.snackbarTimer) clearTimeout(app.snackbarTimer);
  app.snackbarTimer = setTimeout(() => {
    bar.classList.add('hidden');
  }, 3600);
}

// --- Offline Indicator ---
function updateOfflineBadge() {
  const badge = $('offline-badge');
  if (!navigator.onLine) {
    badge.textContent = 'OFFLINE';
    badge.classList.add('is-offline');
  } else if (app.swReady) {
    badge.textContent = 'OFFLINE OK';
    badge.classList.remove('is-offline');
  } else {
    badge.textContent = 'LOCAL';
    badge.classList.remove('is-offline');
  }
}

// --- Modals ---
function openModal(id) {
  $(id)?.classList.remove('hidden');
}

function closeModal(id) {
  $(id)?.classList.add('hidden');
}

// --- Core Mutations ---
function recordHabit(habit, { dateStr = getActiveLogDate(), distanceKm = null } = {}) {
  if (!habit) return;
  const today = getTodayStr();
  const before = computeProgress(app.state, today);

  const xp = calcHabitXp(habit, distanceKm);
  if (xp <= 0) {
    showSnackbar('有効な数値を入力してください。');
    return;
  }

  const entry = {
    id: uid('log'),
    habitId: habit.id,
    habitName: habit.name,
    habitIcon: habit.icon,
    stat: habit.stat,
    date: dateStr,
    xp,
    createdAt: Date.now()
  };
  if (habit.mode === 'distance_km' && distanceKm !== null) {
    entry.distanceKm = Math.round(Number(distanceKm) * 10) / 10;
  }

  app.state.logs.push(entry);
  saveState(app.state);

  const after = computeProgress(app.state, today);
  const deltaBonus =
    (after.streakBonusXp - before.streakBonusXp) +
    (after.questBonusXp - before.questBonusXp);

  sfxTap();
  buzz(18);

  const distSuffix = entry.distanceKm ? ` (${entry.distanceKm}km)` : '';
  const bonusNote = deltaBonus > 0 ? ` ＋ ボーナス${deltaBonus}XP!` : '';
  showSnackbar(`${habit.icon} ${habit.name}${distSuffix} +${xp}XP${bonusNote}`, entry.id);

  // Brief button pop feedback
  const btn = document.querySelector(`.habit-btn[data-habit-id="${habit.id}"]`);
  if (btn) {
    btn.classList.remove('is-pop');
    void btn.offsetWidth;
    btn.classList.add('is-pop');
  }

  // Trigger Level-Up Celebration if level increased
  if (after.levelInfo.level > before.levelInfo.level) {
    const newRewards = after.rewardsStatus.filter(
      (r) => r.level > before.levelInfo.level && r.level <= after.levelInfo.level
    );
    showLevelUpModal(before, after, newRewards);
  }

  renderAll();
}

function showLevelUpModal(before, after, unlockedRewards) {
  sfxLevelUp();
  buzz([30, 50, 70]);

  $('lu-prev').textContent = `Lv.${before.levelInfo.level}`;
  $('lu-next').textContent = `Lv.${after.levelInfo.level}`;
  $('levelup-heading').textContent = after.title;

  const titleBox = $('lu-title-change');
  if (after.title !== before.title) {
    titleBox.textContent = `新称号解放：「${after.title}」`;
    titleBox.classList.remove('hidden');
  } else {
    titleBox.classList.add('hidden');
  }

  const rewardsBox = $('lu-rewards-box');
  if (unlockedRewards.length > 0) {
    rewardsBox.textContent = '';
    const lead = document.createElement('div');
    lead.textContent = '🎁 現実のご褒美が解放されました！';
    rewardsBox.appendChild(lead);
    unlockedRewards.forEach((r) => {
      const line = document.createElement('div');
      line.textContent = `・Lv${r.level} ${r.title}`;
      rewardsBox.appendChild(line);
    });
    rewardsBox.classList.remove('hidden');
  } else {
    rewardsBox.classList.add('hidden');
  }

  openModal('modal-levelup');
}

function deleteLogById(logId) {
  const idx = app.state.logs.findIndex((l) => l.id === logId);
  if (idx === -1) return false;
  const [removed] = app.state.logs.splice(idx, 1);
  saveState(app.state);
  buzz(12);
  showSnackbar(`取り消しました：${removed.habitName} (-${removed.xp}XP)`);
  renderAll();
  return true;
}

function undoLatestLog() {
  if (app.state.logs.length === 0) {
    showSnackbar('取り消せる記録がありません。');
    return;
  }
  const latest = app.state.logs.reduce((best, item) =>
    (item.createdAt || 0) >= (best.createdAt || 0) ? item : best
  );
  deleteLogById(latest.id);
}

// --- Rendering Helpers ---
function renderHome(progress) {
  $('hero-level').textContent = String(progress.levelInfo.level);
  $('hero-title').textContent = progress.title;
  const clsEl = $('hero-class');
  clsEl.textContent = progress.rpgClass.name;
  clsEl.style.borderColor = `${progress.rpgClass.accent}66`;
  clsEl.style.color = progress.rpgClass.accent;

  $('hero-streak').textContent = `🔥 ${progress.streak.currentStreak}日`;
  $('hero-shields').textContent = `🛡️ ${progress.streak.shieldsHeld}/${progress.streak.maxShields}`;
  $('hero-total-xp').textContent = progress.totalXp.toLocaleString();

  $('hero-xp-progress-text').textContent =
    `${progress.levelInfo.currentLevelXp} / ${progress.levelInfo.nextLevelXp} XP`;
  $('hero-xp-remaining').textContent = `次Lvまで あと ${progress.levelInfo.remainingXp} XP`;
  $('hero-xp-bar').style.width = `${Math.round(progress.levelInfo.progress * 100)}%`;

  const nextRewardText = $('hero-next-reward-text');
  if (progress.nextReward) {
    nextRewardText.textContent =
      `次のご褒美: Lv${progress.nextReward.level} ${progress.nextReward.title}（あと ${progress.nextReward.xpRemaining} XP）`;
  } else if (progress.rewardsStatus.length > 0) {
    nextRewardText.textContent = '登録済みのご褒美をすべて解放しました！';
  } else {
    nextRewardText.textContent = '現実のご褒美を登録して目標を作ろう';
  }

  // 4-Stat Mini Grid
  const statsGrid = $('home-stats-grid');
  statsGrid.textContent = '';
  STATS.forEach((s) => {
    const info = progress.statLevels[s.key];
    const chip = document.createElement('div');
    chip.className = 'stat-chip';

    const top = document.createElement('div');
    top.className = 'stat-chip-top';
    const name = document.createElement('span');
    name.className = 'stat-chip-name';
    name.textContent = s.label;
    const lv = document.createElement('span');
    lv.className = 'stat-chip-lv';
    lv.style.color = s.color;
    lv.textContent = `Lv${info.level}`;
    top.append(name, lv);

    const track = document.createElement('div');
    track.className = 'stat-chip-track';
    const fill = document.createElement('div');
    fill.className = 'stat-chip-fill';
    fill.style.width = `${Math.round(info.progress * 100)}%`;
    fill.style.background = s.color;
    track.appendChild(fill);

    const xp = document.createElement('span');
    xp.className = 'stat-chip-xp';
    xp.textContent = `${info.xp} XP`;

    chip.append(top, track, xp);
    statsGrid.appendChild(chip);
  });

  // Target date toggle hint
  const dateHint = $('target-date-hint');
  if (app.targetMode === 'yesterday') {
    dateHint.textContent = `昨日の記録モード：${formatJpDate(getActiveLogDate())} として保存されます`;
    dateHint.classList.remove('hidden');
  } else {
    dateHint.classList.add('hidden');
  }
  $('btn-date-today').classList.toggle('is-active', app.targetMode === 'today');
  $('btn-date-yesterday').classList.toggle('is-active', app.targetMode === 'yesterday');

  // Habit grid
  const activeDate = getActiveLogDate();
  const dateLogs = progress.byDate[activeDate]?.logs || [];
  const countsForTarget = {};
  dateLogs.forEach((l) => {
    countsForTarget[l.habitId] = (countsForTarget[l.habitId] || 0) + 1;
  });

  const grid = $('habit-grid');
  grid.textContent = '';
  const visibleHabits = app.state.habits.filter((h) => !h.archived);
  visibleHabits.forEach((h) => {
    const statMeta = STAT_MAP[h.stat];
    const btn = document.createElement('button');
    btn.className = 'habit-btn';
    btn.type = 'button';
    btn.dataset.habitId = h.id;

    const top = document.createElement('div');
    top.className = 'habit-top';
    const icon = document.createElement('span');
    icon.className = 'habit-icon';
    icon.textContent = h.icon;
    top.appendChild(icon);

    const cnt = countsForTarget[h.id] || 0;
    if (cnt > 0) {
      const badge = document.createElement('span');
      badge.className = 'habit-count-badge';
      badge.textContent = `${app.targetMode === 'yesterday' ? '昨日' : '今日'} ${cnt}`;
      top.appendChild(badge);
    }

    const name = document.createElement('span');
    name.className = 'habit-name';
    name.textContent = h.name;

    const meta = document.createElement('div');
    meta.className = 'habit-meta';
    const tag = document.createElement('span');
    tag.className = 'habit-stat-tag';
    tag.style.color = statMeta.color;
    tag.style.background = statMeta.softColor;
    tag.textContent = statMeta.label;

    const xp = document.createElement('span');
    xp.className = 'habit-xp';
    xp.textContent = h.mode === 'distance_km'
      ? `${h.baseXp ?? 10}+${h.perKmXp ?? 5}/km`
      : `+${h.xp} XP`;

    meta.append(tag, xp);
    btn.append(top, name, meta);

    btn.addEventListener('click', () => {
      if (h.mode === 'distance_km') {
        openDistanceModal(h, getActiveLogDate());
      } else {
        recordHabit(h, { dateStr: getActiveLogDate() });
      }
    });
    grid.appendChild(btn);
  });
}

function renderQuests(progress) {
  const s = progress.streak;
  $('quest-streak-badge').textContent = `${s.currentStreak}日連続`;
  $('q-current-streak').textContent = `${s.currentStreak}日`;
  $('q-best-streak').textContent = `${s.bestStreak}日`;
  $('q-shields').textContent = `${s.shieldsHeld} / ${s.maxShields}`;
  $('q-streak-next').textContent = `あと ${s.daysUntilNextBonus}日`;
  const streakBarPct = s.currentStreak === 0 ? 0 : Math.round(((7 - s.daysUntilNextBonus) / 7) * 100);
  $('q-streak-bar').style.width = `${streakBarPct}%`;

  // Weekly quests
  $('q-week-key').textContent = progress.weeklyQuests.currentWeekKey;
  const qList = $('weekly-quest-list');
  qList.textContent = '';
  progress.weeklyQuests.activeQuests.forEach((q) => {
    const item = document.createElement('div');
    item.className = `quest-item${q.completed ? ' is-done' : ''}`;

    const row = document.createElement('div');
    row.className = 'quest-row';
    const name = document.createElement('span');
    name.className = 'quest-name';
    name.textContent = `${q.icon} ${q.title}`;
    const bonus = document.createElement('span');
    bonus.className = 'quest-bonus';
    bonus.textContent = q.completed ? `達成済 ✓ +${q.bonusXp}XP` : `+${q.bonusXp}XP`;
    row.append(name, bonus);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = `progress-fill${q.completed ? '' : ''}`;
    fill.style.width = `${Math.round(q.progress * 100)}%`;
    if (q.completed) fill.style.background = 'linear-gradient(90deg, #0D9488, #2DD4BF)';
    track.appendChild(fill);

    const meta = document.createElement('div');
    meta.className = 'xp-bar-meta';
    const cur = document.createElement('span');
    cur.className = 'mono-sm';
    cur.textContent = `${q.current} / ${q.target} ${q.unit}`;
    const rem = document.createElement('span');
    rem.className = 'muted-sm';
    rem.textContent = q.completed ? '今週コンプリート' : `あと ${q.remaining}${q.unit}`;
    meta.append(cur, rem);

    item.append(row, track, meta);
    qList.appendChild(item);
  });

  // Badges grouped by category
  const unlockedCount = progress.badges.filter((b) => b.unlocked).length;
  $('badge-count-pill').textContent = `${unlockedCount} / ${progress.badges.length}`;

  const container = $('badge-container');
  container.textContent = '';
  const groups = new Map();
  progress.badges.forEach((b) => {
    if (!groups.has(b.category)) groups.set(b.category, []);
    groups.get(b.category).push(b);
  });

  groups.forEach((items, cat) => {
    const wrap = document.createElement('div');
    const heading = document.createElement('h3');
    heading.className = 'badge-group-title';
    heading.textContent = cat;
    const grid = document.createElement('div');
    grid.className = 'badge-grid';

    items.forEach((b) => {
      const tile = document.createElement('div');
      tile.className = `badge-tile ${b.unlocked ? 'is-unlocked' : 'is-locked'}`;

      const icon = document.createElement('span');
      icon.className = 'badge-icon';
      icon.textContent = b.icon;
      const name = document.createElement('span');
      name.className = 'badge-name';
      name.textContent = b.label;
      const sub = document.createElement('span');
      sub.className = 'badge-sub';
      sub.textContent = b.remainingText;

      const track = document.createElement('div');
      track.className = 'badge-mini-track';
      const fill = document.createElement('div');
      fill.className = 'badge-mini-fill';
      fill.style.width = `${Math.round(b.progress * 100)}%`;
      track.appendChild(fill);

      tile.append(icon, name, sub, track);
      grid.appendChild(tile);
    });

    wrap.append(heading, grid);
    container.appendChild(wrap);
  });
}

function renderRewards(progress) {
  const nextBox = $('reward-next-box');
  if (progress.nextReward) {
    nextBox.textContent = '';
    const line1 = document.createElement('div');
    line1.style.fontWeight = '800';
    line1.style.color = '#FDE68A';
    line1.textContent = `次のご褒美：Lv${progress.nextReward.level}「${progress.nextReward.title}」`;
    const line2 = document.createElement('div');
    line2.className = 'muted-sm mono-sm';
    line2.style.marginTop = '2px';
    line2.textContent = `あと ${progress.nextReward.levelsRemaining}レベル（${progress.nextReward.xpRemaining.toLocaleString()} XP）`;
    nextBox.append(line1, line2);
  } else if (progress.rewardsStatus.length > 0) {
    nextBox.textContent = '登録されたご褒美はすべて解放済みです。新しい目標レベルを追加できます。';
  } else {
    nextBox.textContent = 'ご褒美はまだ登録されていません。「＋ 追加」から好きなレベルに設定できます。';
  }

  const list = $('reward-list');
  list.textContent = '';
  if (progress.rewardsStatus.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Lv2〜100の間で現実のご褒美を登録しましょう。';
    list.appendChild(empty);
    return;
  }

  progress.rewardsStatus.forEach((r) => {
    const card = document.createElement('article');
    card.className = `reward-card${r.unlocked ? ' is-unlocked' : ''}${r.claimed ? ' is-claimed' : ''}`;

    const top = document.createElement('div');
    top.className = 'reward-card-top';
    const lv = document.createElement('span');
    lv.className = 'reward-lv-badge';
    lv.textContent = `Lv.${r.level}`;
    const status = document.createElement('span');
    status.className = `pill ${r.claimed ? 'pill--teal' : r.unlocked ? 'pill--gold' : ''}`;
    status.textContent = r.statusLabel;
    top.append(lv, status);

    const title = document.createElement('h3');
    title.className = 'reward-title';
    title.textContent = r.title;
    card.append(top, title);

    if (r.note) {
      const note = document.createElement('p');
      note.className = 'reward-note';
      note.textContent = r.note;
      card.appendChild(note);
    }

    if (!r.unlocked) {
      const rem = document.createElement('div');
      rem.className = 'muted-sm mono-sm';
      rem.textContent = `あと ${r.xpRemaining.toLocaleString()} XP`;
      card.appendChild(rem);
    }

    const actions = document.createElement('div');
    actions.className = 'reward-actions';

    if (r.unlocked) {
      const claimBtn = document.createElement('button');
      claimBtn.type = 'button';
      claimBtn.className = r.claimed ? 'ghost-btn' : 'primary-btn primary-btn--sm primary-btn--gold';
      claimBtn.textContent = r.claimed ? '受取済を解除' : '受取済みにする';
      claimBtn.addEventListener('click', () => {
        const set = new Set(app.state.claimedRewardIds);
        if (set.has(r.id)) set.delete(r.id);
        else set.add(r.id);
        app.state.claimedRewardIds = Array.from(set);
        saveState(app.state);
        sfxTap();
        renderAll();
      });
      actions.appendChild(claimBtn);
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ghost-btn';
    editBtn.textContent = '編集';
    editBtn.addEventListener('click', () => openRewardModal(r));
    actions.appendChild(editBtn);

    card.appendChild(actions);
    list.appendChild(card);
  });
}

function buildLogRow(log) {
  const row = document.createElement('div');
  row.className = 'log-row';

  const left = document.createElement('div');
  left.className = 'log-left';
  const icon = document.createElement('span');
  icon.textContent = log.habitIcon || '✨';
  const info = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'log-name';
  name.textContent = log.distanceKm ? `${log.habitName} (${log.distanceKm}km)` : log.habitName;
  const sub = document.createElement('div');
  sub.className = 'log-sub';
  sub.textContent = STAT_MAP[log.stat]?.label || '';
  info.append(name, sub);
  left.append(icon, info);

  const right = document.createElement('div');
  right.className = 'log-right';
  const xp = document.createElement('span');
  xp.className = 'log-xp';
  xp.textContent = `+${log.xp} XP`;
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'log-del-btn';
  del.title = 'この記録を削除';
  del.setAttribute('aria-label', '削除');
  del.textContent = '✕';
  del.addEventListener('click', () => deleteLogById(log.id));
  right.append(xp, del);

  row.append(left, right);
  return row;
}

function renderHistory(progress) {
  // Month calendar
  $('cal-month-label').textContent = `${app.calYear}年${app.calMonth + 1}月`;
  const calGrid = $('cal-grid');
  calGrid.textContent = '';

  const firstDay = new Date(app.calYear, app.calMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(app.calYear, app.calMonth + 1, 0).getDate();
  const shieldedSet = new Set(progress.streak.shieldedDates);
  const todayStr = getTodayStr();

  for (let i = 0; i < startOffset; i += 1) {
    const empty = document.createElement('div');
    empty.className = 'cal-cell is-empty';
    calGrid.appendChild(empty);
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateStr = `${app.calYear}-${pad2(app.calMonth + 1)}-${pad2(d)}`;
    const dayData = progress.byDate[dateStr];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cal-cell';

    if (dayData) {
      if (dayData.totalXp >= 60) btn.classList.add('is-lv3');
      else if (dayData.totalXp >= 25) btn.classList.add('is-lv2');
      else btn.classList.add('is-lv1');
    }
    if (shieldedSet.has(dateStr)) {
      btn.classList.add('is-shielded');
    }
    if (dateStr === todayStr) btn.classList.add('is-today');
    if (dateStr === app.selectedDate) btn.classList.add('is-selected');

    btn.textContent = String(d);
    if (shieldedSet.has(dateStr)) {
      const dot = document.createElement('span');
      dot.className = 'cal-shield-dot';
      dot.textContent = '🛡';
      btn.appendChild(dot);
    }
    btn.addEventListener('click', () => {
      app.selectedDate = dateStr;
      renderHistory(computeProgress(app.state, getTodayStr()));
    });
    calGrid.appendChild(btn);
  }

  // Selected day details
  $('cal-selected-date').textContent = formatJpDate(app.selectedDate);
  const selData = progress.byDate[app.selectedDate];
  const selLogsEl = $('cal-selected-logs');
  selLogsEl.textContent = '';

  if (selData && selData.logs.length > 0) {
    $('cal-selected-summary').textContent = `${selData.count}件 · 合計 +${selData.totalXp} XP`;
    selData.logs
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .forEach((log) => selLogsEl.appendChild(buildLogRow(log)));
  } else {
    $('cal-selected-summary').textContent = shieldedSet.has(app.selectedDate)
      ? '休息シールドで連続記録を保護した日'
      : 'この日の記録はありません';
  }

  // Aggregates + Radar
  document.querySelectorAll('.agg-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.period === app.aggPeriod);
  });
  const agg = computeAggregates(app.state.logs, app.aggPeriod, getTodayStr());
  $('agg-total-xp').textContent = agg.totalXp.toLocaleString();
  $('agg-count').textContent = `${agg.actionCount}回`;
  $('agg-run-km').textContent = `${agg.runKm}km`;

  const radarWrap = $('radar-container');
  radarWrap.textContent = '';
  radarWrap.appendChild(renderRadarSvg(progress.statLevels, agg.statXp));

  const breakdown = $('agg-stat-bars');
  breakdown.textContent = '';
  const maxStat = Math.max(10, ...Object.values(agg.statXp));
  STATS.forEach((s) => {
    const val = agg.statXp[s.key] || 0;
    const row = document.createElement('div');
    row.className = 'break-row';
    const meta = document.createElement('div');
    meta.className = 'break-meta';
    const label = document.createElement('span');
    label.textContent = `${s.label}`;
    label.style.color = s.color;
    const num = document.createElement('span');
    num.className = 'mono-sm';
    num.textContent = `${val} XP`;
    meta.append(label, num);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${Math.round((val / maxStat) * 100)}%`;
    fill.style.background = s.color;
    track.appendChild(fill);
    row.append(meta, track);
    breakdown.appendChild(row);
  });

  // Daily History list
  const histEl = $('history-log-list');
  histEl.textContent = '';
  const datesDesc = Object.keys(progress.byDate).sort().reverse().slice(0, 30);
  if (datesDesc.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'まだ記録がありません。ホームタブから最初の行動をタップしてみましょう。';
    histEl.appendChild(empty);
  } else {
    datesDesc.forEach((dateStr) => {
      const grpData = progress.byDate[dateStr];
      const grp = document.createElement('div');
      grp.className = 'history-day-group';
      const head = document.createElement('div');
      head.className = 'history-day-head';
      const dLabel = document.createElement('span');
      dLabel.textContent = formatJpDate(dateStr);
      const dSum = document.createElement('span');
      dSum.textContent = `+${grpData.totalXp} XP`;
      head.append(dLabel, dSum);
      grp.appendChild(head);

      grpData.logs
        .slice()
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .forEach((log) => grp.appendChild(buildLogRow(log)));
      histEl.appendChild(grp);
    });
  }
}

function renderSettingsHabitList() {
  const wrap = $('settings-habit-manage');
  wrap.textContent = '';
  app.state.habits
    .filter((h) => !h.archived)
    .forEach((h) => {
      const row = document.createElement('div');
      row.className = 'manage-row';
      const left = document.createElement('span');
      left.textContent = `${h.icon} ${h.name}`;
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'ghost-btn';
      edit.textContent = '編集';
      edit.addEventListener('click', () => {
        closeModal('modal-settings');
        openHabitModal(h);
      });
      row.append(left, edit);
      wrap.appendChild(row);
    });
}

function renderSfxToggle() {
  const on = app.state.settings.sfx;
  $('icon-sfx-on').classList.toggle('hidden', !on);
  $('icon-sfx-off').classList.toggle('hidden', on);
  $('setting-sfx').checked = on;
  $('setting-haptics').checked = app.state.settings.haptics;
}

function renderAll() {
  const progress = computeProgress(app.state, getTodayStr());
  renderSfxToggle();
  renderHome(progress);
  renderQuests(progress);
  renderRewards(progress);
  renderHistory(progress);
}

// --- Modal Controllers ---
function openDistanceModal(habit, dateStr) {
  app.activeDistHabitId = habit.id;
  app.activeDistDate = dateStr;
  $('dist-modal-title').textContent = `${habit.icon} ${habit.name}を記録`;
  $('dist-date-label').textContent = `記録日：${formatJpDate(dateStr)}`;

  const presetRow = $('dist-preset-row');
  presetRow.textContent = '';
  const presets = habit.presets || [1, 3, 5, 10];
  presets.forEach((km) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset-btn';
    b.textContent = `${km}km`;
    b.addEventListener('click', () => {
      $('dist-input').value = String(km);
      updateDistancePreview(habit);
      presetRow.querySelectorAll('.preset-btn').forEach((x) => x.classList.remove('is-active'));
      b.classList.add('is-active');
    });
    presetRow.appendChild(b);
  });

  $('dist-input').value = String(presets.includes(5) ? 5 : presets[0]);
  updateDistancePreview(habit);
  presetRow.querySelectorAll('.preset-btn').forEach((b) => {
    b.classList.toggle('is-active', b.textContent === `${$('dist-input').value}km`);
  });

  openModal('modal-distance');
}

function updateDistancePreview(habit) {
  const km = Math.max(0, Number($('dist-input').value) || 0);
  const baseXp = habit.baseXp ?? 10;
  const perKm = habit.perKmXp ?? 5;
  const distXp = Math.round(perKm * km);
  const total = calcHabitXp(habit, km);
  $('dist-preview-formula').textContent = `基礎 ${baseXp} + 距離 ${distXp} (${km}km)`;
  $('dist-preview-total').textContent = `+${total} XP`;
}

function openDateLogModal(dateStr) {
  $('date-log-title').textContent = 'この日に記録を追加';
  $('date-log-sub').textContent = formatJpDate(dateStr);
  const list = $('date-log-list');
  list.textContent = '';
  app.state.habits
    .filter((h) => !h.archived)
    .forEach((h) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-row';
      const left = document.createElement('span');
      left.textContent = `${h.icon} ${h.name}`;
      const right = document.createElement('span');
      right.className = 'habit-xp';
      right.textContent = h.mode === 'distance_km' ? '距離を選択' : `+${h.xp} XP`;
      btn.append(left, right);
      btn.addEventListener('click', () => {
        closeModal('modal-date-log');
        if (h.mode === 'distance_km') {
          openDistanceModal(h, dateStr);
        } else {
          recordHabit(h, { dateStr });
        }
      });
      list.appendChild(btn);
    });
  openModal('modal-date-log');
}

function renderIconPicker() {
  const picker = $('habit-icon-picker');
  picker.textContent = '';
  CUSTOM_ICON_CHOICES.forEach((icon) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `icon-pick-btn${app.pickedIcon === icon ? ' is-active' : ''}`;
    btn.textContent = icon;
    btn.addEventListener('click', () => {
      app.pickedIcon = icon;
      renderIconPicker();
    });
    picker.appendChild(btn);
  });
}

function syncHabitModeFields() {
  const isKm = $('habit-mode').value === 'distance_km';
  $('habit-xp-count-wrap').classList.toggle('hidden', isKm);
  $('habit-xp-km-wrap').classList.toggle('hidden', !isKm);
}

function openHabitModal(habit = null) {
  if (habit) {
    $('habit-modal-title').textContent = '行動を編集';
    $('habit-edit-id').value = habit.id;
    $('habit-name').value = habit.name;
    $('habit-stat').value = habit.stat;
    $('habit-mode').value = habit.mode;
    $('habit-xp').value = String(habit.xp || 10);
    $('habit-base-xp').value = String(habit.baseXp ?? 10);
    $('habit-per-km-xp').value = String(habit.perKmXp ?? 5);
    app.pickedIcon = habit.icon || CUSTOM_ICON_CHOICES[0];
    $('btn-habit-delete').classList.toggle('hidden', false);
  } else {
    $('habit-modal-title').textContent = 'カスタム行動を追加';
    $('habit-edit-id').value = '';
    $('habit-name').value = '';
    $('habit-stat').value = 'life';
    $('habit-mode').value = 'count';
    $('habit-xp').value = '10';
    $('habit-base-xp').value = '10';
    $('habit-per-km-xp').value = '5';
    app.pickedIcon = CUSTOM_ICON_CHOICES[0];
    $('btn-habit-delete').classList.add('hidden');
  }
  syncHabitModeFields();
  renderIconPicker();
  openModal('modal-habit');
}

function openRewardModal(reward = null) {
  if (reward) {
    $('reward-modal-title').textContent = 'ご褒美を編集';
    $('reward-edit-id').value = reward.id;
    $('reward-level').value = String(reward.level);
    $('reward-title').value = reward.title;
    $('reward-note').value = reward.note || '';
    $('btn-reward-delete').classList.remove('hidden');
  } else {
    const progress = computeProgress(app.state, getTodayStr());
    $('reward-modal-title').textContent = '現実のご褒美を登録';
    $('reward-edit-id').value = '';
    $('reward-level').value = String(Math.min(100, Math.max(2, progress.levelInfo.level + 2)));
    $('reward-title').value = '';
    $('reward-note').value = '';
    $('btn-reward-delete').classList.add('hidden');
  }
  openModal('modal-reward');
}

function switchTab(tab) {
  app.activeTab = tab;
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('is-active', p.id === `tab-${tab}`);
  });
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.tab === tab);
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// --- Event Binding ---
function bindEvents() {
  // Bottom nav
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Hero next reward jump
  $('hero-next-reward').addEventListener('click', () => switchTab('rewards'));

  // Today / Yesterday toggle
  $('btn-date-today').addEventListener('click', () => {
    app.targetMode = 'today';
    renderHome(computeProgress(app.state, getTodayStr()));
  });
  $('btn-date-yesterday').addEventListener('click', () => {
    app.targetMode = 'yesterday';
    renderHome(computeProgress(app.state, getTodayStr()));
  });

  // Header controls
  $('btn-sfx').addEventListener('click', () => {
    app.state.settings.sfx = !app.state.settings.sfx;
    saveState(app.state);
    renderSfxToggle();
    if (app.state.settings.sfx) sfxTap();
  });
  $('btn-settings').addEventListener('click', () => {
    renderSettingsHabitList();
    renderSfxToggle();
    openModal('modal-settings');
  });

  // Add buttons
  $('btn-add-habit').addEventListener('click', () => openHabitModal(null));
  $('btn-add-reward').addEventListener('click', () => openRewardModal(null));

  // Distance modal
  $('dist-input').addEventListener('input', () => {
    const h = getHabitById(app.state.habits, app.activeDistHabitId);
    if (h) updateDistancePreview(h);
  });
  $('btn-dist-submit').addEventListener('click', () => {
    const h = getHabitById(app.state.habits, app.activeDistHabitId);
    const km = Number($('dist-input').value);
    if (!h || !Number.isFinite(km) || km <= 0) {
      showSnackbar('0より大きい距離を入力してください。');
      return;
    }
    closeModal('modal-distance');
    recordHabit(h, { dateStr: app.activeDistDate || getActiveLogDate(), distanceKm: km });
  });

  // Calendar nav
  $('btn-cal-prev').addEventListener('click', () => {
    app.calMonth -= 1;
    if (app.calMonth < 0) {
      app.calMonth = 11;
      app.calYear -= 1;
    }
    renderHistory(computeProgress(app.state, getTodayStr()));
  });
  $('btn-cal-next').addEventListener('click', () => {
    app.calMonth += 1;
    if (app.calMonth > 11) {
      app.calMonth = 0;
      app.calYear += 1;
    }
    renderHistory(computeProgress(app.state, getTodayStr()));
  });
  $('btn-log-on-selected').addEventListener('click', () => openDateLogModal(app.selectedDate));

  // Aggregate period tabs
  document.querySelectorAll('.agg-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.aggPeriod = btn.dataset.period;
      renderHistory(computeProgress(app.state, getTodayStr()));
    });
  });

  // Undo actions
  $('btn-undo-last').addEventListener('click', undoLatestLog);
  $('snackbar-undo').addEventListener('click', () => {
    if (app.lastAddedLogId) {
      deleteLogById(app.lastAddedLogId);
      app.lastAddedLogId = null;
    }
  });

  // Habit form
  $('habit-mode').addEventListener('change', syncHabitModeFields);
  $('form-habit').addEventListener('submit', (e) => {
    e.preventDefault();
    const editId = $('habit-edit-id').value;
    const name = $('habit-name').value.trim();
    if (!name) return;
    const mode = $('habit-mode').value;
    const stat = $('habit-stat').value;

    const payload = {
      id: editId || uid('habit'),
      name,
      icon: app.pickedIcon || '🎯',
      stat,
      mode,
      xp: Math.max(1, Math.min(500, Math.round(Number($('habit-xp').value) || 10))),
      unitLabel: mode === 'distance_km' ? 'km' : '1回',
      isBuiltIn: false,
      archived: false
    };
    if (mode === 'distance_km') {
      payload.baseXp = Math.max(0, Math.min(200, Math.round(Number($('habit-base-xp').value) || 10)));
      payload.perKmXp = Math.max(1, Math.min(100, Math.round(Number($('habit-per-km-xp').value) || 5)));
      payload.presets = [1, 3, 5, 10];
    }

    if (editId) {
      const idx = app.state.habits.findIndex((h) => h.id === editId);
      if (idx !== -1) {
        payload.isBuiltIn = app.state.habits[idx].isBuiltIn;
        app.state.habits[idx] = payload;
      }
    } else {
      app.state.habits.push(payload);
    }
    saveState(app.state);
    closeModal('modal-habit');
    showSnackbar(`行動「${payload.name}」を保存しました`);
    renderAll();
  });

  $('btn-habit-delete').addEventListener('click', () => {
    const editId = $('habit-edit-id').value;
    if (!editId) return;
    const target = getHabitById(app.state.habits, editId);
    if (!target) return;
    target.archived = true;
    saveState(app.state);
    closeModal('modal-habit');
    showSnackbar(`「${target.name}」を非表示にしました`);
    renderAll();
  });

  // Reward form
  $('form-reward').addEventListener('submit', (e) => {
    e.preventDefault();
    const editId = $('reward-edit-id').value;
    const level = Math.max(2, Math.min(100, Math.round(Number($('reward-level').value) || 2)));
    const title = $('reward-title').value.trim();
    const note = $('reward-note').value.trim();
    if (!title) return;

    if (editId) {
      const idx = app.state.rewards.findIndex((r) => r.id === editId);
      if (idx !== -1) {
        app.state.rewards[idx] = { ...app.state.rewards[idx], level, title, note };
      }
    } else {
      app.state.rewards.push({ id: uid('reward'), level, title, note });
    }
    saveState(app.state);
    closeModal('modal-reward');
    showSnackbar(`ご褒美「${title}」を保存しました`);
    renderAll();
  });

  $('btn-reward-delete').addEventListener('click', () => {
    const editId = $('reward-edit-id').value;
    if (!editId) return;
    app.state.rewards = app.state.rewards.filter((r) => r.id !== editId);
    app.state.claimedRewardIds = app.state.claimedRewardIds.filter((id) => id !== editId);
    saveState(app.state);
    closeModal('modal-reward');
    showSnackbar('ご褒美を削除しました');
    renderAll();
  });

  // Level-up OK
  $('btn-levelup-ok').addEventListener('click', () => closeModal('modal-levelup'));

  // Settings toggles
  $('setting-sfx').addEventListener('change', (e) => {
    app.state.settings.sfx = e.target.checked;
    saveState(app.state);
    renderSfxToggle();
  });
  $('setting-haptics').addEventListener('change', (e) => {
    app.state.settings.haptics = e.target.checked;
    saveState(app.state);
  });

  // Export JSON
  $('btn-export-json').addEventListener('click', () => {
    const json = exportBackupJson(app.state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `habit-quest-backup-${getTodayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showSnackbar('バックアップJSONを保存しました');
  });

  // Import JSON
  $('btn-import-json').addEventListener('click', () => $('input-import-file').click());
  $('input-import-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseBackupJson(String(reader.result || ''));
      if (!res.ok) {
        showSnackbar(`復元失敗：${res.error}`);
        return;
      }
      const ok = window.confirm(
        `バックアップ（記録${res.summary.logsCount}件・行動${res.summary.habitsCount}件・ご褒美${res.summary.rewardsCount}件）で現在のデータを上書き復元しますか？`
      );
      if (!ok) return;
      app.state = res.state;
      saveState(app.state);
      closeModal('modal-settings');
      renderAll();
      showSnackbar('バックアップを復元しました');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });

  // Guarded reset
  $('btn-reset-data').addEventListener('click', () => {
    const ok = window.confirm('すべての記録・カスタム行動・ご褒美を初期化します。よろしいですか？（事前にJSON保存を推奨）');
    if (!ok) return;
    app.state = cloneDefaults();
    saveState(app.state);
    closeModal('modal-settings');
    renderAll();
    showSnackbar('データを初期化しました');
  });

  // Close buttons & backdrop clicks
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.add('hidden');
    });
  });

  // ESC closes open modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
    }
  });

  window.addEventListener('online', updateOfflineBadge);
  window.addEventListener('offline', updateOfflineBadge);
}

// --- Service Worker Registration ---
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register('./sw.js')
    .then(() => {
      app.swReady = true;
      updateOfflineBadge();
    })
    .catch(() => {
      app.swReady = false;
      updateOfflineBadge();
    });
}

// --- Init ---
bindEvents();
renderAll();
updateOfflineBadge();
registerServiceWorker();
