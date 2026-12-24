import type { ElementMove } from './element-move.type';
import type { MotionSource } from './motion-source.type';

/**
 * What tells how a row moves: the directive animating it, whose inputs are read each time the row moves.
 */
export type MoveSource = MotionSource & {
  /**
   * Tells how the row moves.
   *
   * @returns The class or the function, an empty string for a row that is not animated.
   */
  move(): ElementMove;
};
