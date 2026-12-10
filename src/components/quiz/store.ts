import type { Attempt, QuizSetup, QuizStore } from './types';

export const STORAGE_KEY = 'knowatlas-quiz:v1';
const MAX_ATTEMPTS = 200;

export function emptyStore(): QuizStore {
  return { version: 1, activeSession: null, attempts: [], lastSetup: null };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function looksLikeStore(value: unknown): value is QuizStore {
  return (
    isRecord(value) &&
    value.version === 1 &&
    (value.activeSession === null || isRecord(value.activeSession)) &&
    Array.isArray(value.attempts) &&
    (value.lastSetup === null || isRecord(value.lastSetup))
  );
}

export interface LoadResult {
  store: QuizStore;
  recoveredFromCorruption: boolean;
}

export function loadStore(): LoadResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { store: emptyStore(), recoveredFromCorruption: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (looksLikeStore(parsed)) {
      return { store: parsed, recoveredFromCorruption: false };
    }
    quarantine(raw);
    return { store: emptyStore(), recoveredFromCorruption: true };
  } catch {
    return { store: emptyStore(), recoveredFromCorruption: false };
  }
}

function quarantine(raw: string): void {
  try {
    window.localStorage.setItem(`${STORAGE_KEY}:corrupt-${Date.now()}`, raw);
  } catch {
    // Quarantine is best-effort; starting fresh is the recovery path.
  }
}

/** Returns false when persistence fails (quota or private mode); caller should warn. */
export function saveStore(store: QuizStore): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function clearStore(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing else to do; the in-memory state is already reset.
  }
}

export function appendAttempt(store: QuizStore, attempt: Attempt): QuizStore {
  const attempts = [attempt].concat(store.attempts).slice(0, MAX_ATTEMPTS);
  return { ...store, attempts, activeSession: null };
}

export interface GuideStats {
  answered: number;
  correct: number;
}

export interface QuizStats {
  totalAnswered: number;
  totalCorrect: number;
  accuracy: number | null;
  completedQuizzes: number;
  bestScorePercent: number | null;
  totalDurationMs: number;
  byGuide: Map<string, GuideStats>;
  missedQuestionIds: string[];
}

export function computeStats(attempts: readonly Attempt[]): QuizStats {
  const byGuide = new Map<string, GuideStats>();
  let totalAnswered = 0;
  let totalCorrect = 0;
  let bestScorePercent: number | null = null;
  let totalDurationMs = 0;

  for (const attempt of attempts) {
    totalDurationMs += attempt.durationMs;
    let correct = 0;
    for (const item of attempt.items) {
      totalAnswered += 1;
      const stats = byGuide.get(item.guideId) ?? { answered: 0, correct: 0 };
      stats.answered += 1;
      const ok = item.selected !== null && item.optionOrder[item.selected] === item.correctIndex;
      if (ok) {
        correct += 1;
        stats.correct += 1;
      }
      byGuide.set(item.guideId, stats);
    }
    if (attempt.items.length > 0) {
      const percent = Math.round((correct / attempt.items.length) * 100);
      bestScorePercent = bestScorePercent === null ? percent : Math.max(bestScorePercent, percent);
    }
  }

  // A question answered correctly in the most recent attempt is no longer "missed";
  // derive the current missed set from the latest outcome per question.
  const latestOutcome = new Map<string, boolean>();
  for (let i = attempts.length - 1; i >= 0; i--) {
    for (const item of attempts[i].items) {
      const ok = item.selected !== null && item.optionOrder[item.selected] === item.correctIndex;
      latestOutcome.set(item.questionId, ok);
    }
  }
  const missedQuestionIds = Array.from(latestOutcome.entries())
    .filter(([, ok]) => !ok)
    .map(([id]) => id);

  return {
    totalAnswered,
    totalCorrect,
    accuracy: totalAnswered === 0 ? null : totalCorrect / totalAnswered,
    completedQuizzes: attempts.length,
    bestScorePercent,
    totalDurationMs,
    byGuide,
    missedQuestionIds,
  };
}

export function defaultSetup(lastSetup: QuizSetup | null, allGuideIds: string[]): QuizSetup {
  if (lastSetup) {
    return lastSetup;
  }
  return {
    guideIds: allGuideIds.slice(),
    difficulties: ['foundational', 'intermediate', 'advanced'],
    mode: 'study',
    timerMinutes: null,
    count: 10,
  };
}
