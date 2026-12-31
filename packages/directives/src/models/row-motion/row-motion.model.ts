import { _observeRows, _rowsObserver, type _RowsObserver } from '@xaendar/core';
import { splitClasses } from '@xaendar/internals';
import { inlineStyleOf, membersOf } from '@xaendar/internals/dom';
import type { MoveSource } from '../../types/move-source.type';
import type { MovingRow } from '../../types/moving-row.type';
import { readAnimationTimes, removeClasses } from '../../utils/css-animation/css-animation.utils';
import { reducesMotion } from '../../utils/element-animation/element-animation.utils';
import { END_MARGIN } from '../animation-end/animation-end.model';

/**
 * The distance, in CSS pixels, below which a row did not move: the positions of the browser are not whole numbers.
 */
const MIN_DISTANCE = 0.5;

/**
 * A row to animate: its element, its state, how it moves and where it was.
 */
type Move = {
  readonly element: HTMLElement;
  readonly row: MovingRow;
  readonly x: number;
  readonly y: number;
};

/**
 * Animates the rows of the `@for` blocks rendered into a node as they move to a new place (see `move` of
 * `AnimationDirective`): it measures them right before they change, then once the changes are rendered, before the browser
 * paints, and starts each row that moved from where it was.
 *
 * The positions are taken from the edge of the node holding the rows, so that a list moving with the page around it does
 * not animate its rows. A row moving again before it arrived starts from where the user sees it. A row whose old and new
 * places are both out of the window is put in place at once.
 *
 * N.B. Deliberate, to save time: one instance for all the rows of a node, so that they are all read before any of them
 * is written: a row at a time, each one would have the browser lay out the page again. The first read finds the layout
 * already done, the second one does the layout the browser would do anyway before painting. Do not measure a row on its
 * own.
 */
export class RowMotion implements _RowsObserver {
  /**
   * The node holding the rows.
   */
  private readonly _parentNode: Node;
  /**
   * The element whose edge the positions are taken from: the node holding the rows, or the host of its shadow root.
   */
  private readonly _box: Element;
  /**
   * The rows, by their element.
   */
  private readonly _rows = new Map<HTMLElement, MovingRow>();
  /**
   * Whether the rows were measured and wait to be moved: the changes until then are one, from the places last painted.
   */
  private _measured = false;

  /**
   * Starts observing the rows a node holds.
   *
   * @param parentNode - The node.
   */
  private constructor(parentNode: Node) {
    this._parentNode = parentNode;
    this._box = parentNode instanceof ShadowRoot ? parentNode.host : parentNode as Element;
    _observeRows(parentNode, this);
  }

  /**
   * Animates the moves of a row from now on.
   *
   * @param element - The element of the row, inserted.
   * @param source - What tells how it moves.
   * @returns What animates it, given the element once it is removed ({@link remove}).
   */
  public static add(element: HTMLElement, source: MoveSource): RowMotion {
    const parentNode = membersOf(element).parentNode!;
    const motion = _rowsObserver(parentNode) as RowMotion | undefined ?? new RowMotion(parentNode);
    motion._rows.set(element, { source, left: NaN, top: NaN, running: undefined, run: 0 });
    return motion;
  }

  /**
   * Forgets a row: the last one ends the observation of the node.
   *
   * @param element - The element of the row.
   */
  public remove(element: HTMLElement): void {
    this._rows.delete(element);
    if (!this._rows.size) {
      _observeRows(this._parentNode, undefined);
    }
  }

  /**
   * Takes from a row about to leave the classes of a move still running: declared later in the stylesheet than the ones
   * of its leave, their transition would win and end the leave at once. The browser goes on with the move, unless the
   * leave declares transitions of its own.
   *
   * @param element - The element of the row.
   */
  public release(element: HTMLElement): void {
    const row = this._rows.get(element)!;
    if (isClasses(row.running)) {
      membersOf(element).classList.remove(...row.running);
      row.running = undefined;
    }
  }

  /**
   * Measures the rows, unless they wait to be moved already, and has them moved once the changes are rendered: after the
   * effects running for a `@for`, since they render the rows too; in the next frame for a row that left, since many of
   * them leave together, each one in a task of its own, and the frame comes before the browser paints any of them gone.
   *
   * @param left - Whether a row that waited to leave is about to be removed.
   */
  public rowsChange(left: boolean): void {
    if (!this._measured) {
      this._measured = true;
      const origin = membersOf(this._box).getBoundingClientRect();
      for (const [element, row] of this._rows) {
        const rect = membersOf(element).getBoundingClientRect();
        const rendered = rect.width > 0 || rect.height > 0;
        row.left = rendered ? rect.left - origin.left : NaN;
        row.top = rect.top - origin.top;
      }
    }

    const play = (): void => this._play();
    left ? requestAnimationFrame(play) : queueMicrotask(play);
  }

  /**
   * Animates the rows that moved since they were measured.
   */
  private _play(): void {
    if (!this._measured) {
      return;
    }

    this._measured = false;
    // Removed from the document meanwhile, nothing is rendered
    if (!membersOf(this._box).isConnected) {
      return;
    }

    const interrupted = this._interrupt();
    const moves = this._findMoves();
    for (let i = 0; i < interrupted.length; i++) {
      const [element, transition] = interrupted[i];
      inlineStyleOf(element).transition = transition;
    }

    this._start(moves);
  }

  /**
   * Stops the moves still running, so that the places the rows arrive to can be read.
   *
   * @returns The elements given `transition: none`, for their transition to stop at once whatever else declares one, each
   *   with the `transition` its `style` had.
   */
  private _interrupt(): Array<[element: HTMLElement, transition: string]> {
    const interrupted = new Array<[element: HTMLElement, transition: string]>();
    for (const [element, row] of this._rows) {
      const { running } = row;
      if (isClasses(running)) {
        membersOf(element).classList.remove(...running);
        const style = inlineStyleOf(element);
        interrupted.push([element, style.transition]);
        style.transition = 'none';
      } else {
        running?.cancel();
      }

      row.running = undefined;
    }

    return interrupted;
  }

  /**
   * Reads where the rows are now.
   *
   * @returns The rows that moved and are to be animated.
   */
  private _findMoves(): Move[] {
    const moves = new Array<Move>();
    const origin = membersOf(this._box).getBoundingClientRect();
    for (const [element, row] of this._rows) {
      // Not measured: a new row, or one that was not rendered
      if (Number.isNaN(row.left)) {
        continue;
      }

      const rect = membersOf(element).getBoundingClientRect();
      const x = row.left + origin.left - rect.left;
      const y = row.top + origin.top - rect.top;
      row.left = NaN;
      if ((rect.width > 0 || rect.height > 0)
        && (Math.abs(x) >= MIN_DISTANCE || Math.abs(y) >= MIN_DISTANCE)
        && (isInWindow(rect, 0, 0) || isInWindow(rect, x, y))
        && !reducesMotion(row.source)) {
        moves.push({ element, row, x, y });
      }
    }

    return moves;
  }

  /**
   * Starts the rows from where they were: the ones with classes are translated there without a transition, then let go
   * with the classes, all of them together, and the classes are removed once the last transition is over.
   *
   * @param moves - The rows that moved.
   */
  private _start(moves: readonly Move[]): void {
    const transitions = new Array<Move>();
    for (let i = 0; i < moves.length; i++) {
      const { element, row, x, y } = moves[i];
      const move = row.source.move();
      row.run++;
      if (typeof move === 'function') {
        row.running = move(element, { x, y }) ?? undefined;
        continue;
      }

      row.running = splitClasses(move);
      if (row.running) {
        transitions.push(moves[i]);
      }
    }

    if (!transitions.length) {
      return;
    }

    const own = transitions.map(({ element }) => {
      const { transition, translate } = inlineStyleOf(element);
      return [transition, translate];
    });
    for (let i = 0; i < transitions.length; i++) {
      const { element, x, y } = transitions[i];
      const style = inlineStyleOf(element);
      style.transition = 'none';
      style.translate = `${x}px ${y}px`;
    }

    // The browser takes the place they start from: without a layout in between, it would see no change to animate
    membersOf(this._box).getBoundingClientRect();
    for (let i = 0; i < transitions.length; i++) {
      const { element, row } = transitions[i];
      membersOf(element).classList.add(...row.running as readonly string[]);
      const style = inlineStyleOf(element);
      [style.transition, style.translate] = own[i];
    }

    let end = 0;
    for (let i = 0; i < transitions.length; i++) {
      end = Math.max(end, readAnimationTimes(transitions[i].element).end);
    }

    const runs = transitions.map(({ row }) => row.run);
    const settle = (): void => {
      for (let i = 0; i < transitions.length; i++) {
        const { element, row } = transitions[i];
        if (row.run === runs[i] && isClasses(row.running)) {
          removeClasses(element, row.running);
          row.running = undefined;
        }
      }
    };
    // A timer for all of them, not the events of each one: the ones a move interrupted send late would end the next one
    end ? setTimeout(settle, end + END_MARGIN) : settle();
  }
}

/**
 * Tells whether what a row moves with is its classes, not the animation of its function.
 *
 * @param running - What the row moves with.
 * @returns `true` for the classes.
 */
function isClasses(running: MovingRow['running']): running is readonly string[] {
  return Array.isArray(running);
}

/**
 * Tells whether a box, moved by an offset, is at least partly in the window.
 *
 * @param rect - The box.
 * @param x - The horizontal offset.
 * @param y - The vertical offset.
 * @returns `true` when the user may see it.
 */
function isInWindow(rect: DOMRect, x: number, y: number): boolean {
  return rect.right + x > 0 && rect.left + x < innerWidth && rect.bottom + y > 0 && rect.top + y < innerHeight;
}
