import aiSecurityScanning from './questions/ai-security-scanning.json';
import authentication from './questions/authentication.json';
import certificatesPki from './questions/certificates-pki.json';
import cryptography from './questions/cryptography.json';
import identityProtocols from './questions/identity-protocols.json';
import messaging from './questions/messaging.json';
import networking from './questions/networking.json';
import rendering from './questions/rendering.json';
import systemDesign from './questions/system-design.json';
import tools from './questions/tools.json';
import unixLinux from './questions/unix-linux.json';
import type { QuizQuestion } from './types';

export const ALL_QUESTIONS: QuizQuestion[] = (
  [
    ...aiSecurityScanning,
    ...authentication,
    ...identityProtocols,
    ...cryptography,
    ...certificatesPki,
    ...messaging,
    ...networking,
    ...rendering,
    ...systemDesign,
    ...tools,
    ...unixLinux,
  ] as QuizQuestion[]
).slice();

export const QUESTION_BY_ID = new Map<string, QuizQuestion>(ALL_QUESTIONS.map((q) => [q.id, q]));

export type { Difficulty, QuizGuide, QuizQuestion, QuizTopic, QuizTopicGroup } from './types';
