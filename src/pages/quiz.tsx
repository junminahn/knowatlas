import Layout from '@theme/Layout';

import QuizApp from '@site/src/components/quiz/QuizApp';

export default function QuizPage() {
  return (
    <Layout
      title="Quiz"
      description="Self-test on The Knowledge Atlas guides: build a quiz by topic, guide, question count, and difficulty, with progress saved in your browser."
    >
      <main>
        <QuizApp />
      </main>
    </Layout>
  );
}
