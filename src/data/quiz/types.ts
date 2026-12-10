export type Difficulty = 'foundational' | 'intermediate' | 'advanced';

export interface QuizQuestion {
  id: string;
  guideId: string;
  anchor: string;
  difficulty: Difficulty;
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizGuide {
  id: string;
  label: string;
  route: string;
}

export interface QuizTopicGroup {
  id: string;
  label: string;
  guides: QuizGuide[];
}

export interface QuizTopic {
  id: string;
  label: string;
  /** Guide groups shown under this topic (Cryptography has a nested PKI group). */
  groups: QuizTopicGroup[];
}
