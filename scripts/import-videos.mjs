/**
 * scripts/import-videos.mjs — наполнение data/videos.json из ранжира №17 GetAClassVideo.
 *
 * Берёт ranked-пул (verdict yes/borderline), сопоставляет с каналом GetAClass на Rutube
 * по нормализованному названию (+ длительность — ближайшая), тянет id/длительность/обложку
 * и пишет записи схемы v2: provider, source, poster, rank, age_min, topics, clips.
 *
 * Ручные поля существующих записей (clips, questions) сохраняются.
 * Записи, которых нет в ранжире (ручные источники), остаются как есть.
 *
 * Запуск:
 *   node scripts/import-videos.mjs                 # перезаписать data/videos.json
 *   node scripts/import-videos.mjs --dry           # только отчёт
 *   node scripts/import-videos.mjs --ranked <csv>  # другой путь к ранжиру
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const DEFAULT_RANKED = 'C:/Users/volga/GetAClassVideo/output/stage3_ranked.csv';
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const flag = (name) => process.argv.includes(`--${name}`);

const RANKED = arg('ranked', DEFAULT_RANKED);
const CHANNEL = arg('channel', '36605448');
const OUT = resolve(ROOT, arg('out', 'data/videos.json'));
const SOURCE = arg('source', 'GetAClass');
const TOPICS_MAX = 4;
const VERDICTS = new Set(['yes', 'borderline']);

// ---------- CSV ----------

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const src = text.replace(/^\uFEFF/, '');
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += ch; i += 1; continue;
    }
    if (ch === '"') { inQuotes = true; i += 1; continue; }
    if (ch === ',') { row.push(field); field = ''; i += 1; continue; }
    if (ch === '\r') { i += 1; continue; }
    if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; i += 1; continue; }
    field += ch; i += 1;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const header = (rows.shift() || []).map((h) => h.trim());
  return rows
    .filter((r) => r.length === header.length && r.some((x) => x.trim() !== ''))
    .map((r) => Object.fromEntries(header.map((h, j) => [h, r[j]])));
}

// ---------- Утилиты ----------

export function normTitle(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
}

function topicsFrom(concepts) {
  const seen = new Set();
  const out = [];
  for (const part of String(concepts || '').split(';')) {
    const t = part.trim();
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= TOPICS_MAX) break;
  }
  return out;
}

async function fetchChannel(authorId) {
  const all = [];
  for (let page = 1; page <= 80; page += 1) {
    const url = `https://rutube.ru/api/video/person/${authorId}/?limit=40&page=${page}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (physics-videos importer)' } });
    if (!res.ok) throw new Error(`Rutube API ${res.status} (page ${page})`);
    const data = await res.json();
    all.push(...(data.results || []));
    if (!data.has_next) break;
  }
  return all;
}

// ---------- Main (guard: не выполняется при импорте из тестов) ----------

const isMain = typeof process.argv[1] === 'string'
  && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  if (!existsSync(RANKED)) {
    console.error(`Не найден ранжир: ${RANKED}`);
    process.exit(1);
  }
  const ranked = parseCsv(readFileSync(RANKED, 'utf8'));
  console.log(`Ранжир: ${ranked.length} строк (${RANKED})`);

  console.log(`Канал Rutube ${CHANNEL}: загружаю список видео…`);
  const channel = await fetchChannel(CHANNEL);
  console.log(`  на канале: ${channel.length} видео`);

  const byTitle = new Map();
  for (const v of channel) {
    const k = normTitle(v.title);
    if (!byTitle.has(k)) byTitle.set(k, []);
    byTitle.get(k).push(v);
  }
  const pickMatch = (row) => {
    const cands = byTitle.get(normTitle(row.title)) || [];
    if (!cands.length) return null;
    const want = Number(row.duration_min) * 60;
    return cands.slice().sort((a, b) => Math.abs(a.duration - want) - Math.abs(b.duration - want))[0];
  };

  const existing = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
  const existingById = new Map(existing.map((v) => [v.id, v]));

  const out = [];
  const seen = new Set();
  const skipped = [];
  let pool = 0;
  let matched = 0;

  for (const row of ranked) {
    if (!VERDICTS.has(String(row.verdict_9yo || '').trim())) continue;
    pool += 1;
    const rt = pickMatch(row);
    if (!rt) { skipped.push(`нет на канале: ${row.title}`); continue; }
    if (seen.has(rt.id)) continue;
    if (!rt.thumbnail_url || !rt.duration) { skipped.push(`нет обложки/длительности: ${row.title}`); continue; }
    seen.add(rt.id);
    matched += 1;

    const prev = existingById.get(rt.id) || {};
    const age = Number(row.age_min);
    const rec = {
      id: rt.id,
      provider: 'rutube',
      title: String(rt.title || row.title).trim(),
      source: SOURCE,
      duration: Math.round(Number(rt.duration)),
      poster: rt.thumbnail_url,
      rank: Number(row.final_score) || 0,
      age_min: Number.isFinite(age) && age >= 3 ? Math.round(age) : null,
      topics: topicsFrom(row.concepts),
      clips: Array.isArray(prev.clips) ? prev.clips : [],
    };
    if (Array.isArray(prev.questions) && prev.questions.length) rec.questions = prev.questions;
    out.push(rec);
  }

  // Записи, которых нет в ранжире (ручные источники), сохраняем как есть
  for (const v of existing) if (!seen.has(v.id) && !out.some((o) => o.id === v.id)) out.push(v);

  out.sort((a, b) => (b.rank || 0) - (a.rank || 0) || String(a.title).localeCompare(String(b.title)));

  const sonOk = out.filter((v) => v.age_min == null || v.age_min <= 9).length;
  console.log(`Пул ranked (yes+borderline): ${pool}`);
  console.log(`Сопоставлено с Rutube: ${matched}`);
  console.log(`В data/videos.json: ${out.length} (из них age_min <= 9: ${sonOk})`);
  if (skipped.length) {
    console.log(`Пропущено: ${skipped.length}`);
    for (const s of skipped.slice(0, 15)) console.log(`  - ${s}`);
    if (skipped.length > 15) console.log(`  … ещё ${skipped.length - 15}`);
  }

  if (flag('dry')) {
    console.log('--dry: файл не изменён');
  } else {
    writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    console.log(`Записано: ${OUT}`);
  }
}
