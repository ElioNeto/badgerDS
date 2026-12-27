/** `missing-artifact` is emitted by the runner before any install, never by `classifyFailure`. */
export type FailureClass = 'missing-artifact' | 'missing-import' | 'assertion' | 'other';

export function classifyFailure(input: unknown): Exclude<FailureClass, 'missing-artifact'>;
