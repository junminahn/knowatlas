import Link from '@docusaurus/Link';
import { useMemo } from 'react';

import { GUIDE_BY_ID, topicLabelForGuide } from '@site/src/data/quiz/topics';
import type { Difficulty } from '@site/src/data/quiz/types';

import { formatDate, formatDuration, isItemCorrect } from './engine';
import type { Attempt, QuizSetup } from './types';
import styles from './quiz.module.css';

interface ResultsViewProps {
  attempt: Attempt;
  onRetryMissed: (setup: QuizSetup) => void;
  onNewQuiz: (setup: QuizSetup) => void;
  onDashboard: () => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

function unique<T>(values: T[]): T[] {
  const seen = new Set<T>();
  const result: T[] = [];
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v);
      result.push(v);
    }
  }
  return result;
}

export default function ResultsView({ attempt, onRetryMissed, onNewQuiz, onDashboard }: ResultsViewProps) {
  const correct = attempt.items.filter(isItemCorrect).length;
  const total = attempt.items.length;
  const percent = total === 0 ? 0 : Math.round((correct / total) * 100);
  const missed = attempt.items.filter((item) => !isItemCorrect(item));

  const breakdown = useMemo(() => {
    const byDifficulty = new Map<Difficulty, { correct: number; total: number }>();
    const byTopic = new Map<string, { correct: number; total: number }>();
    for (const item of attempt.items) {
      const ok = isItemCorrect(item) ? 1 : 0;
      const d = byDifficulty.get(item.difficulty) ?? { correct: 0, total: 0 };
      d.correct += ok;
      d.total += 1;
      byDifficulty.set(item.difficulty, d);
      const topic = topicLabelForGuide(item.guideId);
      const t = byTopic.get(topic) ?? { correct: 0, total: 0 };
      t.correct += ok;
      t.total += 1;
      byTopic.set(topic, t);
    }
    return { byDifficulty, byTopic };
  }, [attempt]);

  const retrySetup: QuizSetup = {
    guideIds: unique(missed.map((i) => i.guideId)),
    difficulties: unique(missed.map((i) => i.difficulty)),
    mode: 'study',
    timerMinutes: null,
    count: Math.max(1, missed.length),
  };

  const newSetup: QuizSetup = {
    guideIds: attempt.setupGuideIds,
    difficulties: attempt.difficulties,
    mode: 'study',
    timerMinutes: null,
    count: attempt.items.length,
  };

  return (
    <div>
      <section className={styles.card} aria-labelledby="quiz-results-title">
        <h2 id="quiz-results-title">Results</h2>
        <p className={styles.scoreBig}>
          {correct}/{total} <span aria-label={`(${percent} percent)`}>({percent}%)</span>
        </p>
        <div className={styles.metaRow}>
          <span className={styles.chip}>{attempt.mode === 'study' ? 'Study' : 'Exam'} mode</span>
          {attempt.timed && <span className={styles.chip}>Timed</span>}
          <span className={styles.chip}>{formatDuration(attempt.durationMs)}</span>
          <span className={styles.chip}>{formatDate(attempt.finishedAt)}</span>
        </div>
        <div className={styles.bar} aria-hidden="true">
          <div className={styles.barFill} style={{ width: `${percent}%` }} />
        </div>
        {Array.from(breakdown.byTopic.entries()).map(([topic, s]) => (
          <p key={topic} style={{ marginBottom: '0.25rem' }}>
            {topic}: {s.correct}/{s.total}
          </p>
        ))}
        <p style={{ marginBottom: 0 }}>
          By difficulty:{' '}
          {Array.from(breakdown.byDifficulty.entries())
            .map(([level, s]) => `${level} ${s.correct}/${s.total}`)
            .join(' · ')}
        </p>
        <div className={styles.actions}>
          {missed.length > 0 && (
            <button type="button" className="button button--primary" onClick={() => onRetryMissed(retrySetup)}>
              Retry {missed.length} missed question{missed.length === 1 ? '' : 's'}
            </button>
          )}
          <button type="button" className="button button--secondary" onClick={() => onNewQuiz(newSetup)}>
            New quiz with same setup
          </button>
          <button type="button" className="button button--secondary" onClick={onDashboard}>
            Back to dashboard
          </button>
        </div>
      </section>

      <h2>Review</h2>
      {attempt.items.map((item, i) => {
        const ok = isItemCorrect(item);
        const correctPresented = item.optionOrder.indexOf(item.correctIndex);
        const guide = GUIDE_BY_ID.get(item.guideId);
        return (
          <article key={`${item.questionId}-${i}`} className={styles.reviewItem} aria-label={`Question ${i + 1}`}>
            <p>
              <strong>
                Q{i + 1}. {item.stem}
              </strong>
            </p>
            <p className={styles.answerLine}>
              <span aria-hidden="true">{ok ? '✓' : '✗'}</span>
              <span>
                Your answer:{' '}
                {item.selected === null
                  ? 'unanswered'
                  : `${OPTION_KEYS[item.selected]}. ${item.options[item.optionOrder[item.selected]]}`}
              </span>
            </p>
            {!ok && (
              <p className={styles.answerLine}>
                <span aria-hidden="true">→</span>
                <span>
                  Correct answer: {OPTION_KEYS[correctPresented]}. {item.options[item.correctIndex]}
                </span>
              </p>
            )}
            <p>{item.explanation}</p>
            <p style={{ marginBottom: 0 }}>
              <span className={styles.chip}>{item.difficulty}</span>{' '}
              {guide && <Link to={`${guide.route}#${item.anchor}`}>{guide.label}</Link>}
            </p>
          </article>
        );
      })}
    </div>
  );
}
