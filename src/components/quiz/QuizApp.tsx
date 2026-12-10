import { useCallback, useEffect, useMemo, useState } from 'react';

import { QUESTION_BY_ID } from '@site/src/data/quiz';
import { ALL_GUIDES, GUIDE_BY_ID } from '@site/src/data/quiz/topics';

import Dashboard from './Dashboard';
import { buildSessionItems, newSeed, newSessionId, optionOrderFor } from './engine';
import ResultsView from './ResultsView';
import SessionPlayer from './SessionPlayer';
import SetupForm from './SetupForm';
import { appendAttempt, clearStore, computeStats, defaultSetup, emptyStore, loadStore, saveStore } from './store';
import type { ActiveSession, Attempt, QuizSetup, QuizStore } from './types';
import styles from './quiz.module.css';

type View = 'dashboard' | 'setup' | 'session' | 'results';

function buildAttempt(session: ActiveSession): Attempt | null {
  const now = Date.now();
  const effectiveFinish = session.endsAt ? Math.min(now, session.endsAt) : now;
  const items = session.items.flatMap((item) => {
    const question = QUESTION_BY_ID.get(item.questionId);
    if (!question) {
      return [];
    }
    return [
      {
        questionId: question.id,
        guideId: question.guideId,
        difficulty: question.difficulty,
        stem: question.stem,
        options: question.options.slice(),
        correctIndex: question.correctIndex,
        optionOrder: optionOrderFor(session.seed, question.id, question.options.length),
        selected: item.selected,
        explanation: question.explanation,
        anchor: question.anchor,
      },
    ];
  });
  if (items.length === 0) {
    return null;
  }
  return {
    id: session.id,
    finishedAt: now,
    durationMs: Math.max(0, effectiveFinish - session.startedAt),
    mode: session.setup.mode,
    timed: session.endsAt !== null,
    setupGuideIds: session.setup.guideIds.slice(),
    difficulties: session.setup.difficulties.slice(),
    items,
  };
}

export default function QuizApp() {
  const [loaded, setLoaded] = useState(false);
  const [store, setStore] = useState<QuizStore>(() => emptyStore());
  const [view, setView] = useState<View>('dashboard');
  const [reviewAttempt, setReviewAttempt] = useState<Attempt | null>(null);
  const [setupInitial, setSetupInitial] = useState<QuizSetup | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);

  const stats = useMemo(() => computeStats(store.attempts), [store.attempts]);

  const persist = useCallback((next: QuizStore) => {
    setStore(next);
    setStorageFailed(!saveStore(next));
  }, []);

  // Hydrate from localStorage after mount (SSR renders a loading shell only).
  useEffect(() => {
    const { store: loadedStore, recoveredFromCorruption } = loadStore();
    setRecovered(recoveredFromCorruption);
    let initialStore = loadedStore;
    let nextView: View = 'dashboard';
    let pendingReview: Attempt | null = null;

    // A timed exam whose deadline passed while away auto-submits on return.
    const active = loadedStore.activeSession;
    if (active && active.endsAt !== null && active.endsAt <= Date.now()) {
      const attempt = buildAttempt(active);
      if (attempt) {
        initialStore = appendAttempt(loadedStore, attempt);
        pendingReview = attempt;
        nextView = 'results';
      } else {
        initialStore = { ...loadedStore, activeSession: null };
      }
    }

    // Deep link: /quiz?guide=<guideId> pre-fills the setup with that guide.
    const params = new URLSearchParams(window.location.search);
    const guideParam = params.get('guide');
    if (guideParam && GUIDE_BY_ID.has(guideParam) && nextView === 'dashboard') {
      const base = defaultSetup(
        initialStore.lastSetup,
        ALL_GUIDES.map((g) => g.id),
      );
      setSetupInitial({ ...base, guideIds: [guideParam] });
      nextView = 'setup';
    }

    setStore(initialStore);
    if (pendingReview) {
      setReviewAttempt(pendingReview);
    }
    setView(nextView);
    setLoaded(true);
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startQuiz = useCallback(
    (setup: QuizSetup, skipConfirm = false) => {
      if (store.activeSession && !skipConfirm) {
        const proceed = window.confirm('You already have a quiz in progress. Discard it and start a new quiz?');
        if (!proceed) {
          return;
        }
      }
      const seed = newSeed();
      const items = buildSessionItems(Array.from(QUESTION_BY_ID.values()), setup, seed);
      if (items.length === 0) {
        return;
      }
      const now = Date.now();
      const session: ActiveSession = {
        id: newSessionId(),
        seed,
        setup,
        items,
        currentIndex: 0,
        startedAt: now,
        endsAt: setup.mode === 'exam' && setup.timerMinutes !== null ? now + setup.timerMinutes * 60000 : null,
        updatedAt: now,
      };
      persist({ ...store, activeSession: session, lastSetup: setup });
      setView('session');
    },
    [persist, store],
  );

  const updateSession = useCallback(
    (mutate: (session: ActiveSession) => ActiveSession) => {
      if (!store.activeSession) {
        return;
      }
      const next: ActiveSession = { ...mutate(store.activeSession), updatedAt: Date.now() };
      persist({ ...store, activeSession: next });
    },
    [persist, store],
  );

  const completeSession = useCallback(
    (force = false) => {
      const session = store.activeSession;
      if (!session) {
        return;
      }
      if (!force && session.setup.mode === 'exam') {
        const unanswered = session.items.filter((i) => i.selected === null).length;
        if (unanswered > 0) {
          const proceed = window.confirm(
            `${unanswered} question${unanswered === 1 ? '' : 's'} unanswered. Submit anyway?`,
          );
          if (!proceed) {
            return;
          }
        }
      }
      const attempt = buildAttempt(session);
      if (attempt) {
        persist(appendAttempt(store, attempt));
        setReviewAttempt(attempt);
        setView('results');
      } else {
        persist({ ...store, activeSession: null });
        setView('dashboard');
      }
    },
    [persist, store],
  );

  const abandonSession = useCallback(() => {
    persist({ ...store, activeSession: null });
    setView('dashboard');
  }, [persist, store]);

  const resetAll = useCallback(() => {
    clearStore();
    setStore(emptyStore());
    setReviewAttempt(null);
    setView('dashboard');
  }, []);

  const openNewQuiz = useCallback(
    (preset?: QuizSetup) => {
      setSetupInitial(
        preset ??
          defaultSetup(
            store.lastSetup,
            ALL_GUIDES.map((g) => g.id),
          ),
      );
      setView('setup');
    },
    [store.lastSetup],
  );

  if (!loaded) {
    return (
      <div className={styles.quiz}>
        <p role="status">Loading your quiz progress…</p>
      </div>
    );
  }

  const active = store.activeSession;

  return (
    <div className={styles.quiz}>
      <header className={styles.header}>
        <h1>Quiz</h1>
        <p className={styles.lede}>
          Test yourself on the guides: pick topics, a question count, and a difficulty, then answer in Study mode
          (immediate feedback) or Exam mode (feedback at the end). Progress is stored only in this browser — no account,
          nothing leaves your device.
        </p>
      </header>

      {recovered && (
        <div className={styles.notice} role="alert">
          Your saved quiz progress was unreadable, so it was set aside and a fresh start was prepared. A backup copy was
          kept in this browser under a recovery key.
        </div>
      )}
      {storageFailed && (
        <div className={styles.notice} role="alert">
          This browser refused to save quiz progress (storage may be full or blocked). Your quiz will work for this
          visit, but progress may not persist after reload.
        </div>
      )}

      {view === 'dashboard' && (
        <Dashboard
          store={store}
          stats={stats}
          onResume={() => setView('session')}
          onNewQuiz={() => openNewQuiz()}
          onReview={(attempt) => {
            setReviewAttempt(attempt);
            setView('results');
          }}
          onAbandon={() => {
            if (window.confirm('Abandon the quiz in progress? Its answers will not be saved to your history.')) {
              abandonSession();
            }
          }}
          onReset={resetAll}
        />
      )}

      {view === 'setup' && (
        <SetupForm
          initial={
            setupInitial ??
            defaultSetup(
              store.lastSetup,
              ALL_GUIDES.map((g) => g.id),
            )
          }
          hasActiveSession={active !== null}
          onStart={(setup) => startQuiz(setup)}
          onCancel={() => setView('dashboard')}
        />
      )}

      {view === 'session' && active && (
        <SessionPlayer
          session={active}
          onSelect={(presentedIndex) =>
            updateSession((s) => ({
              ...s,
              items: s.items.map((item, i) => (i === s.currentIndex ? { ...item, selected: presentedIndex } : item)),
            }))
          }
          onCheck={() =>
            updateSession((s) => ({
              ...s,
              items: s.items.map((item, i) => (i === s.currentIndex ? { ...item, checked: true } : item)),
            }))
          }
          onGoTo={(index) =>
            updateSession((s) => ({ ...s, currentIndex: Math.max(0, Math.min(index, s.items.length - 1)) }))
          }
          onSubmit={() => completeSession(false)}
          onExpire={() => completeSession(true)}
          onAbandon={abandonSession}
        />
      )}

      {view === 'results' && reviewAttempt && (
        <ResultsView
          attempt={reviewAttempt}
          onRetryMissed={(setup) => startQuiz(setup, true)}
          onNewQuiz={(setup) => openNewQuiz(setup)}
          onDashboard={() => setView('dashboard')}
        />
      )}

      {view === 'results' && !reviewAttempt && (
        <div className={styles.card}>
          <p>No results to show.</p>
          <button type="button" className="button button--secondary" onClick={() => setView('dashboard')}>
            Back to dashboard
          </button>
        </div>
      )}
    </div>
  );
}
