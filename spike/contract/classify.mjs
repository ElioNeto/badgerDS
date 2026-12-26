// Single failure classifier shared by the contract tests (TypeScript) and the consumer runner (Node).
// A missing import never reaches a scenario assertion, and a missing artifact never reaches the
// install, so the three classes must not be confused.

const MISSING_IMPORT =
  /Cannot find (?:module|package)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|TS2307|TS2305|Failed to resolve import|Could not resolve|Failed to fetch dynamically imported module|Failed to load url/;
const ASSERTION = /AssertionError/;

/** Classifies a thrown error or the captured output of a runner step. */
export function classifyFailure(input) {
  const isError = input instanceof Error;
  if (isError && input.name === 'ScenarioAssertionError') return 'assertion';
  const text = isError ? `${input.name}: ${input.message}` : String(input);
  if (MISSING_IMPORT.test(text)) return 'missing-import';
  if (ASSERTION.test(text)) return 'assertion';
  return 'other';
}
