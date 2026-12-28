/**
 * Fails when an attack got through.
 *
 * @param what - What none of the attempts may do.
 * @param broken - The attempts that did it.
 */
export function expectNone(what, broken) {
  if (broken.length) {
    throw new Error(`${what}, ${broken.length} times:\n${broken.slice(0, 8).map(item => `  ${typeof item === 'string' ? item : JSON.stringify(item)}`).join('\n')}`);
  }
}

/**
 * Fails unless a condition holds.
 *
 * @param condition - The condition.
 * @param message - What went wrong.
 */
export function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

/**
 * Waits.
 *
 * @param ms - The milliseconds.
 */
export function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
