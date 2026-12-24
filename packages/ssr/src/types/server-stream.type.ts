import type { _ServerResource } from '@xaendar/core';
import type { ServerOutput } from './server-output.type';
import type { ServerTryBlock } from './server-runtime.type';
import type { ServerStyles } from './server-styles.type';

/**
 * A resource a streamed page does not wait for (`stream` of `resource()`).
 */
export type StreamedResource = {
  /**
   * Its key in the transfer state, read as it started.
   */
  readonly key: string;
  /**
   * The resource.
   */
  readonly resource: _ServerResource;
  /**
   * Settles, never rejecting, once its loader does.
   */
  readonly run: PromiseLike<void>;
  /**
   * Whether an `@await` lists it: its value then goes with the part of the first one written, else in a part of its own.
   */
  awaited: boolean;
  /**
   * Whether a part wrote its value, or told that none comes.
   */
  written: boolean;
};

/**
 * The branch of an `@await` rendered for a part of a streamed page.
 */
export type StreamedBranch = {
  /**
   * Its index, `null` when the resources select none.
   */
  readonly selected: number | null;
  /**
   * Its output.
   */
  readonly output: ServerOutput;
  /**
   * The inline styles of its elements, complete once its output is.
   */
  readonly styles: ServerStyles;
};

/**
 * A part of a streamed page: the content of an `@await` whose resources the server still loads.
 */
export type StreamedPart = {
  /**
   * The number of the part, which the marker of the block names.
   */
  readonly id: number;
  /**
   * The resources of the block still loading.
   */
  readonly resources: readonly StreamedResource[];
  /**
   * Renders the branch the resources select once they settle.
   *
   * @param block - Collects what the components of the branch rendered later throw, and the resources it is written with.
   * @returns The branch.
   * @throws The error of the render of the branch.
   */
  readonly render: (block: ServerTryBlock) => StreamedBranch;
};

/**
 * What a page `renderToStream` renders keeps of its parts.
 */
export type ServerStream = {
  /**
   * The resources the page does not wait for, by resource.
   */
  readonly resources: Map<_ServerResource, StreamedResource>;
  /**
   * The ones started since the last text written: the browser is told to wait for their values.
   */
  readonly announced: StreamedResource[];
  /**
   * The parts whose `@loading` is not written yet, by number: each starts once it is.
   */
  readonly parts: Map<number, StreamedPart>;
  /**
   * The number of the last part.
   */
  count: number;
};
