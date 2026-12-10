import Link from '@docusaurus/Link';
import { useEffect, useRef, useState } from 'react';

import { QUESTION_BY_ID } from '@site/src/data/quiz';
import { GUIDE_BY_ID } from '@site/src/data/quiz/topics';

import { formatCountdown, optionOrderFor } from './engine';
import type { ActiveSession } from './types';
import styles from './quiz.module.css';

interface SessionPlayerProps {
  session: ActiveSession;
  onSelect: (presentedIndex: number) => void;
  onCheck: () => void;
  onGoTo: (index: number) => void;
  onSubmit: () => void;
  onExpire?: () => void;
  onAbandon: () => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function SessionPlayer({
  session,
  onSelect,
  onCheck,
  onGoTo,
  onSubmit,
  onExpire,
  onAbandon,
}: SessionPlayerProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const expiredRef = useRef(false);
  const [now, setNow] = useState(() => Date.now());

  const index = Math.min(session.currentIndex, session.items.length - 1);
  const item = session.items[index];
  const question = item ? QUESTION_BY_ID.get(item.questionId) : undefined;
  const isStudy = session.setup.mode === 'study';
  const isLast = index === session.items.length - 1;
  const unanswered = session.items.filter((i) => i.selected === null).length;

  // Timer ticking (exam with a limit only).
  useEffect(() => {
    if (!session.endsAt) {
      return undefined;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [session.endsAt]);

  // Auto-submit when the deadline passes.
  useEffect(() => {
    if (session.endsAt && now >= session.endsAt && !expiredRef.current) {
      expiredRef.current = true;
      (onExpire ?? onSubmit)();
    }
  }, [now, session.endsAt, onSubmit, onExpire]);

  // Move focus to the question heading on navigation.
  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  // Keyboard: 1-6 selects an option (when editable).
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        return;
      }
      const digit = Number(event.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= 6) {
        if (question && !(isStudy && item.checked)) {
          onSelect(digit - 1);
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [question, isStudy, item, onSelect]);

  if (!item || !question) {
    return (
      <section className={styles.card} aria-labelledby="quiz-missing-title">
        <h2 id="quiz-missing-title">Question no longer available</h2>
        <p>
          This question was removed from the question bank after the quiz started. You can move on or submit the quiz
          with the remaining questions.
        </p>
        <div className={styles.actions}>
          {!isLast && (
            <button type="button" className="button button--primary" onClick={() => onGoTo(index + 1)}>
              Next question
            </button>
          )}
          <button type="button" className="button button--secondary" onClick={onSubmit}>
            Submit quiz
          </button>
        </div>
      </section>
    );
  }

  const order = optionOrderFor(session.seed, question.id, question.options.length);
  const presented = order.map((i) => question.options[i]);
  const correctPresented = order.indexOf(question.correctIndex);
  const checked = isStudy && item.checked;
  const answeredCorrectly = checked && item.selected === correctPresented;
  const guide = GUIDE_BY_ID.get(question.guideId);
  const remainingMs = session.endsAt ? session.endsAt - now : null;

  function optionClass(presentedIndex: number): string {
    const classes = [styles.option];
    if (item.selected === presentedIndex && !checked) {
      classes.push(styles.optionSelected);
    }
    if (checked && presentedIndex === correctPresented) {
      classes.push(styles.optionCorrect);
    }
    if (checked && presentedIndex === item.selected && presentedIndex !== correctPresented) {
      classes.push(styles.optionIncorrect);
    }
    return classes.join(' ');
  }

  return (
    <section aria-labelledby="quiz-question-title">
      <div className={styles.questionMeta}>
        <span>
          Question {index + 1} of {session.items.length}
        </span>
        <span aria-hidden="true">·</span>
        <span>{isStudy ? 'Study mode' : 'Exam mode'}</span>
        {guide && (
          <>
            <span aria-hidden="true">·</span>
            <span>{guide.label}</span>
          </>
        )}
        <span className={`${styles.chip}`}>{question.difficulty}</span>
        {remainingMs !== null && (
          <span className={`${styles.timer} ${remainingMs < 60000 ? styles.timerWarning : ''}`} role="timer">
            {formatCountdown(remainingMs)}
          </span>
        )}
      </div>

      <div
        className={styles.progressTrack}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={session.items.length}
        aria-valuenow={index + 1}
        aria-label={`Question ${index + 1} of ${session.items.length}`}
      >
        <div className={styles.progressFill} style={{ width: `${((index + 1) / session.items.length) * 100}%` }} />
      </div>

      <div className={styles.card}>
        <h2 id="quiz-question-title" className={styles.stem} ref={headingRef} tabIndex={-1}>
          {question.stem}
        </h2>

        <fieldset className={styles.options}>
          <legend className="visually-hidden">Choose one answer</legend>
          {presented.map((option, presentedIndex) => (
            <button
              key={presentedIndex}
              type="button"
              className={optionClass(presentedIndex)}
              aria-pressed={item.selected === presentedIndex}
              disabled={checked}
              onClick={() => onSelect(presentedIndex)}
            >
              <span className={styles.optionKey} aria-hidden="true">
                {OPTION_KEYS[presentedIndex]}
              </span>
              <span>{option}</span>
            </button>
          ))}
        </fieldset>

        {checked && (
          <div
            className={`${styles.feedback} ${answeredCorrectly ? styles.feedbackCorrect : styles.feedbackIncorrect}`}
            role="status"
          >
            <p>
              <strong>{answeredCorrectly ? 'Correct.' : 'Not quite.'}</strong>{' '}
              {!answeredCorrectly && <>The correct answer is {OPTION_KEYS[correctPresented]}.</>}
            </p>
            <p>{question.explanation}</p>
            {guide && (
              <p>
                <Link to={`${guide.route}#${question.anchor}`}>Read the guide section</Link>
              </p>
            )}
          </div>
        )}

        <div className={styles.sessionNav}>
          <button
            type="button"
            className="button button--secondary"
            disabled={index === 0}
            onClick={() => onGoTo(index - 1)}
          >
            ← Previous
          </button>

          {isStudy && !checked && (
            <button
              type="button"
              className="button button--primary"
              disabled={item.selected === null}
              onClick={onCheck}
            >
              Check answer
            </button>
          )}

          {(!isStudy || checked) &&
            (isLast ? (
              <button type="button" className="button button--primary" onClick={onSubmit}>
                Submit quiz
              </button>
            ) : (
              <button type="button" className="button button--primary" onClick={() => onGoTo(index + 1)}>
                Next question →
              </button>
            ))}

          <span className={styles.spacer} />

          {!isStudy && (
            <span aria-live="polite">{unanswered === 0 ? 'All questions answered' : `${unanswered} unanswered`}</span>
          )}
          <button type="button" className="button button--secondary" onClick={onSubmit}>
            Submit quiz
          </button>
          <button
            type="button"
            className={`button button--secondary ${styles.dangerButton}`}
            onClick={() => {
              if (window.confirm('Abandon this quiz? Your answers to it will not be saved to your history.')) {
                onAbandon();
              }
            }}
          >
            Abandon
          </button>
        </div>
      </div>
    </section>
  );
}
