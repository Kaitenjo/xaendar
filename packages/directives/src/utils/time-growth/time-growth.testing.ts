/**
 * How many times larger the second size is than the first.
 */
const FACTOR = 8;

/**
 * How many times the comparison is made: other programs may slow all the runs of one.
 */
const ATTEMPTS = 5;

/**
 * Tells whether the time some code takes grows with the size of what it reads, and not with its square: it runs on a size, then on
 * one eight times larger, which takes about eight times longer, sixty-four when quadratic. Never a time in milliseconds, which a
 * loaded machine exceeds.
 *
 * @param run - Runs the code on a size.
 * @param size - The first size, large enough for a run to take a millisecond or more.
 * @returns `true` when the time is linear in the size.
 */
export function isLinear(run: (size: number) => void, size: number): boolean {
  // Compiled by the engine before being timed
  timeOf(run, size);
  return Array.from({ length: ATTEMPTS }).some(() => timeOf(run, size * FACTOR) < timeOf(run, size) * FACTOR * 3);
}

/**
 * Times some code on a size, the shortest of a few runs: the others hold a garbage collection, or the work of other programs.
 *
 * @param run - Runs the code on a size.
 * @param size - The size.
 * @returns The time of the processor, in microseconds.
 */
function timeOf(run: (size: number) => void, size: number): number {
  let shortest = Infinity;
  for (let i = 0; i < 5; i++) {
    const started = process.cpuUsage();
    run(size);
    shortest = Math.min(shortest, process.cpuUsage(started).user);
  }

  return shortest;
}
