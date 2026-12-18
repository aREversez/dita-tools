// The analysis runs one call at a time. `setReadRoots` of core is process-wide state, and an MCP server can be
// sent a second call while the first is still crawling: two calls about two projects must not see each other's
// read roots. The queue is a promise chain, so work starts when the work before it has finished, failed or not.
//
// The lock can be taken again by the work that holds it. A write tool plans the change (which crawls, and the crawl
// takes the lock) and then writes it, and the plan must still be true when it is written: the whole of it is held, and
// the crawl inside it passes through instead of waiting for itself. Only work that runs inside the holder passes; a
// call that comes from outside waits its turn, and so does one that outlives the work it was started in.

import { AsyncLocalStorage } from 'node:async_hooks';

interface Hold {
  /** True while the work that took the lock is running. */
  active: boolean;
}

const held = new AsyncLocalStorage<Hold>();
let tail: Promise<unknown> = Promise.resolve();

export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  if (held.getStore()?.active === true) return work();
  const hold: Hold = { active: true };
  const start = (): Promise<T> => held.run(hold, work).finally(() => {
    hold.active = false;
  });
  const run = tail.then(start, start);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
