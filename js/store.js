import {
  DEFAULT_HABITS,
  DEFAULT_REWARDS,
  SCHEMA_VERSION,
  STAT_MAP,
  STORAGE_KEY
} from './constants.js';
import { formatDateLocal } from './rpg.js';

export function cloneDefaults() {
  return {
    schemaVersion: SCHEMA_VERSION,
    habits: DEFAULT_HABITS.map((h) => ({ ...h, presets: h.presets ? [...h.presets] : undefined })),
    rewards: DEFAULT_REWARDS.map((r) => ({ ...r })),
    claimedRewardIds: [],
    logs: [],
    settings: {
      sfx: true,
      haptics: true
    }
  };
}

function normalizeHabit(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const name = String(raw.name || '').trim();
  const stat = STAT_MAP[raw.stat] ? raw.stat : null;
  if (!id || !name || !stat) return null;
  const mode = raw.mode === 'distance_km' ? 'distance_km' : 'count';
  const base = {
    id,
    name: name.slice(0, 24),
    icon: String(raw.icon || '🎯').slice(0, 4),
    stat,
    mode,
    xp: Math.max(1, Math.min(500, Math.round(Number(raw.xp) || 10))),
    unitLabel: String(raw.unitLabel || (mode === 'distance_km' ? 'km' : '1回')).slice(0, 10),
    isBuiltIn: Boolean(raw.isBuiltIn),
    archived: Boolean(raw.archived)
  };
  if (mode === 'distance_km') {
    base.baseXp = Math.max(0, Math.min(200, Math.round(Number(raw.baseXp ?? 10))));
    base.perKmXp = Math.max(1, Math.min(100, Math.round(Number(raw.perKmXp ?? 5))));
    base.presets = Array.isArray(raw.presets) && raw.presets.length > 0
      ? raw.presets.map((p) => Number(p)).filter((p) => p > 0 && p <= 200).slice(0, 5)
      : [1, 3, 5, 10];
  }
  return base;
}

function normalizeReward(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const title = String(raw.title || '').trim();
  const level = Math.round(Number(raw.level));
  if (!id || !title || !Number.isFinite(level) || level < 2 || level > 100) return null;
  return {
    id,
    level,
    title: title.slice(0, 40),
    note: String(raw.note || '').trim().slice(0, 80)
  };
}

function normalizeLog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const habitId = String(raw.habitId || '').trim();
  const date = String(raw.date || '').trim();
  const stat = STAT_MAP[raw.stat] ? raw.stat : null;
  const xp = Math.round(Number(raw.xp));
  if (!id || !habitId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !stat || !Number.isFinite(xp) || xp < 0) {
    return null;
  }
  const entry = {
    id,
    habitId,
    habitName: String(raw.habitName || habitId).slice(0, 30),
    habitIcon: String(raw.habitIcon || '✨').slice(0, 4),
    stat,
    date,
    xp,
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now()
  };
  if (raw.distanceKm !== undefined && raw.distanceKm !== null) {
    const km = Math.round(Number(raw.distanceKm) * 10) / 10;
    if (Number.isFinite(km) && km > 0) entry.distanceKm = km;
  }
  return entry;
}

export function normalizeState(raw) {
  const defaults = cloneDefaults();
  if (!raw || typeof raw !== 'object') return defaults;

  const rawVersion = Number(raw.schemaVersion) || 1;
  let habits = Array.isArray(raw.habits)
    ? raw.habits.map(normalizeHabit).filter(Boolean)
    : [];

  if (rawVersion < SCHEMA_VERSION) {
    const customHabits = habits.filter((h) => !h.isBuiltIn);
    habits = [...defaults.habits, ...customHabits];
  }

  const rewards = Array.isArray(raw.rewards)
    ? raw.rewards.map(normalizeReward).filter(Boolean)
    : defaults.rewards;
  const logs = Array.isArray(raw.logs)
    ? raw.logs.map(normalizeLog).filter(Boolean)
    : [];
  const claimedRewardIds = Array.isArray(raw.claimedRewardIds)
    ? Array.from(new Set(raw.claimedRewardIds.map((x) => String(x))))
    : [];

  return {
    schemaVersion: SCHEMA_VERSION,
    habits: habits.length > 0 ? habits : defaults.habits,
    rewards,
    claimedRewardIds,
    logs,
    settings: {
      sfx: raw.settings?.sfx !== undefined ? Boolean(raw.settings.sfx) : true,
      haptics: raw.settings?.haptics !== undefined ? Boolean(raw.settings.haptics) : true
    }
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefaults();
    const parsed = JSON.parse(raw);
    const normalized = normalizeState(parsed);
    if ((Number(parsed?.schemaVersion) || 1) < SCHEMA_VERSION) {
      saveState(normalized);
    }
    return normalized;
  } catch {
    return cloneDefaults();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportBackupJson(state) {
  const payload = {
    schemaVersion: SCHEMA_VERSION,
    app: 'HABIT_QUEST',
    exportedAt: new Date().toISOString(),
    data: state
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: 'バックアップファイルが空です。' };
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSONの形式が正しくありません。' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'データ構造を認識できませんでした。' };
  }
  const source = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (!Array.isArray(source.logs) || !Array.isArray(source.habits)) {
    return { ok: false, error: 'HABIT QUESTのバックアップ形式ではありません（logs/habitsが見つかりません）。' };
  }
  const state = normalizeState(source);
  return {
    ok: true,
    state,
    summary: {
      logsCount: state.logs.length,
      habitsCount: state.habits.length,
      rewardsCount: state.rewards.length,
      exportedAt: parsed.exportedAt || formatDateLocal()
    }
  };
}
