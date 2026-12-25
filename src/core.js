// src/core.js — чистая логика ленты: без DOM, без localStorage, всё под node --test.
// Нормализация записей, ключи карточек, порядок ленты, URL плеера, условие стопа клипа.

/** Приводит запись videos.json к внутреннему виду (обратная совместимость со старыми записями). */
export function normalizeVideo(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const provider = raw.provider === 'youtube' ? 'youtube' : 'rutube';
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const duration = num(raw.duration) || 0;
  const clips = Array.isArray(raw.clips)
    ? raw.clips
        .filter((c) => c && Number.isFinite(c.start) && Number.isFinite(c.end)
          && c.start >= 0 && c.end > c.start && c.end <= duration)
        .map((c) => ({
          start: c.start,
          end: c.end,
          type: c.type || 'demo',
          title: c.title || '',
          origin: c.origin === 'vlm' ? 'vlm' : 'manual',
          reviewed: c.reviewed !== false,
        }))
    : [];
  return {
    id: String(raw.id),
    provider,
    title: String(raw.title || ''),
    source: String(raw.source || (provider === 'rutube' ? 'Rutube' : 'YouTube')),
    duration,
    poster: typeof raw.poster === 'string' ? raw.poster : '',
    rank: num(raw.rank) ?? 0,
    ageMin: num(raw.age_min) ?? null,
    topics: Array.isArray(raw.topics) ? raw.topics.filter((t) => typeof t === 'string' && t) : [],
    questions: Array.isArray(raw.questions) ? raw.questions.filter((q) => typeof q === 'string' && q) : [],
    clips,
  };
}

/** Ключ карточки: видео без клипов → id; клип → id#N. */
export function cardKey(video, clipIndex = null) {
  return clipIndex == null ? video.id : `${video.id}#${clipIndex}`;
}

/** Карточки ленты: видео без клипов = одна карточка, с клипами = карточка на клип. */
export function cardsFromVideos(videos) {
  const cards = [];
  for (const v of videos) {
    const visible = (v.clips || [])
      .map((clip, i) => ({ clip, i }))
      .filter(({ clip }) => !(clip.origin === 'vlm' && clip.reviewed === false));
    if (visible.length === 0) {
      cards.push({ key: v.id, video: v, clip: null, clipIndex: -1 });
    } else {
      for (const { clip, i } of visible) cards.push({ key: cardKey(v, i), video: v, clip, clipIndex: i });
    }
  }
  return cards;
}

/** URL встраиваемого плеера. Rutube — play/embed + autoplay + t; YouTube — embed + autoplay. */
export function buildEmbedUrl(video, { startSec = 0 } = {}) {
  const start = Math.max(0, Math.floor(Number(startSec) || 0));
  if (video.provider === 'youtube') {
    const p = new URLSearchParams({ autoplay: '1', enablejsapi: '1' });
    if (start > 0) p.set('start', String(start));
    return `https://www.youtube.com/embed/${video.id}?${p.toString()}`;
  }
  const p = new URLSearchParams({ autoplay: 'true' });
  if (start > 0) p.set('t', String(start));
  return `https://rutube.ru/play/embed/${video.id}?${p.toString()}`;
}

/** Пора ли останавливать клип: только в режиме «коротко» и по времени плеера. */
export function shouldStopAt(clip, mode, t) {
  if (!clip || mode === 'full') return false;
  return Number.isFinite(t) && t >= clip.end - 0.3;
}

/**
 * Подсказка поверх видео в ландшафте (там только видео, кнопок нет — они в портрете).
 * Пустая строка = не показывать (идёт просмотр).
 */
export function landscapeHint(phase, mode) {
  switch (phase) {
    case 'idle': return 'Поверни телефон — там кнопки';
    case 'loading': return 'Загружаем…';
    case 'ended': return mode === 'short'
      ? 'Клип закончился · поверни телефон → «Дальше»'
      : 'Ролик закончился · поверни телефон → «Дальше»';
    case 'error': return 'Не получилось загрузить · поверни телефон → «Дальше»';
    default: return '';
  }
}

/** Доля просмотренного: для клипа — от длины клипа, для ролика — от длительности. */
export function watchedRatio(card, t) {
  if (!card) return 0;
  if (card.clip) {
    const len = Math.max(1, card.clip.end - card.clip.start);
    return Math.max(0, Math.min(1, (t - card.clip.start) / len));
  }
  const d = Math.max(1, card.video.duration || 1);
  return Math.max(0, Math.min(1, t / d));
}

/** FNV-1a: строковый ключ → 32-бит число (для дневного сида). */
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Детерминированный ГПСЧ. */
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Меняет местами соседей одной темы: подряд не должно идти двух роликов про одно и то же. */
export function diversifyByTopic(cards) {
  const rest = cards.slice();
  const out = [];
  while (rest.length) {
    const prev = out.length ? (out[out.length - 1].video.topics[0] || '') : '';
    let idx = 0;
    if (prev) {
      const j = rest.findIndex((c) => (c.video.topics[0] || '') !== prev);
      if (j > 0) idx = j;
    }
    out.push(rest.splice(idx, 1)[0]);
  }
  return out;
}

/**
 * Порядок ленты (считается один раз при загрузке):
 *   - фильтр по возрасту профиля (age_min <= maxAgeMin);
 *   - непросмотренные по рангу (rank ↓), верхушка перемешана дневным сидом;
 *   - тематическое разнообразие (соседи не из одной темы);
 *   - просмотренные — в хвост, давно смотренные выше;
 *   - «бесконечность» — цикл по этому массиву (см. main.js).
 */
export function buildFeed(videos, progress, {
  profileId = 'son',
  maxAgeMin = null,
  today = '',
  topShuffleN = 12,
} = {}) {
  const prof = (progress && progress.profiles && progress.profiles[profileId]) || {};
  const watched = prof.watched || {};
  const isDone = (c) => !!(watched[c.key] && watched[c.key].completed);

  const eligible = cardsFromVideos(videos).filter(
    (c) => maxAgeMin == null || c.video.ageMin == null || c.video.ageMin <= maxAgeMin,
  );

  const unwatched = eligible.filter((c) => !isDone(c)).sort((a, b) => {
    if (b.video.rank !== a.video.rank) return b.video.rank - a.video.rank;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
  const done = eligible
    .filter(isDone)
    .sort((a, b) => String(watched[a.key]?.lastWatchedAt || '')
      .localeCompare(String(watched[b.key]?.lastWatchedAt || '')) || (a.key < b.key ? -1 : 1));

  const rng = mulberry32(hashString(`${profileId}|${today}`));
  const n = Math.max(0, Math.min(topShuffleN, unwatched.length));
  const top = shuffleInPlace(unwatched.slice(0, n), rng);
  const ordered = diversifyByTopic([...top, ...unwatched.slice(n)]);
  return [...ordered, ...done];
}
