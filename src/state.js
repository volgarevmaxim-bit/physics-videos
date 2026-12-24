// src/state.js — прогресс и обратная связь в localStorage (без бэкенда).
// Ключ watched: id видео (карточка-ролик) или id#N (карточка-клип).
// completed — пессиматор для ротации; liked / quizDone / fullWatched — для родителя;
// points — очки факультета (геймификация).

const STORAGE_KEY = 'physicsVideosProgress';
const PROFILE_KEY = 'currentProfileId';

export const POINTS = { completed: 5, liked: 10, quiz: 10 };

function nowISO() {
  return new Date().toISOString();
}

/** Load progress from localStorage. Returns { profiles: {} } on miss or corruption. */
export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.profiles) return parsed;
    }
  } catch (e) {
    // corrupt data — reset
  }
  return { profiles: {} };
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch (e) {
    // localStorage может быть недоступен (private mode) — не роняем приложение
  }
}

/** Профиль в прогрессе (создаёт при отсутствии). */
export function getProfileProgress(progress, profileId) {
  if (!progress.profiles) progress.profiles = {};
  if (!progress.profiles[profileId]) progress.profiles[profileId] = { watched: {} };
  const prof = progress.profiles[profileId];
  if (!prof.watched) prof.watched = {};
  return prof;
}

function ensureEntry(prof, key) {
  if (!prof.watched[key]) {
    // Полная форма записи с рождения — соответствует progress.schema.json
    prof.watched[key] = { viewCount: 0, completed: false, lastWatchedAt: nowISO(), rating: null };
  }
  return prof.watched[key];
}

/** Отметить показ карточки: viewCount++, lastWatchedAt = now. */
export function recordView(progress, profileId, key) {
  const prof = getProfileProgress(progress, profileId);
  const e = ensureEntry(prof, key);
  e.viewCount = (e.viewCount || 0) + 1;
  e.lastWatchedAt = nowISO();
  return e;
}

/** Досмотрел карточку (≥90%): +5 очков один раз. Возвращает начисленное (0 если уже было). */
export function markCompleted(progress, profileId, key) {
  const prof = getProfileProgress(progress, profileId);
  const e = ensureEntry(prof, key);
  if (e.completed) return 0;
  e.completed = true;
  e.lastWatchedAt = nowISO();
  return addPoints(progress, profileId, POINTS.completed);
}

/** Досмотрел полный ролик (≥90% длительности) — для родителя, без очков. */
export function markFullWatched(progress, profileId, key) {
  const prof = getProfileProgress(progress, profileId);
  const e = ensureEntry(prof, key);
  e.fullWatched = true;
  return e;
}

/** Ответ на вопрос квиза отмечен: +10 очков один раз. */
export function markQuizDone(progress, profileId, key) {
  const prof = getProfileProgress(progress, profileId);
  const e = ensureEntry(prof, key);
  if (e.quizDone) return 0;
  e.quizDone = true;
  return addPoints(progress, profileId, POINTS.quiz);
}

/** «Волшебно» / «Не зашло»: liked = true|false; +10 очков за первое «Волшебно». */
export function setLiked(progress, profileId, key, value) {
  const prof = getProfileProgress(progress, profileId);
  const e = ensureEntry(prof, key);
  e.liked = !!value;
  let added = 0;
  if (value && !e.likeBonus) {
    e.likeBonus = true;
    added = addPoints(progress, profileId, POINTS.liked);
  }
  return added;
}

export function addPoints(progress, profileId, n) {
  const prof = getProfileProgress(progress, profileId);
  prof.points = (prof.points || 0) + n;
  return n;
}

export function getPoints(progress, profileId) {
  const prof = progress.profiles && progress.profiles[profileId];
  return prof && Number.isFinite(prof.points) ? prof.points : 0;
}

export function getEntry(progress, profileId, key) {
  const prof = progress.profiles && progress.profiles[profileId];
  return prof && prof.watched ? prof.watched[key] || null : null;
}

export function isCompleted(progress, profileId, key) {
  const e = getEntry(progress, profileId, key);
  return !!(e && e.completed);
}

/** Активный профиль (persisted). */
export function getCurrentProfileId() {
  try { return localStorage.getItem(PROFILE_KEY); } catch (e) { return null; }
}

export function setCurrentProfileId(id) {
  try { localStorage.setItem(PROFILE_KEY, id); } catch (e) { /* noop */ }
}
