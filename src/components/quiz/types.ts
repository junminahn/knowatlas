import type { Difficulty, QuizQuestion } from '@site/src/data/quiz/types';

export type QuizMode = 'study' | 'exam';

export interface QuizSetup {
  guideIds: string[];
  difficulties: Difficulty[];
  mode: QuizMode;
  /** Minutes allowed, or null for untimed. Only meaningful in exam mode. */
  timerMinutes: number | null;
  /** Requested question count; the effective count clamps to the eligible pool. */
  count: number;
}

export interface SessionItem {
  questionId: string;
  /** Presented-order option index the user selected, or null. */
  selected: number | null;
  /** Study mode: answer checked and locked. */
  checked: boolean;
}

export interface ActiveSession {
  id: string;
  seed: number;
  setup: QuizSetup;
  items: SessionItem[];
  currentIndex: number;
  startedAt: number;
  endsAt: number | null;
  updatedAt: number;
}

export interface AttemptItem {
  questionId: string;
  guideId: string;
  difficulty: Difficulty;
  stem: string;
  options: string[];
  correctIndex: number;
  /** Permutation of canonical option indices in presented order. */
  optionOrder: number[];
  /** Presented-order index selected, or null when unanswered. */
  selected: number | null;
  explanation: string;
  anchor: string;
}

export interface Attempt {
  id: string;
  finishedAt: number;
  durationMs: number;
  mode: QuizMode;
  timed: boolean;
  setupGuideIds: string[];
  difficulties: Difficulty[];
  items: AttemptItem[];
}

export interface QuizStore {
  version: 1;
  activeSession: ActiveSession | null;
  attempts: Attempt[];
  lastSetup: QuizSetup | null;
}

export type { QuizQuestion };
