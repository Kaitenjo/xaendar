import { _SSR_MARKERS, _STREAM_PART_ATTRIBUTE, _streamedKeyOf, type _ServerResource } from '@xaendar/core';
import type { NoArgsVoidFunction } from '@xaendar/types';
import type { ServerRuntime, ServerTryBlock } from '../../types/server-runtime.type';
import type { ServerStream, StreamedPart, StreamedResource } from '../../types/server-stream.type';
import { flatten } from '../flatten/flatten.util';
import { writeResourceState } from '../resource-state/resource-state.util';
import { writeStyleElement } from '../server-styles/server-styles.util';
import { writeSwapScript } from '../swap-part/swap-part.util';

/**
 * The marker of an `@await` whose content is a part of the page following it, holding the number of the part.
 */
const PART_MARKER = new RegExp(`<!--${_SSR_MARKERS.await}:1:(\\d+)-->`, 'g');

/**
 * Streams the parts of a page (see `renderToStream`), once its first part, the page with the `@loading` of each `@await`
 * the server still loads, is written: each one starts once the text holding its place is sent, renders the branch its
 * resources select when they settle, waits for the components of that branch, and is sent as soon as it is ready, whatever
 * the order. The parts of its own content follow it.
 *
 * A part is its transfer state, its HTML in a `<template>`, where the browser runs nothing, and a script putting it in its
 * place (see `createSwap`). A part failing is written on the console of the server, its place keeping the `@loading`, and
 * the browser is told to load its resources, rendering it by itself. The stream ends with its last part, or as soon as the
 * signal of the page aborts or nobody reads it: the browser then loads what is missing.
 *
 * @param runtime - The runtime of the page.
 * @param stream - The parts of the page.
 * @param html - The first part of the page.
 * @param signal - The signal aborting the rendering, if any.
 * @param finish - Ends the page, once the stream does, whatever ends it.
 * @returns The transfer state of the resources of the first part, and the stream, `undefined` when the page has no other
 *   part.
 */
export function streamParts(runtime: ServerRuntime, stream: ServerStream, html: string, signal: AbortSignal | undefined, finish: NoArgsVoidFunction): { readonly state: string, readonly stream: ReadableStream<string> | undefined } {
  const written = new Map<string, string>();
  const told = new Set(runtime.events);
  let controller: ReadableStreamDefaultController<string> | undefined;
  let pending = 0;
  let first = true;

  const end = () => {
    if (!runtime.ended) {
      signal?.removeEventListener('abort', end);
      finish();
      controller?.close();
    }
  };

  const settle = () => {
    pending--;
    pending || end();
  };

  // Writes the transfer state of a text, telling the browser to wait for the resources started since the last one: what
  // follows it holds their values, unless they settled meanwhile
  const writeState = (later: boolean, resources: readonly _ServerResource[], settled: readonly StreamedResource[]) => {
    const starting = stream.announced.splice(0);
    const over = starting.filter(({ awaited, resource }) => !awaited && _streamedKeyOf(resource) === undefined);
    // The ones the components waited for too, which know no part
    const values = [...resources, ...takeUnwritten(over), ...runtime.transferable.splice(0)];
    const loading = starting.filter(({ written }) => !written);
    return { loading, state: writeResourceState(values, written, later, loading, settled) };
  };

  const send = (id: string, selected: string, content: string, resources: readonly _ServerResource[], settled: readonly StreamedResource[]) => {
    const { loading, state } = writeState(true, resources, settled);
    const events = Array.from(runtime.events).filter(event => !told.has(event));
    events.forEach(event => told.add(event));
    const template = id ? `<template ${_STREAM_PART_ATTRIBUTE}="${id}:${selected}">${content}</template>` : '';
    controller?.enqueue(`${state}${template}${writeSwapScript(id, selected, events, first, runtime.nonce)}`);
    first = false;
    start(content, loading);
  };

  const renderPart = async ({ id, resources, render }: StreamedPart): Promise<void> => {
    const settled = resources.filter(resource => !resource.written);
    try {
      await Promise.all(resources.map(({ run }) => run));
      if (runtime.ended) {
        return;
      }

      const block: ServerTryBlock = { waits: false, failed: false, error: undefined, transferable: [] };
      const { selected, output, styles } = render(block);
      const content = await flatten(output);
      if (runtime.ended) {
        return;
      }

      if (block.failed) {
        throw block.error;
      }

      send(`${id}`, `${selected ?? ''}`, `${writeStyleElement(styles, runtime.nonce)}${content}`, [...takeUnwritten(settled), ...block.transferable!], settled);
    } catch (error) {
      if (!runtime.ended) {
        console.error(error);
        send('', '', '', takeUnwritten(settled), settled);
      }
    }
  };

  const sendValue = (resource: StreamedResource) => {
    // An @await rendered meanwhile brings it with its content
    if (!runtime.ended && !resource.awaited) {
      send('', '', '', takeUnwritten([resource]), [resource]);
    }
  };

  const start = (text: string, resources: readonly StreamedResource[]) => {
    // Read once, whatever the number of parts
    for (const [, number] of text.matchAll(PART_MARKER)) {
      const id = Number(number);
      const part = stream.parts.get(id);
      if (part) {
        stream.parts.delete(id);
        pending++;
        renderPart(part).then(settle);
      }
    }

    for (let i = 0; i < resources.length; i++) {
      if (!resources[i].awaited) {
        pending++;
        resources[i].run.then(() => sendValue(resources[i])).then(settle);
      }
    }
  };

  const { loading, state } = writeState(false, [], []);
  start(html, loading);
  if (!pending) {
    return { state, stream: undefined };
  }

  signal?.addEventListener('abort', end, { once: true });
  return {
    state,
    stream: new ReadableStream<string>({
      start: created => {
        controller = created;
      },
      cancel: () => {
        controller = undefined;
        end();
      }
    })
  };
}

/**
 * Takes the resources whose value no part wrote yet, writing it now.
 *
 * @param resources - The resources of a part.
 * @returns The ones to write.
 */
function takeUnwritten(resources: readonly StreamedResource[]): _ServerResource[] {
  const taken = new Array<_ServerResource>();
  for (let i = 0; i < resources.length; i++) {
    if (!resources[i].written) {
      resources[i].written = true;
      taken.push(resources[i].resource);
    }
  }

  return taken;
}
