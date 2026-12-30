import type { MoveSource } from './move-source.type';

/**
 * A row whose moves are animated, as `RowMotion` keeps it.
 */
export type MovingRow = {
  /**
   * What tells how it moves.
   */
  readonly source: MoveSource;
  /**
   * Its left edge before the rows changed, from the one of the node holding them: `NaN` for a row not measured, as a new
   * one or one not rendered.
   */
  left: number;
  /**
   * Its top edge before the rows changed, from the one of the node holding them.
   */
  top: number;
  /**
   * The classes of the move running, or the animation its function started: `undefined` while it does not move.
   */
  running: readonly string[] | Animation | undefined;
  /**
   * The number of its last move: the end of a move another one followed changes nothing.
   */
  run: number;
};
