// src/main.js — лента physics-videos: одна карточка на экран, старт по тапу,
// «Коротко / Целиком», кнопка «Дальше», обратная связь и очки в стиле Гарри Поттера.

import { normalizeVideo, buildFeed, shouldStopAt, watchedRatio, landscapeHint } from './core.js';
import { createRutubeAdapter } from './player.js';
import { renderQuestions } from './quiz.js';
import * as st from './state.js';

// ---------- Тема (Гарри Поттер) ----------

const HOUSES = {
  gryffindor: { name: 'Гриффиндор', gen: 'Гриффиндора', dat: 'Гриффиндору', animal: '🦁' },
  slytherin:  { name: 'Слизерин',  gen: 'Слизерина',  dat: 'Слизерину',  animal: '🐍' },
  ravenclaw:  { name: 'Когтевран', gen: 'Когтеврана', dat: 'Когтеврану', animal: '🦅' },
  hufflepuff: { name: 'Пуффендуй', gen: 'Пуффендуя',  dat: 'Пуффендую',  animal: '🦡' },
};

const LIKE_PHRASES = [
  '✨ Волшебно!',
  '🪄 Магия в чистом виде!',
  '🦉 Сова доставила одобрение',
  '🏰 10 очков {DAT}!',
  '⚡ Мистер Поттер одобряет',
  '🧙 Чистая магия!',
  '🗺 Шалость удалась!',
  '🧔 Мерлинова борода, это круто!',
];
const DISLIKE_PHRASE = '🦉 Сова улетела. Ничего, дальше!';

// ---------- DOM ----------

const $ = (id) => document.getElementById(id);
const gateEl = $('profileGate');
const cardsEl = $('profileCards');
const appEl = $('app');
const videoBox = $('videoBox');
const posterEl = $('poster');
const playerEl = $('player');
const sourceEl = $('source');
const pointsEl = $('points');
const titleEl = $('title');
const subtitleEl = $('subtitle');
const statusEl = $('status');
const controlsEl = $('controls');
const questionsEl = $('questions');
const progressInfoEl = $('progressInfo');
const switchBtn = $('switchProfile');
const toastEl = $('toast');
const landHintEl = $('landHint');

// ---------- Состояние ----------

let videos = [];
let config = { topShuffleN: 12 };
let profiles = [];
let profile = null;
let progress = { profiles: {} };
let feed = [];
let index = 0;
let round = 0;

let card = null;       // текущая карточка ленты (или null)
let phase = 'idle';    // idle | loading | playing | ended | error
let mode = 'full';     // short | full
let startSec = 0;      // с какой секунды начали (для строки прогресса)
let adapter = null;
let adActive = false;
let pausedByUser = false;
let playbackStarted = false;   // плеер реально начал играть (state playing / первое событие времени)
let buffering = false;
let retryTimer = null;
let lastTime = 0;
let lastTimeEventAt = 0;
let estTime = 0;
let completedMarked = false;
let fullMarked = false;
let ticker = null;
let toastTimer = null;

// ---------- Утилиты ----------

function fmt(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function house() {
  return HOUSES[profile && profile.house] || HOUSES.gryffindor;
}

function saveNow() {
  st.saveProgress(progress);
}

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
}

function makeButton(label, cls, onClick) {
  const b = document.createElement('button');
  if (cls) b.className = cls;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

// ---------- Плеер ----------

function getAdapter() {
  if (adapter) return adapter;
  adapter = createRutubeAdapter(playerEl);
  adapter.on('ready', onReady);
  adapter.on('time', onTimeEvent);
  adapter.on('state', onState);
  adapter.on('ended', onEnded);
  adapter.on('ad', onAd);
  adapter.on('error', onError);
  return adapter;
}

function stopPlayback() {
  stopTicker();
  clearTimeout(retryTimer);
  if (adapter) adapter.clear();
  adActive = false;
  pausedByUser = false;
  playbackStarted = false;
  buffering = false;
  lastTimeEventAt = 0;
  estTime = 0;
  lastTime = 0;
}

function startTicker() {
  stopTicker();
  ticker = setInterval(() => {
    if (phase !== 'playing' || adActive || pausedByUser || buffering || !playbackStarted) return;
    if (Date.now() - lastTimeEventAt <= 2500) return; // события времени приходят регулярно — таймер не нужен
    estTime += 1;
    handleTime(estTime, false);
  }, 1000);
}

function stopTicker() {
  if (ticker) { clearInterval(ticker); ticker = null; }
}

function onReady() { /* load() резолвится сам; ready нужен адаптеру для очереди команд */ }

function onTimeEvent(t) {
  lastTimeEventAt = Date.now();
  estTime = t;
  handleTime(t, true);
}

function onState(state) {
  if (state === 'paused') pausedByUser = true;
  if (state === 'playing') { pausedByUser = false; playbackStarted = true; buffering = false; }
  if (state === 'buffering') buffering = true;
  if (state === 'seeking') buffering = true;
  if (state === 'playing' && phase === 'playing') { renderStatus(); }
}

function onEnded() {
  if (phase !== 'playing' && phase !== 'loading') return;
  if (phase === 'loading') return; // ready не пришёл — обработает таймаут/ошибка
  checkProgress(Math.max(lastTime, mode === 'short' && card.clip ? card.clip.end : card.video.duration));
  finish('ended');
}

function onAd(isAd) {
  adActive = !!isAd;
  if (phase === 'playing' || phase === 'loading') renderStatus();
}

function onError() {
  if (phase === 'idle') return;
  finish('error');
}

function handleTime(t, fromEvent) {
  if (fromEvent) playbackStarted = true;
  lastTime = t;
  if (phase !== 'playing') return;
  if (adActive) { renderStatus(); return; } // время рекламы не считаем
  renderStatus();
  checkProgress(t);
  if (shouldStopAt(card.clip, mode, t)) {
    adapter.pause();
    finish('ended');
  }
}

function checkProgress(t) {
  if (!card) return;
  if (!completedMarked && watchedRatio(card, t) >= 0.9) {
    completedMarked = true;
    const added = st.markCompleted(progress, profile.id, card.key);
    if (added) {
      saveNow();
      renderPoints();
      showToast(`${house().animal} +${added} очков ${house().gen}`);
    }
  }
  if (card.clip && mode === 'full' && !fullMarked && t >= 0.9 * (card.video.duration || 0)) {
    fullMarked = true;
    st.markFullWatched(progress, profile.id, card.key);
    saveNow();
  }
}

function finish(p) {
  phase = p;
  renderStatus();
  renderControls();
}

// ---------- Карточка ----------

function showCard() {
  stopPlayback();
  card = feed.length ? feed[index % feed.length] : null;
  phase = 'idle';
  completedMarked = false;
  fullMarked = false;
  if (!card) {
    sourceEl.textContent = ''; titleEl.textContent = 'Пока нет видео';
    subtitleEl.textContent = ''; statusEl.textContent = '';
    controlsEl.innerHTML = ''; questionsEl.hidden = true;
    pointsEl.textContent = '';
    return;
  }
  mode = card.clip ? 'short' : 'full';
  renderCard();
}

function renderCard() {
  const v = card.video;
  const entry = st.getEntry(progress, profile.id, card.key);

  videoBox.classList.add('idle');
  videoBox.classList.remove('playing');
  if (v.poster) {
    posterEl.src = v.poster;
    posterEl.style.display = '';
  } else {
    posterEl.removeAttribute('src');
    posterEl.style.display = 'none';
  }
  posterEl.alt = v.title;

  sourceEl.textContent = v.source;

  const parts = [];
  if (card.clip && card.clip.title) parts.push(card.clip.title);
  parts.push(card.clip
    ? `${fmt(card.clip.end - card.clip.start)} из ${fmt(v.duration)}`
    : fmt(v.duration));
  if (entry && entry.completed) parts.push('уже смотрели');
  subtitleEl.textContent = parts.join(' · ');
  titleEl.textContent = v.title;
  progressInfoEl.textContent = round > 0 ? 'по второму кругу' : '';

  renderQuestions(questionsEl, v, {
    quizDone: !!(entry && entry.quizDone),
    onAnswer: onQuizAnswer,
  });
  renderPoints();
  renderStatus();
  renderControls();
}

function renderPoints() {
  const h = house();
  pointsEl.textContent = `${h.animal} Очки ${h.gen}: ${st.getPoints(progress, profile.id)}`;
}

function totalForStatus() {
  if (mode === 'short' && card.clip) return card.clip.end - card.clip.start;
  return card.video.duration || 0;
}

function updateLandHint() {
  const text = card ? landscapeHint(phase, mode) : '';
  landHintEl.textContent = text;
  landHintEl.hidden = !text;
}

function renderStatus() {
  if (!card) { statusEl.textContent = ''; updateLandHint(); return; }
  if (adActive && (phase === 'playing' || phase === 'loading')) { statusEl.textContent = 'реклама…'; updateLandHint(); return; }
  switch (phase) {
    case 'idle':
      statusEl.textContent = card.clip
        ? 'Коротко — самое интересное'
        : '';
      break;
    case 'loading':
      statusEl.textContent = 'Загружаем…';
      break;
    case 'playing':
      if (!playbackStarted) statusEl.textContent = 'Загружаем видео…';
      else if (mode === 'short' && card.clip) statusEl.textContent = `Коротко · ${fmt(Math.max(0, lastTime - card.clip.start))} / ${fmt(totalForStatus())}`;
      else statusEl.textContent = `Целиком · ${fmt(Math.max(0, lastTime))} / ${fmt(totalForStatus())}`;
      break;
    case 'ended':
      statusEl.textContent = mode === 'short' ? 'Клип закончился' : 'Ролик закончился';
      break;
    case 'error':
      statusEl.textContent = 'Не получилось загрузить 😕';
      break;
    default:
      statusEl.textContent = '';
  }
  updateLandHint();
}

function likeRow() {
  const entry = st.getEntry(progress, profile.id, card.key);
  const liked = entry ? entry.liked : null;
  const row = document.createElement('div');
  row.className = 'row';
  row.append(
    makeButton('✨ Волшебно', liked === true ? 'selected' : '', () => onLike(true)),
    makeButton('🌫 Не зашло', liked === false ? 'selected' : '', () => onLike(false)),
  );
  return row;
}

function renderControls() {
  controlsEl.innerHTML = '';
  if (!card) return;
  const v = card.video;
  const clipLen = card.clip ? card.clip.end - card.clip.start : 0;

  if (phase === 'idle') {
    if (card.clip) {
      controlsEl.append(makeButton(`▶ Коротко · ${fmt(clipLen)}`, 'primary', () => startPlayback('short')));
      const row = document.createElement('div');
      row.className = 'row';
      row.append(makeButton(`Целиком · ${fmt(v.duration)}`, 'secondary', () => startPlayback('full')));
      controlsEl.append(row);
    } else {
      controlsEl.append(makeButton(`▶ Смотреть · ${fmt(v.duration)}`, 'primary', () => startPlayback('full')));
    }
    controlsEl.append(makeButton('Дальше →', 'ghost', nextCard));
    return;
  }

  if (phase === 'loading') {
    controlsEl.append(makeButton('Дальше →', 'ghost', nextCard));
    return;
  }

  if (phase === 'playing') {
    if (card.clip) {
      if (mode === 'short') controlsEl.append(makeButton(`Целиком · ${fmt(v.duration)}`, 'secondary', () => setMode('full')));
      else controlsEl.append(makeButton(`Коротко · ${fmt(clipLen)}`, 'secondary', () => setMode('short')));
    }
    controlsEl.append(likeRow());
    controlsEl.append(makeButton('Дальше →', 'ghost', nextCard));
    return;
  }

  if (phase === 'ended') {
    controlsEl.append(makeButton('▶ Дальше', 'primary', nextCard));
    if (card.clip && mode === 'short') {
      controlsEl.append(makeButton(`Целиком · ${fmt(v.duration)}`, 'secondary', () => setMode('full')));
    }
    controlsEl.append(likeRow());
    return;
  }

  if (phase === 'error') {
    controlsEl.append(makeButton('▶ Дальше', 'primary', nextCard));
    const a = document.createElement('a');
    a.className = 'ext-link';
    a.href = v.provider === 'youtube'
      ? `https://www.youtube.com/watch?v=${v.id}`
      : `https://rutube.ru/video/${v.id}/`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'Открыть на сайте';
    controlsEl.append(a);
  }
}

// ---------- Действия ----------

function goFullscreen() {
  // Полный экран браузера (жест — тап по кнопке «Коротко/Целиком/Смотреть»).
  const el = document.documentElement;
  try {
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
  } catch (e) { /* не поддерживается — остаёмся в обычном окне */ }
}

function leaveFullscreen() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  } catch (e) { /* noop */ }
}

async function startPlayback(choice) {
  if (!card) return;
  goFullscreen();
  mode = choice;
  startSec = (mode === 'short' && card.clip) ? card.clip.start : 0;
  phase = 'loading';
  completedMarked = false;
  fullMarked = false;
  adActive = false;
  pausedByUser = false;
  playbackStarted = false;
  buffering = false;
  lastTime = startSec;
  estTime = startSec;
  lastTimeEventAt = 0;

  videoBox.classList.remove('idle');
  videoBox.classList.add('playing');
  renderStatus();
  renderControls();

  st.recordView(progress, profile.id, card.key);
  saveNow();

  const a = getAdapter();
  try {
    await a.load(card.video, { startSec });
  } catch (e) {
    if (phase === 'loading') finish('error');
    return;
  }
  if (phase !== 'loading') return; // карточку уже сменили
  a.play();                        // страховка: если autoplay не сработал
  phase = 'playing';
  startTicker();
  renderStatus();
  renderControls();
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    if (phase === 'playing' && !playbackStarted) a.play();
  }, 2500);
}

function setMode(next) {
  if (!card || !card.clip) return;
  mode = next;
  if (phase === 'playing' && next === 'short') {
    lastTime = card.clip.start;
    estTime = card.clip.start;
    adapter.seekTo(card.clip.start);
  } else if (phase === 'ended' && next === 'full') {
    phase = 'playing';
    startTicker();
    adapter.play();
  }
  renderStatus();
  renderControls();
}

function nextCard() {
  if (!feed.length) return;
  index += 1;
  if (index >= feed.length) { index = 0; round += 1; }
  showCard();
}

function onLike(value) {
  if (!card) return;
  const added = st.setLiked(progress, profile.id, card.key, value);
  saveNow();
  renderPoints();
  renderControls();
  if (value) {
    const phrase = LIKE_PHRASES[Math.floor(Math.random() * LIKE_PHRASES.length)];
    showToast(phrase.replace('{DAT}', house().dat));
  } else {
    showToast(DISLIKE_PHRASE);
  }
}

function onQuizAnswer() {
  if (!card) return;
  const added = st.markQuizDone(progress, profile.id, card.key);
  saveNow();
  renderPoints();
  renderControls();
  showToast(added ? `🏰 10 очков ${house().dat}!` : '✨ Уже отмечено');
}

// ---------- Профили ----------

function showGate() {
  leaveFullscreen();
  stopPlayback();
  gateEl.classList.add('visible');
  appEl.hidden = true;
}

function selectProfile(id) {
  profile = profiles.find((p) => p.id === id) || profiles[0];
  st.setCurrentProfileId(profile.id);
  gateEl.classList.remove('visible');
  appEl.hidden = false;

  progress = st.loadProgress();
  feed = buildFeed(videos, progress, {
    profileId: profile.id,
    maxAgeMin: profile.maxAgeMin ?? null,
    today: todayStr(),
    topShuffleN: Number.isFinite(config.topShuffleN) ? config.topShuffleN : 12,
  });
  index = 0;
  round = 0;
  showCard();
}

switchBtn.addEventListener('click', showGate);

// ---------- Старт ----------

async function boot() {
  const [vRes, pRes] = await Promise.all([
    fetch('data/videos.json'),
    fetch('data/profiles.json'),
  ]);
  const rawVideos = await vRes.json();
  videos = rawVideos.map(normalizeVideo).filter(Boolean);
  profiles = (await pRes.json()).profiles || [];
  try {
    const cRes = await fetch('data/config.json');
    if (cRes.ok) config = await cRes.json();
  } catch (e) { /* дефолт */ }

  cardsEl.innerHTML = '';
  for (const p of profiles) {
    const b = document.createElement('button');
    b.className = 'profile-card';
    b.textContent = p.name;
    b.addEventListener('click', () => selectProfile(p.id));
    cardsEl.appendChild(b);
  }

  const saved = st.getCurrentProfileId();
  if (saved && profiles.some((p) => p.id === saved)) selectProfile(saved);
  else showGate();
}

boot().catch((e) => {
  console.error('Startup error:', e);
  const t = document.createElement('div');
  t.className = 'empty-note';
  t.textContent = 'Ошибка загрузки данных. Обнови страницу.';
  document.body.appendChild(t);
  showGate();
});
