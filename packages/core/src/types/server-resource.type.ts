import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * A resource as the server rendering sees it (see `_ComponentRuntime.resource`): the node of a resource created with an
 * owner, which `_serveResource` starts as the first run of its effect would in a browser, and `_transferResource` reads
 * once the page is rendered, to write its value into the transfer state of the page. Opaque: the runtime reaches it only
 * through those functions, so that a browser bundle, which never calls them, links none of them.
 */
export type _ServerResource = {
  /**
   * Disposes of the resource for good, aborting its run in progress: what the runtime gave for it.
   */
  readonly dispose: NoArgsVoidFunction;
  /**
   * Stops the resource: aborts its run in progress, if any, giving the resource back the status it had without it (its
   * params forgotten for new ones).
   */
  readonly onCleanup: NoArgsVoidFunction;
};

/**
 * The entry of a resource in the transfer state of a page (see `_RESOURCE_STATE_KEY`): its value, then the message of
 * its error when it ended in `error`. The page holds the entries as they are: every component hydrating with a resource
 * giving the key reads it at the first run of that resource. Empty for a resource the server still loads, whose value a
 * later part of a streamed page holds.
 */
export type _ResourceEntry = readonly [] | readonly [value: unknown] | readonly [value: unknown, message: string];

