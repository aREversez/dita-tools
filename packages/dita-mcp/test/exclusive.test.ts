import * as assert from 'node:assert';
import { exclusive } from '../src/exclusive';

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('the lock of the analysis', () => {
  it('runs one piece of work at a time, in the order it was asked for, also when one fails', async () => {
    const log: string[] = [];
    const task = (name: string, fail = false) => async (): Promise<string> => {
      log.push(`${name} start`);
      await pause(10);
      log.push(`${name} end`);
      if (fail) throw new Error(name);
      return name;
    };
    const results = await Promise.allSettled([exclusive(task('a')), exclusive(task('b', true)), exclusive(task('c'))]);
    assert.deepStrictEqual(log, ['a start', 'a end', 'b start', 'b end', 'c start', 'c end']);
    assert.deepStrictEqual(results.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled']);
  });

  it('lets the work that holds it take it again, without waiting for itself', async () => {
    const answer = await Promise.race([
      exclusive(async () => {
        await pause(5);
        return exclusive(async () => {
          await pause(5);
          return exclusive(async () => 'inside');
        });
      }),
      pause(500).then(() => 'deadlock'),
    ]);
    assert.strictEqual(answer, 'inside');
  });

  it('keeps others out for the whole of the holder, the nested work included', async () => {
    const log: string[] = [];
    const holder = exclusive(async () => {
      log.push('holder start');
      await pause(10);
      await exclusive(async () => {
        await pause(10);
        log.push('nested');
      });
      await pause(10);
      log.push('holder end');
    });
    await pause(2);
    const other = exclusive(async () => {
      log.push('other');
    });
    await Promise.all([holder, other]);
    assert.deepStrictEqual(log, ['holder start', 'nested', 'holder end', 'other']);
  });

  it('makes work that outlives its holder wait its turn like any other call', async () => {
    const log: string[] = [];
    let late: Promise<void> | undefined;
    await exclusive(async () => {
      late = pause(30).then(() => exclusive(async () => void log.push('late')));
    });
    const long = exclusive(async () => {
      log.push('long start');
      await pause(60);
      log.push('long end');
    });
    await Promise.all([late, long]);
    assert.deepStrictEqual(log, ['long start', 'long end', 'late']);
  });
});
