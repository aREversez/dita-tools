// The analysis runs one call at a time. `setReadRoots` of core is process-wide state, and an MCP server can be
// sent a second call while the first is still crawling: two calls about two projects must not see each other's
// read roots. The queue is a promise chain, so work starts when the work before it has finished, failed or not.

let tail: Promise<unknown> = Promise.resolve();

export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const run = tail.then(work, work);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
