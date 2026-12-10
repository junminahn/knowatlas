#!/usr/bin/env node
// Validates the quiz question bank against the guides it cites:
// unique ids, shape, exactly one correct option, known guide ids, and that
// each source anchor resolves to a real heading in docs/<guideId>.md.
// Run via `pnpm quiz:validate` (also wired into `pnpm lint` for CI).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bankDir = join(root, 'src/data/quiz/questions');
const DIFFICULTIES = new Set(['foundational', 'intermediate', 'advanced']);

function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\w\s-]/gu, '')
    .replace(/\s+/g, '-');
}

const anchorCache = new Map();
function anchorsForGuide(guideId) {
  if (anchorCache.has(guideId)) return anchorCache.get(guideId);
  const path = join(root, 'docs', `${guideId}.md`);
  const anchors = new Set();
  if (existsSync(path)) {
    const seen = new Map();
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const match = line.match(/^#{1,6}\s+(.+)$/);
      if (match) {
        const base = slugify(match[1]);
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        anchors.add(count === 0 ? base : `${base}-${count}`);
      }
    }
  }
  anchorCache.set(guideId, anchors);
  return anchors;
}

const errors = [];
const questions = [];
for (const file of readdirSync(bankDir)
  .filter((f) => f.endsWith('.json'))
  .sort()) {
  const parsed = JSON.parse(readFileSync(join(bankDir, file), 'utf8'));
  if (!Array.isArray(parsed)) {
    errors.push(`${file}: top level must be an array`);
    continue;
  }
  for (const q of parsed) questions.push({ ...q, _file: file });
}

const ids = new Set();
const byGuide = new Map();
const byDifficulty = new Map();

for (const q of questions) {
  const where = `${q._file} :: ${q.id ?? '(missing id)'}`;
  if (typeof q.id !== 'string' || q.id.length === 0) errors.push(`${where}: id must be a non-empty string`);
  else if (ids.has(q.id)) errors.push(`${where}: duplicate id`);
  else ids.add(q.id);

  if (typeof q.guideId !== 'string' || !existsSync(join(root, 'docs', `${q.guideId}.md`))) {
    errors.push(`${where}: unknown guideId "${q.guideId}"`);
  } else if (typeof q.anchor !== 'string' || !anchorsForGuide(q.guideId).has(q.anchor)) {
    errors.push(`${where}: anchor "${q.anchor}" not found in docs/${q.guideId}.md`);
  }

  if (!DIFFICULTIES.has(q.difficulty)) errors.push(`${where}: invalid difficulty "${q.difficulty}"`);
  if (typeof q.stem !== 'string' || q.stem.trim().length === 0) errors.push(`${where}: stem is empty`);
  if (!Array.isArray(q.options) || q.options.length < 2) {
    errors.push(`${where}: options must be an array of at least 2`);
  } else {
    if (q.options.some((o) => typeof o !== 'string' || o.trim().length === 0)) {
      errors.push(`${where}: every option must be a non-empty string`);
    }
    if (new Set(q.options).size !== q.options.length) errors.push(`${where}: duplicate option text`);
  }
  if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= (q.options?.length ?? 0)) {
    errors.push(`${where}: correctIndex out of range`);
  }
  if (typeof q.explanation !== 'string' || q.explanation.trim().length === 0) {
    errors.push(`${where}: explanation is empty`);
  }

  if (typeof q.guideId === 'string') byGuide.set(q.guideId, (byGuide.get(q.guideId) ?? 0) + 1);
  if (typeof q.difficulty === 'string') byDifficulty.set(q.difficulty, (byDifficulty.get(q.difficulty) ?? 0) + 1);
}

// Every guide must have at least one question.
function walkMd(dir, prefix = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walkMd(join(dir, entry.name), rel);
    else if (entry.isFile() && entry.name.endsWith('.md')) {
      const guideId = rel.slice(0, -3);
      if (!byGuide.has(guideId)) errors.push(`guide without questions: ${guideId}`);
    }
  }
}
walkMd(join(root, 'docs'));

console.log(`Quiz bank: ${questions.length} questions across ${byGuide.size} guides`);
for (const [guide, count] of [...byGuide.entries()].sort()) console.log(`  ${guide}: ${count}`);
console.log(`Difficulty: ${[...byDifficulty.entries()].map(([k, v]) => `${k}=${v}`).join(' · ')}`);

if (errors.length > 0) {
  console.error(`\n${errors.length} validation error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('Quiz bank validation passed.');
