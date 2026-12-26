import { ScenarioAssertionError } from './scenarios';

export type FailureClass = 'missing-import' | 'assertion' | 'other';

const MISSING_IMPORT =
  /Cannot find (?:module|package)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|TS2307|TS2305|Failed to resolve import|Could not resolve|Failed to fetch dynamically imported module|Failed to load url/;
const ASSERTION = /AssertionError|ScenarioAssertionError/;

/**
 * Classifies a thrown error or the captured output of a runner step. A missing import never reaches
 * a scenario assertion, so the two must not be confused.
 */
export function classifyFailure(input: unknown): FailureClass {
  if (input instanceof ScenarioAssertionError) return 'assertion';
  const text = input instanceof Error ? `${input.name}: ${input.message}` : String(input);
  if (MISSING_IMPORT.test(text)) return 'missing-import';
  if (ASSERTION.test(text)) return 'assertion';
  return 'other';
}
