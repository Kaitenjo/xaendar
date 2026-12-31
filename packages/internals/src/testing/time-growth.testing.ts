/**
 * How many times larger the second size is than the first.
 */
const FACTOR = 8;

/**
 * How many times the comparison is made, and the run on the first size within each: a garbage collection, or the work of other
 * programs, may slow some of them.
 */
const ATTEMPTS = 5;

/**
 * The shortest time a run on the first size counts for, in microseconds: a shorter one tells nothing, and a run eight times larger
 * is then linear up to some tens of milliseconds, which a quadratic one exceeds.
 */
const SHORTEST = 1000;

/**
 * Tells whether the time some code takes grows with the size of what it reads, and not with its square: it runs on a size, then on
 * one eight times larger, which takes about eight times longer, sixty-four when quadratic. Never a time in milliseconds, which a
 * loaded machine exceeds.
 *
 * @param run - Runs the code on a size.
 * @param size - The first size: eight times larger, a quadratic run takes a tenth of a second or more.
 * @returns `true` when the time is linear in the size.
 */
export function isLinear(run: (size: number) => void, size: number): boolean;
/**
 * Tells whether the time some code takes grows with the size of what it reads, made before the time is taken.
 *
 * @template Input - The type of what it reads.
 * @param run - Runs the code on what it reads.
 * @param size - The first size.
 * @param prepare - Makes what the code reads, of a size.
 * @returns `true` when the time is linear in the size.
 */
export function isLinear<Input>(run: (input: Input) => void, size: number, prepare: (size: number) => Input): boolean;
export function isLinear(run: (input: never) => void, size: number, prepare: (size: number) => unknown = input => input): boolean {
  const [small, large] = [prepare(size), prepare(size * FACTOR)] as [never, never];
  // Compiled by the engine before being timed
  timeOf(run, small);
  return Array.from({ length: ATTEMPTS }).some(() => {
    const shortest = Math.min(...Array.from({ length: ATTEMPTS }, () => timeOf(run, small)));
    return timeOf(run, large) < Math.max(shortest, SHORTEST) * FACTOR * 3;
  });
}

/**
 * Times a run.
 *
 * @param run - Runs the code.
 * @param input - What it reads.
 * @returns The time of the processor, in microseconds.
 */
function timeOf(run: (input: never) => void, input: never): number {
  const started = process.cpuUsage();
  run(input);
  return process.cpuUsage(started).user;
}
