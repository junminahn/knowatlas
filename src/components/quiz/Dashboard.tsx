import { QUIZ_TOPICS } from '@site/src/data/quiz/topics';
import { ALL_QUESTIONS } from '@site/src/data/quiz';

import { formatDate, formatDuration } from './engine';
import { scoreAttempt } from './engine';
import type { QuizStats } from './store';
import type { Attempt, QuizStore } from './types';
import styles from './quiz.module.css';

interface DashboardProps {
  store: QuizStore;
  stats: QuizStats;
  onResume: () => void;
  onNewQuiz: () => void;
  onReview: (attempt: Attempt) => void;
  onAbandon: () => void;
  onReset: () => void;
}

const bankCountByGuide = new Map<string, number>();
for (const q of ALL_QUESTIONS) {
  bankCountByGuide.set(q.guideId, (bankCountByGuide.get(q.guideId) ?? 0) + 1);
}

function percent(correct: number, total: number): number {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}

export default function Dashboard({ store, stats, onResume, onNewQuiz, onReview, onAbandon, onReset }: DashboardProps) {
  const active = store.activeSession;
  const answeredCount = active ? active.items.filter((item) => item.selected !== null).length : 0;

  return (
    <div>
      {active && (
        <section className={`${styles.card} ${styles.resumeCard}`} aria-labelledby="quiz-resume-title">
          <h2 id="quiz-resume-title">Quiz in progress</h2>
          <p>
            {active.items.length} questions · {active.setup.mode === 'study' ? 'Study' : 'Exam'} mode · {answeredCount}{' '}
            answered · started {formatDate(active.startedAt)}
          </p>
          <div className={styles.actions}>
            <button type="button" className="button button--primary" onClick={onResume}>
              Continue where you stopped
            </button>
            <button type="button" className="button button--secondary" onClick={onAbandon}>
              Abandon this quiz
            </button>
          </div>
        </section>
      )}

      <div className={styles.statGrid} aria-label="Quiz totals">
        <div className={styles.stat}>
          <span className={styles.statValue}>{stats.completedQuizzes}</span>
          <span className={styles.statLabel}>Quizzes completed</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{stats.totalAnswered}</span>
          <span className={styles.statLabel}>Questions answered</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>
            {stats.accuracy === null ? '—' : `${Math.round(stats.accuracy * 100)}%`}
          </span>
          <span className={styles.statLabel}>Overall accuracy</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>
            {stats.bestScorePercent === null ? '—' : `${stats.bestScorePercent}%`}
          </span>
          <span className={styles.statLabel}>Best score</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatDuration(stats.totalDurationMs)}</span>
          <span className={styles.statLabel}>Time quizzing</span>
        </div>
      </div>

      <section className={styles.card} aria-labelledby="quiz-progress-title">
        <h2 id="quiz-progress-title">Progress by guide</h2>
        {stats.totalAnswered === 0 ? (
          <p>
            No questions answered yet. Set up a short quiz — five questions is enough to start — and your progress will
            appear here. Progress is stored only in this browser.
          </p>
        ) : (
          QUIZ_TOPICS.map((topic) => (
            <div key={topic.id}>
              <h3 className={styles.topicHeading}>{topic.label}</h3>
              {topic.groups.map((group) => (
                <div key={group.id}>
                  {topic.groups.length > 1 && <h4 className={styles.groupHeading}>{group.label}</h4>}
                  {group.guides.map((guide) => {
                    const guideStats = stats.byGuide.get(guide.id);
                    const answered = guideStats?.answered ?? 0;
                    const correct = guideStats?.correct ?? 0;
                    const bank = bankCountByGuide.get(guide.id) ?? 0;
                    return (
                      <div key={guide.id} className={styles.guideRow}>
                        <span>{guide.label}</span>
                        <span>
                          {answered === 0
                            ? 'Not started'
                            : `${correct}/${answered} correct · ${percent(correct, answered)}%`}
                        </span>
                        <div className={styles.bar} aria-hidden="true">
                          <div className={styles.barFill} style={{ width: `${percent(correct, answered)}%` }} />
                        </div>
                        <span className={styles.guideMeta}>
                          {answered} of {bank} questions attempted
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ))
        )}
        <div className={styles.actions}>
          <button type="button" className="button button--primary" onClick={onNewQuiz}>
            New quiz
          </button>
        </div>
      </section>

      {store.attempts.length > 0 && (
        <section className={styles.card} aria-labelledby="quiz-history-title">
          <h2 id="quiz-history-title">History</h2>
          {store.attempts.slice(0, 10).map((attempt) => {
            const { correct, total } = scoreAttempt(attempt.items);
            return (
              <div key={attempt.id} className={styles.historyRow}>
                <span>
                  <strong>
                    {correct}/{total} ({percent(correct, total)}%)
                  </strong>{' '}
                  · {attempt.mode === 'study' ? 'Study' : 'Exam'}
                  {attempt.timed ? ' · timed' : ''} · {formatDuration(attempt.durationMs)} ·{' '}
                  {formatDate(attempt.finishedAt)}
                </span>
                <button type="button" className="button button--secondary button--sm" onClick={() => onReview(attempt)}>
                  Review
                </button>
              </div>
            );
          })}
        </section>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={`button button--secondary ${styles.dangerButton}`}
          disabled={store.attempts.length === 0 && !active}
          onClick={() => {
            if (window.confirm('Delete all quiz progress stored in this browser? This cannot be undone.')) {
              onReset();
            }
          }}
        >
          Reset all quiz progress
        </button>
      </div>
    </div>
  );
}
