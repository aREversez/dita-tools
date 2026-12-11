// What the process exit code tells a CI job: 0 nothing to fix, 1 the project has issues, 2 the tool itself failed.
// A job that treats any non-zero code as "red" still works; one that wants to tell a broken project from a
// broken setup (a missing map, a bad option) can look at the number.

export const EXIT_CLEAN = 0;
export const EXIT_ISSUES = 1;
export const EXIT_FAILURE = 2;

export type Severity = 'error' | 'warning' | 'info';

/** The lowest severity that fails the build. `info` never does. */
export type FailOn = 'error' | 'warning';

export const FAIL_ON_VALUES: readonly FailOn[] = ['error', 'warning'];

export function isFailOn(value: string): value is FailOn {
  return (FAIL_ON_VALUES as readonly string[]).includes(value);
}

/** 1 when any finding is at or above the `failOn` severity, otherwise 0. */
export function exitCodeFor(findings: ReadonlyArray<{ severity: Severity }>, failOn: FailOn): number {
  const fails = (s: Severity): boolean => s === 'error' || (failOn === 'warning' && s === 'warning');
  return findings.some((f) => fails(f.severity)) ? EXIT_ISSUES : EXIT_CLEAN;
}
