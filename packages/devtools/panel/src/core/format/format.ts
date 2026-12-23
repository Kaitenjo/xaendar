/**
 * Writes a duration in milliseconds, the short ones precise enough to compare.
 *
 * @param duration - The duration, in milliseconds.
 * @returns The text.
 */
export function formatDuration(duration: number): string {
  // The clock of the browser counts tenths of a millisecond: a zero is less than one
  return duration < .05 ? '<0.1 ms' : `${duration.toFixed(duration < 10 ? 2 : 1)} ms`;
}

/**
 * Writes when something happened, in seconds from the load of the page.
 *
 * @param at - When, in milliseconds.
 * @returns The text.
 */
export function formatTime(at: number): string {
  return `${(at / 1000).toFixed(2)} s`;
}

/**
 * Gives the width of the bar of a duration, as a percentage of the longest one.
 *
 * @param duration - The duration.
 * @param longest - The longest one.
 * @returns The width, from 1 to 100, so that a bar is always seen.
 */
export function toBar(duration: number, longest: number): number {
  return longest > 0 ? Math.max(1, Math.round(duration / longest * 100)) : 1;
}
