import type { Line } from './line.type';

/**
 * A signal read through a constant holding its value, which TypeScript narrows.
 */
export type NarrowedSignal = {
  /**
   * The name of the constant.
   */
  value: string;
  /**
   * How many times the template reads the signal where the constant holds it.
   */
  reads: number;
  /**
   * Whether the constant is declared only when the signal is read more than once: one read once has nothing to narrow.
   */
  optional?: boolean;
  /**
   * The lines declaring the constant, none when they are written apart.
   */
  lines: readonly Line[];
};
