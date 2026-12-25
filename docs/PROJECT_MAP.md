# PROJECT_MAP — physics-videos

## Дерево

```
physics-videos/
├── index.html, assets/app.js    # артефакты Vite — деплой Pages (коммитятся)
├── src/                          # ИСТОЧНИКИ
│   ├── index.html                # разметка + CSS (лента: сцена + панель + подсказка ландшафта + гейт + тост)
│   ├── main.js                   # точка входа: карточка, состояния, кнопки, профили, тост
│   ├── core.js                   # ЧИСТАЯ логика (без DOM): normalizeVideo, cardKey, cardsFromVideos,
│   │                             #   buildEmbedUrl, shouldStopAt, watchedRatio, buildFeed, diversifyByTopic, landscapeHint
│   ├── player.js                 # адаптер Rutube embed (postMessage: ready/currentTime/changeState/rollState)
│   ├── state.js                  # прогресс в localStorage: completed/liked/quizDone/fullWatched/points
│   └── quiz.js                   # <details> «Обсудить» + кнопка «Ответил»
├── data/
│   ├── videos.json               # пул 378 (GetAClass 346, Галилео 25, Научпок 5, Как это сделано 2): id, provider, title, source,
│   │                             #   duration, poster, rank, age_min, topics, questions?, clips[]
│   ├── sources.json              # реестр источников: id, name, provider, channel_id, channel_url, caution, note
│   ├── config.json               # { topShuffleN: 12 } — размер перемешиваемой верхушки ленты
│   └── profiles.json             # me (без фильтра) / son (maxAgeMin 9, house gryffindor)
├── schemas/                      # 5 JSON Schema (draft 2020-12): videos, config, profiles, progress, sources
├── scripts/
│   ├── validate-data.mjs         # ajv-валидация + инварианты клипов и уникальность id
│   ├── import-videos.mjs         # ranked №17 + Rutube канал → data/videos.json (+ CLI: --dry, --ranked, --out)
│   └── unit.test.mjs             # 23 теста (node --test): core, state, CSV/нормализация
├── tools/
│   └── marker.html               # страница-маркер: начало/конец клипа → секунды + JSON (вне бандла, inline JS)
├── docs/                         # PROJECT_MAP.md, DECISIONS.md, ТЗ_лента_v2.md, ТЗ_лента_разбор.md
└── package.json, vite.config.js, CHANGELOG.md, README.md, AGENTS.md
```

## Модули src/

- **core.js** — вся проверяемая без браузера логика. `buildFeed(videos, progress, {profileId, maxAgeMin, today, topShuffleN})`
  → массив карточек `{key, video, clip, clipIndex}`.
- **player.js** — `createRutubeAdapter(iframe)`: `load(video,{startSec})` (промис по `player:ready`, таймаут 15 с),
  `play/pause/seekTo/unmute/mute/clear/destroy`, события `ready|time|state|ended|ad|error`. Один экземпляр на ленту.
- **state.js** — `loadProgress/saveProgress`, `recordView`, `markCompleted` (+5), `setLiked` (+10 один раз; `likeBonus`),
  `markQuizDone` (+10), `markFullWatched`, `getPoints`, `getEntry`. Ключ watched = `id` или `id#N`.
- **main.js** — конечный автомат карточки: `idle → loading → playing → ended | error`; кнопки «Коротко/Целиком»,
  «Дальше», «✨ Волшебно / 🌫 Не зашло»; fallback-таймер (если `player:currentTime` не приходит); тосты;
  `goFullscreen()` на старте воспроизведения (Fullscreen API на documentElement) и подсказка ландшафта.
- **quiz.js** — вопросы опционально, ничего не блокируют.

## Поток данных

`GetAClassVideo/output/stage3_ranked.csv` + Rutube канал 36605448 → `npm run import` → `data/videos.json` →
`npm run validate` → commit/push → Pages. Клипы и вопросы дописываются вручную по субтитрам (VTT №17; помогает
`tools/marker.html`), VLM-клипы — после проверки (`reviewed: true`).

## Прогресс (localStorage `physicsVideosProgress`)

```json
{ "profiles": { "son": { "watched": { "<id>#0": { "viewCount": 1, "completed": true, "lastWatchedAt": "…",
  "rating": null, "liked": true, "likeBonus": true, "quizDone": true } }, "points": 25 } } }
```

## Питфоллы

1) Pages-автотриггер на пуш иногда молчит → пустой коммит `git commit --allow-empty -m "Trigger Pages rebuild" && git push`,
   проверка GET /repos/…/pages/builds.
2) CDN кэширует assets/app.js 10 минут (Cache-Control: max-age=600), query-param игнорируется — после деплоя проверять
   с `curl -H "Cache-Control: no-cache"`.
3) Git-токен — GITHUB_TOKEN в dotenv-профиле Hermes (~/.hermes/.env); в чат не печатать, в remote URL не оставлять.
4) `node --test scripts/` каталогом падает на Windows — запускать явный файл (scripts/unit.test.mjs).
5) Пуш main = деплой: коммит документации тоже триггерит Pages — это нормально.
6) Rutube-плеер шлёт сообщения только после `player:ready`; команды до ready игнорируются (адаптер копит очередь).
7) На localhost Rutube-поток может не стартовать (куки/сеть) — проверять плеер на github.io, а не на localhost.
