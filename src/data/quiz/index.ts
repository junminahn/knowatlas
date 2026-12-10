import authentication from './questions/authentication.json';
import certificatesPki from './questions/certificates-pki.json';
import cryptography from './questions/cryptography.json';
import identityProtocols from './questions/identity-protocols.json';
import networking from './questions/networking.json';
import tools from './questions/tools.json';
import type { QuizQuestion } from './types';

export const ALL_QUESTIONS: QuizQuestion[] = (
  [
    ...authentication,
    ...identityProtocols,
    ...cryptography,
    ...certificatesPki,
    ...networking,
    ...tools,
  ] as QuizQuestion[]
).slice();

export const QUESTION_BY_ID = new Map<string, QuizQuestion>(ALL_QUESTIONS.map((q) => [q.id, q]));

export type { Difficulty, QuizGuide, QuizQuestion, QuizTopic, QuizTopicGroup } from './types';
