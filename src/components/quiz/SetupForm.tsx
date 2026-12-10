import { useMemo, useState } from 'react';

import { ALL_QUESTIONS } from '@site/src/data/quiz';
import { QUIZ_TOPICS } from '@site/src/data/quiz/topics';
import type { Difficulty } from '@site/src/data/quiz/types';

import { eligibleCount } from './engine';
import type { QuizSetup } from './types';
import styles from './quiz.module.css';

interface SetupFormProps {
  initial: QuizSetup;
  hasActiveSession: boolean;
  onStart: (setup: QuizSetup) => void;
  onCancel: () => void;
}

const DIFFICULTIES: { id: Difficulty; label: string; hint: string }[] = [
  { id: 'foundational', label: 'Foundational', hint: 'recall a definition or mechanism' },
  { id: 'intermediate', label: 'Intermediate', hint: 'apply or compare patterns' },
  { id: 'advanced', label: 'Advanced', hint: 'reason through a scenario' },
];

const COUNT_PRESETS = [5, 10, 15, 20];
const TIMER_OPTIONS: { label: string; minutes: number | null }[] = [
  { label: 'No timer', minutes: null },
  { label: '5 minutes', minutes: 5 },
  { label: '10 minutes', minutes: 10 },
  { label: '15 minutes', minutes: 15 },
  { label: '20 minutes', minutes: 20 },
];

export default function SetupForm({ initial, hasActiveSession, onStart, onCancel }: SetupFormProps) {
  const [guideIds, setGuideIds] = useState<string[]>(initial.guideIds);
  const [difficulties, setDifficulties] = useState<Difficulty[]>(initial.difficulties);
  const [mode, setMode] = useState<QuizSetup['mode']>(initial.mode);
  const [timerMinutes, setTimerMinutes] = useState<number | null>(initial.timerMinutes);
  const [count, setCount] = useState<number>(initial.count);

  const available = useMemo(() => eligibleCount(ALL_QUESTIONS, guideIds, difficulties), [guideIds, difficulties]);
  const effectiveCount = Math.min(count, available);

  function toggleGuide(id: string, checked: boolean) {
    setGuideIds((prev) => (checked ? (prev.includes(id) ? prev : prev.concat(id)) : prev.filter((g) => g !== id)));
  }

  function toggleMany(ids: string[], checked: boolean) {
    setGuideIds((prev) => {
      if (checked) {
        const next = prev.slice();
        for (const id of ids) {
          if (!next.includes(id)) {
            next.push(id);
          }
        }
        return next;
      }
      return prev.filter((g) => !ids.includes(g));
    });
  }

  function toggleDifficulty(id: Difficulty, checked: boolean) {
    setDifficulties((prev) => (checked ? (prev.includes(id) ? prev : prev.concat(id)) : prev.filter((d) => d !== id)));
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (available > 0) {
          onStart({ guideIds, difficulties, mode, timerMinutes: mode === 'exam' ? timerMinutes : null, count });
        }
      }}
    >
      <fieldset className={styles.fieldset}>
        <legend>Topics and guides</legend>
        {QUIZ_TOPICS.map((topic) => {
          const topicGuideIds = topic.groups.flatMap((g) => g.guides.map((guide) => guide.id));
          const topicChecked = topicGuideIds.every((id) => guideIds.includes(id));
          return (
            <div key={topic.id}>
              <label className={styles.checkItem}>
                <input
                  type="checkbox"
                  checked={topicChecked}
                  onChange={(event) => toggleMany(topicGuideIds, event.target.checked)}
                />
                <span className={styles.checkItemTopic}>{topic.label}</span>
              </label>
              {topic.groups.map((group) => (
                <div key={group.id} style={{ marginLeft: '1.4rem' }}>
                  {topic.groups.length > 1 && (
                    <label className={styles.checkItem}>
                      <input
                        type="checkbox"
                        checked={group.guides.every((g) => guideIds.includes(g.id))}
                        onChange={(event) =>
                          toggleMany(
                            group.guides.map((g) => g.id),
                            event.target.checked,
                          )
                        }
                      />
                      <span className={styles.checkItemTopic}>{group.label}</span>
                    </label>
                  )}
                  <div style={{ marginLeft: '1.4rem' }}>
                    {group.guides.map((guide) => (
                      <label key={guide.id} className={styles.checkItem}>
                        <input
                          type="checkbox"
                          checked={guideIds.includes(guide.id)}
                          onChange={(event) => toggleGuide(guide.id, event.target.checked)}
                        />
                        <span>{guide.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>Difficulty</legend>
        <div className={styles.checkList}>
          {DIFFICULTIES.map((d) => (
            <label key={d.id} className={styles.checkItem}>
              <input
                type="checkbox"
                checked={difficulties.includes(d.id)}
                onChange={(event) => toggleDifficulty(d.id, event.target.checked)}
              />
              <span>
                <strong>{d.label}</strong> — {d.hint}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>Number of questions</legend>
        <div className={styles.chipRow} role="group" aria-label="Question count presets">
          {COUNT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={styles.chipButton}
              aria-pressed={count === preset && effectiveCount === preset}
              onClick={() => setCount(preset)}
            >
              {preset}
            </button>
          ))}
          <button
            type="button"
            className={styles.chipButton}
            aria-pressed={count >= available && available > 0}
            onClick={() => setCount(available)}
          >
            All available ({available})
          </button>
        </div>
        <p className={styles.availableNote}>
          {available === 0
            ? 'No questions match this selection. Choose more guides or difficulties.'
            : `${effectiveCount} question${effectiveCount === 1 ? '' : 's'} will be drawn from ${available} available, spread across the selected guides.`}
        </p>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>Mode</legend>
        <div className={styles.checkList}>
          <label className={styles.checkItem}>
            <input type="radio" name="quiz-mode" checked={mode === 'study'} onChange={() => setMode('study')} />
            <span>
              <strong>Study</strong> — check each answer immediately, with an explanation and a link to the guide
              section.
            </span>
          </label>
          <label className={styles.checkItem}>
            <input type="radio" name="quiz-mode" checked={mode === 'exam'} onChange={() => setMode('exam')} />
            <span>
              <strong>Exam</strong> — answer everything first, navigate freely, get feedback at the end.
            </span>
          </label>
        </div>
        {mode === 'exam' && (
          <p>
            <label htmlFor="quiz-timer" className={styles.countLabel}>
              Time limit:{' '}
            </label>
            <select
              id="quiz-timer"
              className={styles.select}
              value={timerMinutes === null ? 'none' : String(timerMinutes)}
              onChange={(event) => setTimerMinutes(event.target.value === 'none' ? null : Number(event.target.value))}
            >
              {TIMER_OPTIONS.map((option) => (
                <option key={option.label} value={option.minutes === null ? 'none' : String(option.minutes)}>
                  {option.label}
                </option>
              ))}
            </select>
          </p>
        )}
      </fieldset>

      {hasActiveSession && (
        <div className={styles.notice} role="note">
          You have a quiz in progress. Starting a new one will ask whether to discard it.
        </div>
      )}

      <div className={styles.actions}>
        <button type="submit" className="button button--primary" disabled={available === 0}>
          Start quiz ({effectiveCount} questions)
        </button>
        <button type="button" className="button button--secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
