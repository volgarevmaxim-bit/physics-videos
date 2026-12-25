// scripts/unit.test.mjs — юнит-тесты чистой логики ленты (node --test).
// Покрывают: нормализацию записей, ключи карточек, URL плеера, условие стопа клипа,
// порядок ленты (возраст, ранг, дневной сид, темы, просмотренные в хвост),
// прогресс/очки, парсер CSV импортёра.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeVideo, cardKey, cardsFromVideos, buildEmbedUrl, shouldStopAt,
  watchedRatio, buildFeed, diversifyByTopic, hashString, mulberry32, landscapeHint,
} from '../src/core.js';
import {
  recordView, markCompleted, markQuizDone, setLiked, getPoints, getEntry, POINTS,
} from '../src/state.js';
import { parseCsv, normTitle } from './import-videos.mjs';

const RID = '8b7d93e0affeb91dee75ab682befc52e';
const RID2 = 'ae7e47f99eeb117cd5fe58adb00a37e2';
const RID3 = 'a7456f6195cffc787d8794d2e927c923';

function vid(over = {}) {
  return {
    id: RID, provider: 'rutube', title: 'Тест', source: 'GetAClass', duration: 300,
    poster: 'https://pic.rtbcdn.ru/x.jpg', rank: 5, age_min: 9, topics: ['t1'], clips: [], ...over,
  };
}

const emptyProgress = () => ({ profiles: {} });

// ---------- normalizeVideo ----------

test('normalizeVideo: старая запись без новых полей читается', () => {
  const v = normalizeVideo({ id: RID, title: 'Летающая гречка', duration: 258, questions: ['Почему?'] });
  assert.equal(v.provider, 'rutube');
  assert.deepEqual(v.clips, []);
  assert.equal(v.ageMin, null);
  assert.equal(v.source, 'Rutube');
  assert.deepEqual(v.questions, ['Почему?']);
  assert.equal(v.poster, '');
});

test('normalizeVideo: новые поля маппятся', () => {
  const v = normalizeVideo(vid({ clips: [{ start: 10, end: 20, origin: 'manual', reviewed: true, title: 'Опыт' }] }));
  assert.equal(v.ageMin, 9);
  assert.equal(v.rank, 5);
  assert.deepEqual(v.topics, ['t1']);
  assert.equal(v.clips.length, 1);
  assert.equal(v.clips[0].title, 'Опыт');
  assert.equal(v.clips[0].type, 'demo');
});

test('normalizeVideo: битые клипы (вне duration / end<=start) отбрасываются', () => {
  const v = normalizeVideo(vid({
    duration: 100,
    clips: [
      { start: 10, end: 50, origin: 'manual', reviewed: true },
      { start: 60, end: 200, origin: 'manual', reviewed: true }, // end > duration
      { start: 70, end: 70, origin: 'manual', reviewed: true },  // пустой
      { start: -5, end: 30, origin: 'manual', reviewed: true },  // отрицательный
    ],
  }));
  assert.equal(v.clips.length, 1);
  assert.equal(v.clips[0].start, 10);
});

// ---------- ключи и карточки ----------

test('cardKey: без клипа — id, с клипом — id#N', () => {
  assert.equal(cardKey({ id: RID }), RID);
  assert.equal(cardKey({ id: RID }, 0), `${RID}#0`);
  assert.equal(cardKey({ id: RID }, 2), `${RID}#2`);
});

test('cardsFromVideos: видео без клипов = одна карточка, с клипами = карточка на клип', () => {
  const plain = normalizeVideo(vid());
  const clipped = normalizeVideo(vid({
    id: RID2,
    clips: [
      { start: 10, end: 100, origin: 'manual', reviewed: true },
      { start: 120, end: 200, origin: 'manual', reviewed: true },
    ],
  }));
  const cards = cardsFromVideos([plain, clipped]);
  assert.deepEqual(cards.map((c) => c.key), [RID, `${RID2}#0`, `${RID2}#1`]);
  assert.equal(cards[0].clip, null);
  assert.equal(cards[1].clip.start, 10);
  assert.equal(cards[2].clip.start, 120);
});

test('cardsFromVideos: непроверенный vlm-клип в ленту не попадает', () => {
  const v = normalizeVideo(vid({
    id: RID2,
    clips: [
      { start: 10, end: 100, origin: 'vlm', reviewed: false, confidence: 0.4 },
      { start: 120, end: 200, origin: 'vlm', reviewed: true, confidence: 0.9 },
    ],
  }));
  const cards = cardsFromVideos([v]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].key, `${RID2}#1`);
});

// ---------- URL плеера и стоп клипа ----------

test('buildEmbedUrl: rutube без старта и со стартом', () => {
  assert.equal(buildEmbedUrl({ provider: 'rutube', id: RID }), `https://rutube.ru/play/embed/${RID}?autoplay=true`);
  assert.equal(buildEmbedUrl({ provider: 'rutube', id: RID }, { startSec: 45 }), `https://rutube.ru/play/embed/${RID}?autoplay=true&t=45`);
});

test('buildEmbedUrl: youtube (адаптер на будущее)', () => {
  const url = buildEmbedUrl({ provider: 'youtube', id: 'G19xIp-PVp8' }, { startSec: 30 });
  assert.match(url, /^https:\/\/www\.youtube\.com\/embed\/G19xIp-PVp8\?/);
  assert.match(url, /enablejsapi=1/);
  assert.match(url, /start=30/);
});

test('shouldStopAt: только «коротко» и только по достижении конца', () => {
  const clip = { start: 45, end: 180 };
  assert.equal(shouldStopAt(clip, 'short', 100), false);
  assert.equal(shouldStopAt(clip, 'short', 179), false);
  assert.equal(shouldStopAt(clip, 'short', 180), true);
  assert.equal(shouldStopAt(clip, 'full', 180), false);
  assert.equal(shouldStopAt(null, 'short', 180), false);
});

test('watchedRatio: доля клипа и доля ролика', () => {
  const card = { key: `${RID}#0`, video: { duration: 300 }, clip: { start: 60, end: 180 } };
  assert.equal(watchedRatio(card, 60), 0);
  assert.equal(watchedRatio(card, 120), 0.5);
  assert.equal(watchedRatio(card, 180), 1);
  const full = { key: RID, video: { duration: 200 }, clip: null };
  assert.equal(watchedRatio(full, 100), 0.5);
  assert.equal(watchedRatio(full, 999), 1);
});

// ---------- порядок ленты ----------

test('buildFeed: возрастной фильтр отсекает age_min > maxAgeMin, null пропускает', () => {
  const videos = [
    normalizeVideo(vid({ id: RID, age_min: 8, rank: 3 })),
    normalizeVideo(vid({ id: RID2, age_min: 12, rank: 9 })),
    normalizeVideo(vid({ id: RID3, age_min: null, rank: 1 })),
  ];
  const feed = buildFeed(videos, emptyProgress(), { profileId: 'son', maxAgeMin: 9, today: '2026-12-24', topShuffleN: 0 });
  assert.deepEqual(feed.map((c) => c.video.id), [RID, RID3]);
  const all = buildFeed(videos, emptyProgress(), { profileId: 'me', maxAgeMin: null, today: '2026-12-24', topShuffleN: 0 });
  assert.equal(all.length, 3);
});

test('buildFeed: непросмотренные по рангу, просмотренные в хвост (давние выше)', () => {
  const videos = [
    normalizeVideo(vid({ id: RID, rank: 1 })),
    normalizeVideo(vid({ id: RID2, rank: 5 })),
    normalizeVideo(vid({ id: RID3, rank: 3 })),
  ];
  const progress = {
    profiles: {
      son: {
        watched: {
          [RID2]: { viewCount: 1, completed: true, lastWatchedAt: '2026-12-20T10:00:00.000Z', rating: null },
          [RID]: { viewCount: 1, completed: true, lastWatchedAt: '2026-12-22T10:00:00.000Z', rating: null },
        },
      },
    },
  };
  const feed = buildFeed(videos, progress, { profileId: 'son', maxAgeMin: 9, today: '2026-12-24', topShuffleN: 0 });
  assert.deepEqual(feed.map((c) => c.video.id), [RID3, RID2, RID]);
});

test('buildFeed: дневной сид детерминирован и меняет порядок от даты', () => {
  const videos = Array.from({ length: 20 }, (_, i) =>
    normalizeVideo(vid({ id: `${String(i).padStart(32, '0')}`, rank: 100 - i })));
  const a1 = buildFeed(videos, emptyProgress(), { profileId: 'son', today: '2026-12-24', topShuffleN: 12 });
  const a2 = buildFeed(videos, emptyProgress(), { profileId: 'son', today: '2026-12-24', topShuffleN: 12 });
  assert.deepEqual(a1.map((c) => c.key), a2.map((c) => c.key), 'один день — один порядок');

  const orders = new Set();
  for (let d = 1; d <= 15; d += 1) {
    const day = `2026-12-${String(d).padStart(2, '0')}`;
    orders.add(buildFeed(videos, emptyProgress(), { profileId: 'son', today: day, topShuffleN: 12 }).map((c) => c.key).join(','));
  }
  assert.ok(orders.size > 3, `порядок должен зависеть от даты (разных: ${orders.size})`);
});

test('buildFeed: верхушка перемешивается, хвост остаётся по рангу', () => {
  const videos = Array.from({ length: 20 }, (_, i) =>
    normalizeVideo(vid({ id: `${String(i).padStart(32, '0')}`, rank: 100 - i })));
  const feed = buildFeed(videos, emptyProgress(), { profileId: 'son', today: '2026-12-24', topShuffleN: 12 });
  const tail = feed.slice(12).map((c) => c.video.rank);
  assert.deepEqual(tail, [...tail].sort((a, b) => b - a), 'хвост по убыванию ранга');
  assert.equal(feed[0].video.rank < 100, true, 'первый не обязан быть самым рейтинговым');
});

test('diversifyByTopic / buildFeed: соседи не из одной темы, пока есть альтернатива', () => {
  const cards = ['a', 'a', 'b', 'a', 'b'].map((t, i) => ({ key: `k${i}`, video: { topics: [t] }, clip: null }));
  const out = diversifyByTopic(cards);
  for (let i = 1; i < out.length; i += 1) {
    assert.notEqual(out[i].video.topics[0], out[i - 1].video.topics[0], `соседи ${i - 1}/${i} одной темы`);
  }
});

// ---------- прогресс, очки, лайки ----------

test('state: recordView / markCompleted дают +5 один раз', () => {
  const progress = emptyProgress();
  recordView(progress, 'son', `${RID}#0`);
  recordView(progress, 'son', `${RID}#0`);
  assert.equal(getEntry(progress, 'son', `${RID}#0`).viewCount, 2);

  assert.equal(markCompleted(progress, 'son', `${RID}#0`), POINTS.completed);
  assert.equal(getPoints(progress, 'son'), 5);
  assert.equal(markCompleted(progress, 'son', `${RID}#0`), 0);
  assert.equal(getPoints(progress, 'son'), 5);
});

test('state: setLiked — «Волшебно» +10 один раз, «Не зашло» без очков', () => {
  const progress = emptyProgress();
  assert.equal(setLiked(progress, 'son', RID, false), 0);
  assert.equal(getPoints(progress, 'son'), 0);
  assert.equal(setLiked(progress, 'son', RID, true), POINTS.liked);
  assert.equal(getPoints(progress, 'son'), 10);
  // переключение туда-обратно не даёт очков повторно
  assert.equal(setLiked(progress, 'son', RID, false), 0);
  assert.equal(setLiked(progress, 'son', RID, true), 0);
  assert.equal(getPoints(progress, 'son'), 10);
  assert.equal(getEntry(progress, 'son', RID).liked, true);
});

test('state: markQuizDone +10 один раз', () => {
  const progress = emptyProgress();
  assert.equal(markQuizDone(progress, 'son', RID), POINTS.quiz);
  assert.equal(markQuizDone(progress, 'son', RID), 0);
  assert.equal(getPoints(progress, 'son'), 10);
  assert.equal(getEntry(progress, 'son', RID).quizDone, true);
});

test('state: старые записи без liked/quizDone читаются', () => {
  const progress = { profiles: { son: { watched: { [RID]: { viewCount: 1, completed: true, lastWatchedAt: '2026-09-18T00:00:00Z', rating: null } } } } };
  const e = getEntry(progress, 'son', RID);
  assert.equal(e.completed, true);
  assert.equal(e.liked, undefined); // не падаем
  assert.equal(setLiked(progress, 'son', RID, true), 10);
});

// ---------- подсказка в ландшафте ----------

test('landscapeHint: в просмотре пусто, в остальных фазах — что делать', () => {
  assert.equal(landscapeHint('playing', 'short'), '');
  assert.equal(landscapeHint('playing', 'full'), '');
  assert.match(landscapeHint('idle', 'short'), /Поверни телефон/);
  assert.equal(landscapeHint('loading', 'short'), 'Загружаем…');
  assert.match(landscapeHint('ended', 'short'), /Клип закончился/);
  assert.match(landscapeHint('ended', 'full'), /Ролик закончился/);
  assert.match(landscapeHint('error', 'full'), /Не получилось/);
});

// ---------- импортёр: CSV и нормализация названий ----------

test('parseCsv: кавычки, запятые и переводы строк внутри поля', () => {
  const csv = '\uFEFFa,b,c\r\n1,"x, y","q""z"\r\n2,"много\nстрок",ok\r\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].b, 'x, y');
  assert.equal(rows[0].c, 'q"z');
  assert.equal(rows[1].b, 'много\nстрок');
  assert.equal(rows[1].c, 'ok');
});

test('normTitle: регистр, ё, знаки препинания', () => {
  assert.equal(normTitle('Плавление и отвердевание кристаллических тел'), 'плавление и отвердевание кристаллических тел');
  assert.equal(normTitle('  Ёжик — «тест»!  '), 'ежик тест');
});

// ---------- детерминированность ГПСЧ ----------

test('hashString/mulberry32 детерминированы', () => {
  assert.equal(hashString('son|2026-12-24'), hashString('son|2026-12-24'));
  assert.notEqual(hashString('son|2026-12-24'), hashString('son|2026-12-25'));
  const r1 = mulberry32(42);
  const r2 = mulberry32(42);
  assert.equal(r1(), r2());
});
