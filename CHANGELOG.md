# Changelog

Все заметные изменения в этом проекте будут документироваться в этом файле.

Формат основан на [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/),
и проект следует [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-09-13

### Добавлено

- Ежедневный «дозатор» физических видео с вопросами для обсуждения.
- `videos.json`, `config.json` + генератор `available.json` (ежедневный GitHub Action).

## [0.2.0] - 2026-09-22

### Добавлено

- Vite-сборка: логика вынесена из inline-script в модули `src/` (main, scheduler, quiz);
  артефакты коммитятся в корень для GitHub Pages.
- Профили зрителей (`profiles.json`, «Я»/«Сын») с экраном выбора и кнопкой смены.
- Локальный прогресс в `localStorage` (ключ `physicsVideosProgress`):
  viewCount, completed, lastWatchedAt, rating (зарезервировано).
- Просмотренные видео не предлагаются повторно тому же профилю, пока есть непросмотренные
  в открытом пуле; при исчерпании — повтор с пометкой «· уже смотрели».
- Сидирование: три видео, просмотренные сыном на этой неделе, сразу помечены
  completed для профиля «Сын» (одноразовая миграция по маркеру `seeded`).
- JSON Schema (draft 2020-12) на каждый файл данных: `schemas/*.schema.json`
  + `npm run validate` + шаг валидации в workflow.
- Unit-тесты расчёта расписания (node --test).
- Предупреждение в лог workflow при `videos.length < 14`.
- README: архитектура, roadmap, запуск локально.

### Исправлено

- `unlockedIndices` больше не залипает на последних двух видео после исчерпания пула:
  циклический показ (`dayIndex % length`).

## [0.2.1] - 2026-09-22

### Добавлено

- Служебная полоса над видео (utility bar): место под служебные элементы;
  пока там только гамбургер (смена профиля) — больше не перекрывает видео.

### Изменено

- Пул видео: три просмотренных (Кипение и конденсация, Охлаждение испарением,
  Шуховская башня) заменены на новые из отбора GetAClass — Электрические заряды,
  Самозапускающийся сифон, Наклонная плоскость (топ-3 ранжира этапа 3).

[0.2.1]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.2.1

## [0.2.2] - 2026-09-22

### Изменено

- Подписи видео в списке ограничены двумя словами (служебные слова — союзы/предлоги —
  не занимают слот: «Плавление и отвердевание…» → «Плавление отвердевание»).
- Issues бэклога помечены метками content/ui/automation; probe-issue закрыт.

[0.2.2]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.2.2

## [0.3.0] - 2026-12-24

### Добавлено

- Бесконечная лента вместо дозатора: все видео открыты сразу, порядок — по рангу из №17 с дневным сидом,
  просмотренное уходит в хвост, соседи — из разных тем, фильтр `age_min <= maxAgeMin` профиля.
- Режимы «Коротко / Целиком»: карточка-клип из `clips[]` (ключ `id#N`), стоп по времени плеера
  (`player:currentTime`), переключение «Целиком» без перезагрузки iframe.
- Плеерный адаптер Rutube (`src/player.js`): один iframe на ленту, postMessage-команды и события
  (ready/currentTime/changeState/rollState/adStart/adEnd/error).
- Обратная связь и геймификация в стиле Гарри Поттера: «✨ Волшебно» / «🌫 Не зашло», очки факультета
  (`profile.points`, `house`), кнопка «Ответил» у вопросов; +5 за просмотр, +10 за «Волшебно», +10 за ответ.
- Схема videos v2: `provider`, `source`, `poster`, `rank`, `age_min`, `topics`, `clips[]`
  (start/end/type/title/origin/confidence/reviewed) + `age_min`/`maxAgeMin`/`house` у профиля.
- Импортёр `scripts/import-videos.mjs`: ранжир №17 → канал Rutube → `data/videos.json` (346 видео,
  из них 186 с `age_min <= 9`).
- 22 unit-теста чистой логики (`scripts/unit.test.mjs`): порядок ленты, ключи, стоп клипа, URL, прогресс, CSV.
- Портретная раскладка + подсказка «поверни телефон».

### Удалено

- Расписание и замок: `data/available.json`, `schemas/available.schema.json`, `scripts/update-available.mjs`
  (+ тесты), `.github/workflows/update-available.yml`, `src/scheduler.js`, `src/seed.js`.
- Обязательный квиз-блок и подписи-«двусловники» прежнего списка.

## [0.3.1] - 2026-12-25

### Добавлено

- Клипы: размечено ещё 7 роликов по субтитрам VTT №17 (всего 12 из цели 10–15): Инерция, Гидростатический
  парадокс, Закон Архимеда, Закон рычага, Дуть в свои паруса ● 1, Картезианский водолаз, Чудесная кружка
  Пифагора; у них же добавлены вопросы «Обсудить» (по 2 на ролик).
- `tools/marker.html` — страница-маркер для ручной разметки клипов (id Rutube → «Начало»/«Конец» → секунды + JSON,
  список размеченного за сессию); вне Vite-бандла, доступна на Pages `/tools/marker.html`.

### Изменено

- `AGENTS.md` переписан под v0.3.0–v0.3.1 (лента, клипы, импортёр, субтитры, marker); черновик
  `docs/AGENTS_predlog_v0.3.md` применён и удалён.

## [0.4.0] - 2026-12-25

### Изменено

- Телефон в ландшафте: панель справа убрана — видео занимает весь экран (`min(100vw, 100dvh*16/9)`);
  в не-играющих фазах поверх постера подсказка «Поверни телефон — там кнопки». Кнопки — в портрете.
- Тап «Коротко/Целиком/Смотреть» включает полный экран браузера (`requestFullscreen(documentElement)`);
  «Сменить профиль» выходит из него.
- Десктоп (pointer: fine) — без изменений: видео слева, панель справа.
- `landscapeHint` (core.js) + тест — 23 теста.

## [0.4.1] - 2026-12-25

### Добавлено

- Новый источник «Галилео» (канал Rutube 295566): 25 роликов — 14 «Эксперимент…» и 11 про физику/технику
  (3–8 мин, `rank` 7.0/6.5, `age_min` 9); «Научпок» (канал 779886): 5 роликов (`rank` 5.5).
  Все проверены на эмбед (play/options `acl_access.allowed`), длительности сверены с каталогом.
- `data/sources.json` — реестр источников (id, name, provider, channel_id, channel_url, caution, note)
  + `schemas/sources.schema.json`, валидируется в `npm run validate`.
- Пул: 376 видео (GetAClass 346, Галилео 25, Научпок 5); профиль «Сын» (maxAgeMin 9) — 216.

[0.4.1]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.4.1
[0.4.0]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.4.0
[0.3.1]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.3.1
[0.3.0]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.3.0
[0.2.0]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.2.0
[0.1.0]: https://github.com/volgarevmaxim-bit/physics-videos/releases/tag/v0.1.0
