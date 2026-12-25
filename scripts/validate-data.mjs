/**
 * scripts/validate-data.mjs — Валидация JSON-файлов данных по JSON Schema (draft 2020-12)
 * + инварианты, которые JSON Schema не выражает (арифметика клипов, уникальность id).
 *
 * Валидируются: videos.json, config.json, profiles.json, sources.json.
 * progress.schema.json — документация контракта localStorage, не валидируется здесь.
 * available.json / расписание удалены (v0.3.0): лента открыта целиком.
 */

import Ajv from 'ajv/dist/2020.js';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const ajv = new Ajv({
  strictSchema: true,
  strict: true,
  allowUnionTypes: true,  // для anyOf: null | integer / null | boolean
});

// Кастомные форматы — строгая проверка
ajv.addFormat('date', /^\d{4}-\d{2}-\d{2}$/);
ajv.addFormat('date-time', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);

const SCHEMAS = [
  { file: 'videos.schema.json',   dataFile: 'data/videos.json' },
  { file: 'config.schema.json',   dataFile: 'data/config.json' },
  { file: 'profiles.schema.json', dataFile: 'data/profiles.json' },
  { file: 'sources.schema.json',  dataFile: 'data/sources.json' },
];

function loadJSON(path) {
  const fullPath = resolve(ROOT, path);
  if (!existsSync(fullPath)) {
    console.error(`Файл не найден: ${path}`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(fullPath, 'utf8'));
}

let allOk = true;

for (const { file, dataFile } of SCHEMAS) {
  const schema = loadJSON(`schemas/${file}`);
  const data = loadJSON(dataFile);
  const validate = ajv.compile(schema);
  if (!validate(data)) {
    allOk = false;
    console.error(`\nОШИБКА: ${dataFile} не прошёл валидацию по schemas/${file}:`);
    for (const err of validate.errors) {
      console.error(`  ${err.instancePath || '(root)'} — ${err.message}`);
      if (err.params) console.error(`    params: ${JSON.stringify(err.params)}`);
    }
  }
}

// --- Инварианты videos.json, которых нет в JSON Schema ---

const CLIP_MIN_WARN = 120;  // сек: ориентир «короткого» фрагмента
const CLIP_MAX_WARN = 420;

const videos = loadJSON('data/videos.json');
const seenIds = new Set();
const warnings = [];

videos.forEach((v, i) => {
  const label = `videos[${i}] «${v.title}» (${v.id})`;

  if (seenIds.has(v.id)) {
    allOk = false;
    console.error(`\nОШИБКА: дублируется id: ${label}`);
  }
  seenIds.add(v.id);

  const clips = [...(v.clips || [])].map((c, j) => ({ ...c, _j: j })).sort((a, b) => a.start - b.start);
  let prevEnd = 0;
  for (const c of clips) {
    const where = `${label} clips[${c._j}]`;
    if (c.start < 0 || c.end <= c.start) {
      allOk = false;
      console.error(`\nОШИБКА: некорректный интервал ${c.start}..${c.end}: ${where}`);
    }
    if (c.end > v.duration) {
      allOk = false;
      console.error(`\nОШИБКА: clip.end=${c.end} > duration=${v.duration}: ${where}`);
    }
    if (c.start < prevEnd) {
      allOk = false;
      console.error(`\nОШИБКА: клипы пересекаются (${prevEnd} > ${c.start}): ${where}`);
    }
    prevEnd = Math.max(prevEnd, c.end);

    const len = c.end - c.start;
    if (len < CLIP_MIN_WARN || len > CLIP_MAX_WARN) {
      warnings.push(`${label}: клип ${c.start}..${c.end} длится ${len} с (ориентир ${CLIP_MIN_WARN}–${CLIP_MAX_WARN} с)`);
    }
    if (c.origin === 'vlm' && c.reviewed === false) {
      warnings.push(`${where}: vlm-клип не проверен (reviewed:false) — в ленту не попадёт`);
    }
  }
});

for (const w of warnings) console.warn(`предупреждение: ${w}`);

if (allOk) {
  console.log(`OK: data/*.json валидны (видео: ${videos.length}, предупреждений: ${warnings.length})`);
  process.exit(0);
} else {
  process.exit(1);
}
