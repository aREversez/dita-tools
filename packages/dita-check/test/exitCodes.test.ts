import * as assert from 'node:assert';
import { exitCodeFor, isFailOn, EXIT_CLEAN, EXIT_ISSUES } from '../src/exitCodes';

describe('exitCodeFor', () => {
  const error = { severity: 'error' as const };
  const warning = { severity: 'warning' as const };
  const info = { severity: 'info' as const };

  it('is clean when there is nothing to report', () => {
    assert.strictEqual(exitCodeFor([], 'error'), EXIT_CLEAN);
    assert.strictEqual(exitCodeFor([], 'warning'), EXIT_CLEAN);
  });

  it('fails on an error at either threshold', () => {
    assert.strictEqual(exitCodeFor([error], 'error'), EXIT_ISSUES);
    assert.strictEqual(exitCodeFor([warning, error], 'warning'), EXIT_ISSUES);
  });

  it('fails on a warning only when the threshold is warning', () => {
    assert.strictEqual(exitCodeFor([warning], 'error'), EXIT_CLEAN);
    assert.strictEqual(exitCodeFor([warning], 'warning'), EXIT_ISSUES);
  });

  it('never fails on info', () => {
    assert.strictEqual(exitCodeFor([info], 'warning'), EXIT_CLEAN);
  });
});

describe('isFailOn', () => {
  it('accepts error and warning and nothing else', () => {
    assert.ok(isFailOn('error'));
    assert.ok(isFailOn('warning'));
    assert.ok(!isFailOn('info'));
    assert.ok(!isFailOn(''));
  });
});
