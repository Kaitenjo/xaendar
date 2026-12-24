import { keys } from '@xaendar/common';
import { _RESOURCE_STATE_KEY, _stringifyState, _TRANSFER_STATE_ATTRIBUTE, _transferResource, type _ResourceEntry, type _ServerResource } from '@xaendar/core';
import type { Dictionary } from '@xaendar/types';
import type { StreamedResource } from '../../types/server-stream.type';

/**
 * The escape of `<` in a string of JSON: a backslash, `u` and the code of the character, `003c`.
 */
const LESS_THAN_ESCAPE = `${String.fromCharCode(92)}u003c`;

/**
 * What a key of the transfer state of the resources left out stands for among the JSON of their values (see
 * {@link writeResourceState}): never the JSON of a value.
 */
const LEFT_OUT = '';

/**
 * Writes a transfer state as the script the browser reads it from.
 *
 * @param json - The state, serialized.
 * @returns The `<script type="application/json">`.
 */
export function writeStateScript(json: string): string {
  // `<` written as an escape of JSON, so that the state cannot end the script early
  return `<script type="application/json" ${_TRANSFER_STATE_ATTRIBUTE}>${json.replace(/</g, LESS_THAN_ESCAPE)}</script>`;
}

/**
 * Writes the values of the resources of a page holding a `key` into a transfer state of their own, under
 * `_RESOURCE_STATE_KEY`, once the page is rendered: the components waited for them, so these are the values the HTML
 * shows, and each component hydrating with a resource giving a key starts it from its value without calling its loader.
 * A key is transferred only when every resource giving it gives the same value: one given with other values, or with a
 * value the HTML cannot carry (an instance of a class, a function, an error whose text throws), is left out with a
 * warning, never failing the page, and every resource giving it loads again in the browser. A resource whose key
 * function throws is left out likewise. The key is reserved on every page.
 *
 * In a streamed page each part writes the ones of its content: a key the page does not wait for is announced with an
 * empty entry, and the part its value comes with holds the value, or `null` when it has none to write (left out, failed),
 * which tells the browser to load it. A value a part left out was written before tells it `null` too.
 *
 * @param resources - The resources the HTML was written with (see `ServerRuntime.transferable`).
 * @param written - The JSON of the value of each key met, `LEFT_OUT` for a key left out: kept from a part to the next.
 * @param later - Whether what is written follows a first part already sent.
 * @param announced - The resources the browser is told to wait for.
 * @param settled - The resources whose value the browser waits for and comes now, if ever.
 * @returns The script, empty when there is nothing to write.
 */
export function writeResourceState(resources: readonly _ServerResource[], written: Map<string, string>, later: boolean, announced: readonly StreamedResource[], settled: readonly StreamedResource[]): string {
  // Without prototype: a key from the URL (`__proto__`) is an entry like any other
  const transferred = Object.create(null) as Dictionary<string, _ResourceEntry | null>;
  for (let i = 0; i < resources.length; i++) {
    let key: string | undefined;
    let value: _ResourceEntry;
    let json: string;
    try {
      const served = _transferResource(resources[i]);
      if (!served) {
        continue;
      }

      // The key first: an error whose text throws leaves it out
      key = served[0];
      value = served.length > 2 ? [served[1], textOf(served[2])] : [served[1]];
      // The value read alone, so that a message names the resource rather than its entry, then the text of its error
      json = _stringifyState(value[0], `the resource ${key}`) + (value.length > 1 ? JSON.stringify(value[1]) : '');
    } catch (error) {
      console.warn(`Xaendar: the value of ${key === undefined ? 'a resource' : `the resource ${key}`} is not transferred, the browser loads it again: ${textOf(error)}`);
      // The other resources giving the key load again too: their components may hold the value not transferred
      if (key !== undefined) {
        leaveOut(transferred, written, key, later);
      }

      continue;
    }

    const previous = written.get(key);
    if (previous === undefined) {
      written.set(key, json);
      transferred[key] = value;
    } else if (previous !== json && previous !== LEFT_OUT) {
      console.warn(`Xaendar: two resources of the page give the key ${key} with other values: it is not transferred, the browser loads again every resource giving it. Give each data a key of its own`);
      leaveOut(transferred, written, key, later);
    }
  }

  for (let i = 0; i < announced.length; i++) {
    const { key } = announced[i];
    if (!written.has(key)) {
      transferred[key] = [];
    }
  }

  for (let i = 0; i < settled.length; i++) {
    const { key } = settled[i];
    // Neither its value nor one written before: the browser waits for it
    if (!written.get(key)) {
      transferred[key] = null;
    }
  }

  return keys(transferred).length ? writeStateScript(_stringifyState({ [_RESOURCE_STATE_KEY]: transferred }, 'state')) : '';
}

/**
 * Gives the text of an error: its message, or the error converted to a string when it is no `Error`.
 *
 * @param error - The error.
 * @returns The text.
 * @throws What the conversion of an error that is no `Error` throws (an object without prototype).
 */
function textOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Leaves a key out of the transfer state of the resources (see {@link writeResourceState}): not written, or, when a first
 * part of the page may hold it, taken back.
 *
 * @param transferred - The entries transferred so far.
 * @param written - The JSON of the value of each key met.
 * @param key - The key.
 * @param later - Whether what is written follows a first part already sent.
 */
function leaveOut(transferred: Dictionary<string, _ResourceEntry | null>, written: Map<string, string>, key: string, later: boolean): void {
  written.set(key, LEFT_OUT);
  if (later) {
    transferred[key] = null;
  } else {
    delete transferred[key];
  }
}
