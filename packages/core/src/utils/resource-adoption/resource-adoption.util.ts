import type { _ResourceEntry } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { _RESOURCE_STATE_KEY } from '../../costants';
import { isHydrating, keepRetry } from '../hydrating-components/hydrating-components.util';
import { waitForEntry } from '../stream-parts/stream-parts.util';
import { _readPageTransferEntries } from '../transfer-state/transfer-state.util';

/**
 * Gives a resource the value the server rendered it with, if its owner is a component hydrating what the server rendered
 * and the page holds a value under its key (see `_ReactivityHost.adoptResource`). The entry stays: every component
 * hydrating with that key reads it, however late its trigger fires, while a resource of a component created in the browser
 * (another page of the application, a component the HTML of the server did not hold) or after its hydration loads its own.
 *
 * @param owner - The owner of the resource.
 * @param readKey - Gives the key of the resource.
 * @param settle - Receives the value the server still loads, which a later part of a streamed page holds, `undefined` when
 *   the page ends without it.
 * @returns The value, `pending` for one the server still loads, `undefined` when the page holds none.
 */
export function adoptResource(owner: object, readKey: () => string | undefined, settle: (entry: _ResourceEntry | undefined) => void): _ResourceEntry | 'pending' | undefined {
  // The key is computed only for a page holding values: neither on the server nor in a page it did not render
  const entries = isHydrating(owner) ? _readPageTransferEntries(_RESOURCE_STATE_KEY) : undefined;
  if (!entries?.size) {
    return undefined;
  }

  const key = readKey();
  const entry = key === undefined ? undefined : entries.get(key) as _ResourceEntry | null | undefined;
  if (!entry) {
    return undefined;
  }

  return entry.length ? entry : waitForEntry(key!, settle) ? 'pending' : undefined;
}

/**
 * Keeps what runs again a resource without params yet, if its owner is a component hydrating in a page holding values of
 * the server (see `_ReactivityHost.adoptLater`): run before the component renders.
 *
 * @param owner - The owner of the resource.
 * @param retry - Runs the resource again.
 */
export function adoptLater(owner: object, retry: NoArgsVoidFunction): void {
  if (isHydrating(owner) && _readPageTransferEntries(_RESOURCE_STATE_KEY).size) {
    keepRetry(owner, retry);
  }
}
