import type { Difficulty, QuizQuestion } from '@site/src/data/quiz/types';

import type { AttemptItem, QuizSetup, SessionItem } from './types';

/** Deterministic PRNG (mulberry32) so a stored seed reproduces a session exactly. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function shuffled<T>(values: readonly T[], rng: () => number): T[] {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/** Presented order of canonical option indices for one question in one session. */
export function optionOrderFor(seed: number, questionId: string, optionCount: number): number[] {
  const indices = Array.from({ length: optionCount }, (_, i) => i);
  return shuffled(indices, createRng((seed ^ hashString(questionId)) >>> 0));
}

export function eligibleQuestions(
  bank: readonly QuizQuestion[],
  guideIds: readonly string[],
  difficulties: readonly Difficulty[],
): QuizQuestion[] {
  const guides = new Set(guideIds);
  const levels = new Set(difficulties);
  return bank.filter((q) => guides.has(q.guideId) && levels.has(q.difficulty));
}

export function eligibleCount(
  bank: readonly QuizQuestion[],
  guideIds: readonly string[],
  difficulties: readonly Difficulty[],
): number {
  return eligibleQuestions(bank, guideIds, difficulties).length;
}

/**
 * Stratified sampling: shuffle within each guide, then draw round-robin across
 * guides so a quiz spans the selected guides instead of clumping in one.
 */
export function buildSessionItems(bank: readonly QuizQuestion[], setup: QuizSetup, seed: number): SessionItem[] {
  const rng = createRng(seed);
  const pool = eligibleQuestions(bank, setup.guideIds, setup.difficulties);

  const byGuide = new Map<string, QuizQuestion[]>();
  for (const guideId of setup.guideIds) {
    const own = pool.filter((q) => q.guideId === guideId);
    if (own.length > 0) {
      byGuide.set(guideId, shuffled(own, rng));
    }
  }

  const guideOrder = shuffled(Array.from(byGuide.keys()), rng);
  const target = Math.max(0, Math.min(setup.count, pool.length));
  const picked: QuizQuestion[] = [];
  let progressed = true;
  while (picked.length < target && progressed) {
    progressed = false;
    for (const guideId of guideOrder) {
      if (picked.length >= target) {
        break;
      }
      const queue = byGuide.get(guideId);
      if (queue && queue.length > 0) {
        picked.push(queue.shift() as QuizQuestion);
        progressed = true;
      }
    }
  }

  return shuffled(picked, rng).map((q) => ({ questionId: q.id, selected: null, checked: false }));
}

export function presentedOptions(question: QuizQuestion, seed: number): string[] {
  return optionOrderFor(seed, question.id, question.options.length).map((i) => question.options[i]);
}

export function isItemCorrect(item: AttemptItem): boolean {
  return item.selected !== null && item.optionOrder[item.selected] === item.correctIndex;
}

export function scoreAttempt(items: readonly AttemptItem[]): { correct: number; total: number } {
  let correct = 0;
  for (const item of items) {
    if (isItemCorrect(item)) {
      correct += 1;
    }
  }
  return { correct, total: items.length };
}

export function newSessionId(): string {
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function newSeed(): number {
  return Math.floor(Math.random() * 4294967295) >>> 0;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    return `${seconds}s`;
  }
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
