# AGENTS.md — physics-videos

Что это: бесконечная лента коротких физических видео для ребёнка. GitHub Pages, чистая статика, бэкенда нет.
Проект №20 в Hermes_Project_INDEX.md. Контент — проект №17 GetAClassVideo (ранжир) + ручные источники.
Сайт: https://volgarevmaxim-bit.github.io/physics-videos/ · Репо: volgarevmaxim-bit/physics-videos.

## Протокол начала задачи

Перед началом любой задачи в этом репозитории: 1) прочитай handoff.md в корне — там текущий статус и следующий шаг;
2) прочитай docs/PROJECT_MAP.md — там структура проекта; НЕ сканируй остальные файлы кодовой базы, если задача явно
не требует правки конкретного модуля. 3) Если handoff.md отсутствует или пуст — тогда и только тогда сделай разовый
обзор структуры и создай его. В конце сессии — если работа не завершена — обнови handoff.md: что сделано, что
осталось, какие файлы изменены, какие решения приняты и почему (кратко, 1 строка на пункт). Если задача завершена
полностью — очисти handoff.md до шаблона «нет активной задачи».

## Команды

- Полный гейт перед завершением: `npm ci && npm run build && npm test && npm run validate` (всё зелёное; git status
  чист — артефакты не должны разойтись с src/).
- Тесты: `npm test` → `node --test scripts/unit.test.mjs` (23 теста чистой логики: core.js, state.js, CSV импортёра).
- Валидация: `npm run validate` (JSON Schema + инварианты клипов: 0 ≤ start < end ≤ duration, без пересечений).
- Импорт пула: `npm run import` (= `node scripts/import-videos.mjs`, нужны ранжир №17 и Rutube API; `--dry` — отчёт).
- Локальный просмотр: `npm run dev` или `python -m http.server 8077` из корня.

## Как менять код

- Исходники — `src/`; корневые `index.html` и `assets/app.js` — АРТЕФАКТЫ Vite, не редактировать руками.
- После правок src/ обязательно `npm run build`; артефакты коммитятся вместе с исходниками одним коммитом.
- Чистая логика (без DOM) — `src/core.js` и `src/state.js`: только она покрыта тестами. Всё, что можно проверить
  без браузера, класть туда, а не в main.js.
- Пуш в main = деплой Pages. Релиз: правки → build → коммит → bump package.json + CHANGELOG.md → тег vX.Y.Z → push main --tags.

## Как устроена лента (важное, чтобы не сломать)

- Раскладка: телефон в ландшафте (pointer: coarse) — только видео на весь экран (панели нет, `landscapeHint`
  поверх постера в не-играющих фазах); портрет — видео 16:9 сверху + панель кнопок снизу; десктоп — как
  раньше (видео слева, панель справа). Тап «Коротко/Целиком/Смотреть» → `requestFullscreen(documentElement)`
  (полный экран браузера); «Сменить профиль» → exitFullscreen.
- Навигация — только кнопкой «Дальше» (свайпа нет), автоплея нет: карточка стоит на постере, старт — тап «Начать»
  (кнопки «Коротко»/«Целиком»/«Смотреть»).
- Плеер — ОДИН iframe на всю ленту (`src/player.js`, Rutube embed postMessage API). Команды плееру — только после
  `player:ready`. Стоп клипа — по времени плеера (`player:currentTime` → `player:pause`), НЕ через `stopTime` в URL
  (иначе «Целиком с текущего места» невозможен без перезагрузки). «Целиком» = снять условие `t >= clip.end`.
- Реклама (`player:rollState`/`adStart`) — время рекламы не идёт в прогресс, стоп клипа в рекламе не срабатывает.
- YouTube: `buildEmbedUrl` умеет, адаптер не включён — после теста на телефоне (нет VPN, Kaspersky Kids).
- `clips[]` — массив; карточка-клип = ключ `id#N`, видео без клипов = ключ `id`; `vlm`-клип без `reviewed: true`
  в ленту не попадает (`normalizeVideo`/`cardsFromVideos`).
- Порядок ленты (`buildFeed`): фильтр `age_min <= профиль.maxAgeMin`; непросмотренные по `rank` ↓; верхушка
  (`config.topShuffleN`) перемешивается сидом `hash(profileId + дата)`; соседи не из одной темы (`topics[0]`);
  просмотренные — в хвост (давние выше); «бесконечность» = цикл + плашка «по второму кругу».
- Прогресс (localStorage `physicsVideosProgress`): `completed` ≥90% клипа/ролика — пессиматор ротации;
  `liked` («✨ Волшебно» / «🌫 Не зашло»), `quizDone`, `fullWatched` — родителю; `profile.points` — очки факультета.
  Очки: +5 completed, +10 liked, +10 quiz. Тема — Гарри Поттер (`profile.house`, по умолчанию gryffindor).

## Источник контента

- Основной пул — GetAClass (Rutube, канал author_id 36605448): импорт из ранжира №17
  (`GetAClassVideo/output/stage3_ranked.csv`, verdict yes/borderline) через `scripts/import-videos.mjs`:
  сопоставление по нормализованному названию + длительности, подтягиваются id, duration, thumbnail_url,
  rank = final_score, age_min, topics = первые 4 concepts. Ручные поля (clips, questions) сохраняются.
- Новые источники — вручную, тот же формат записи + `source`; `id` — по провайдеру (Rutube 32 hex).
  Реестр — `data/sources.json` (id, name, provider, channel_id, channel_url, caution, note).
  В пуле: GetAClass 346, Галилео 25 (канал 295566, опыты и техника 3–8 мин, формальный PG 12),
  Научпок 5 (канал 779886, 22 ролика), «Как это сделано» — 2 эпизода «Как это сделано?» (Discovery, канал
  «Образовач» 33685478, 22–46 мин) с 5 клипами на эпизод по темам серии. Записи, которых нет в ранжире,
  импортёр не трогает. Субтитров у этих эпизодов нет — транскрипт для нарезки: faster-whisper (base/int8) по
  wav из Rutube-потока; у роликов канала «Как это сделано» (14168658) озвучки нет вообще (только музыка).
- Rutube API (`/api/search/video/`, `/api/video/person/{author}/`, `/api/play/options/{id}/`) — только для импорта
  и проверки конкретных видео (User-Agent обязателен); поиск новых источников — по решению пользователя.
- Клипы: `clips: [{start, end, type, title, origin: manual|vlm, confidence?, reviewed}]`. Длина 120–420 с — ориентир
  (validate даёт warning). Разметка вручную — по субтитрам (у Rutube авто-SRT в play options; у №17 — VTT в raw/subs).
- VLM-этап (позже, Xiaomi батчем): результат писать с `origin: "vlm"`, `reviewed: false`; в ленту попадёт только
  после `reviewed: true`.

## Где что искать

- структура — docs/PROJECT_MAP.md
- почему так — docs/DECISIONS.md
- текущий статус — handoff.md (корень, вне git)
- согласованное ТЗ ленты — docs/ТЗ_лента_v2.md (разбор черновика — docs/ТЗ_лента_разбор.md)
- ручная разметка клипов — tools/marker.html (страница-маркер: начало/конец → секунды + JSON)
- roadmap — GitHub issues №2–№6
