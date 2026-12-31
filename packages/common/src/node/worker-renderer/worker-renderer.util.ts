import type { IncomingHttpHeaders } from 'node:http';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { RenderedPage } from '../../utils/rendered-page/rendered-page.util';
import { FailedPage } from '../failed-page/failed-page.model';
import { reportCutPage } from '../page-answer/page-answer.util';
import type { PageRenderer } from '../types/destination.type';
import { getCommonUrl } from './common-url/common-url.util';

/**
 * The code each worker runs: it loads the entry built for its language, then renders the pages the server forwards.
 */
const WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
// An error or a rejection nothing handles would stop the worker, and every page it renders
process.on('unhandledRejection', error => console.error(error));
process.on('uncaughtException', error => console.error(error));
const running = new Map();
const ready = Promise.all([import(workerData.common), import(workerData.entry)]).then(([common, { render }]) => {
  if (!render) {
    throw new Error(workerData.name + ' does not export render(url): export the function rendering a page on the server from src/entry-server.ts');
  }

  return { ...common, render };
});
ready.catch(() => undefined);
parentPort.on('message', async ({ id, url, headers }) => {
  if (!url) {
    // The visitor of the page left
    running.get(id)?.abort();
    return;
  }

  const left = new AbortController();
  running.set(id, left);
  let cookies = () => undefined;
  try {
    const { toPageRequest, toRenderedPage, _readFailedPageCookies, _setCookiesOf, render } = await ready;
    const request = toPageRequest(url, headers, undefined, left.signal);
    cookies = () => _readFailedPageCookies(request);
    const page = toRenderedPage(await render(url, request));
    // One that cannot be posted, a function among its data, fails here
    cookies = () => _setCookiesOf(page.headers);
    // The parts following a page go through a stream the server reads
    parentPort.postMessage({ id, page }, page.stream ? [page.stream] : []);
  } catch (error) {
    parentPort.postMessage({ id, error: error instanceof Error ? error.stack ?? error.message : String(error), cookies: cookies() });
  } finally {
    running.delete(id);
  }
});
`;

/**
 * What the worker answers to a page asked for: the page, or the text of the error rendering it with the cookies it had set.
 */
type WorkerAnswer = { readonly id: number, readonly page?: RenderedPage, readonly error?: string, readonly cookies?: readonly string[] };

/**
 * Creates the renderer of an entry running in a worker thread of its own, started once its first page is asked for, and again
 * after it stopped: two builds of an application define the same custom elements, and one process holds one registry of them.
 *
 * The stream of a page tells nothing when the worker writing it stops: the pages still sent are kept, and ended then, for the
 * browser to load what is missing, as at the end of any page. An error would cut the connection, after which Chromium goes on
 * showing the page as loading.
 *
 * @param entry - The absolute path of the entry built for the server.
 * @param name - What the entry is called in the messages of the worker.
 * @returns The function rendering the page of a URL.
 */
export function createWorkerRenderer(entry: string, name: string): PageRenderer {
  let worker: Worker | undefined;
  let last = 0;
  const pending = new Map<number, { readonly url: string, readonly waiting: PromiseWithResolvers<RenderedPage> }>();
  // What ends each page whose parts the worker still sends
  const streaming = new Set<(error: unknown) => void>();
  const fail = (stopped: Worker, error: unknown): void => {
    // Its exit follows its error, when another worker may already render the next pages
    if (worker !== stopped) {
      return;
    }

    worker = undefined;
    for (const { waiting } of pending.values()) {
      waiting.reject(error);
    }

    pending.clear();
    for (const end of streaming) {
      end(error);
    }

    streaming.clear();
  };
  const follow = (url: string, parts: ReadableStream<string>): ReadableStream<string> => {
    let end!: (error: unknown) => void;
    const { readable, writable } = new TransformStream<string, string>({
      start: controller => {
        end = error => {
          reportCutPage(url, error);
          controller.terminate();
        };
      }
    });
    streaming.add(end);
    // Fails for a visitor who left too, whose page the worker stops rendering
    parts.pipeTo(writable).catch(() => undefined).finally(() => streaming.delete(end));
    return readable;
  };

  return (url: string, headers: IncomingHttpHeaders, left: AbortSignal) => {
    if (!worker) {
      const started = new Worker(WORKER, { eval: true, workerData: { common: getCommonUrl(), entry: pathToFileURL(entry).href, name } });
      started.on('message', ({ id, page, error, cookies }: WorkerAnswer) => {
        const { url, waiting: { resolve, reject } } = pending.get(id)!;
        pending.delete(id);
        if (error === undefined) {
          resolve(page!.stream ? { ...page!, stream: follow(url, page!.stream) } : page!);
          return;
        }

        const failure = new Error(error);
        reject(cookies ? new FailedPage(failure, cookies) : failure);
      });
      started.on('error', error => {
        // The pages waiting, or still sent, report it otherwise
        if (!pending.size && !streaming.size) {
          console.error(error);
        }

        fail(started, error);
      });
      started.on('exit', () => fail(started, new Error(`The worker rendering ${name} stopped`)));
      worker = started;
    }

    const waiting = Promise.withResolvers<RenderedPage>();
    const id = ++last;
    pending.set(id, { url, waiting });
    const rendering = worker;
    rendering.postMessage({ id, url, headers });
    left.addEventListener('abort', () => pending.has(id) && rendering.postMessage({ id }), { once: true });
    return waiting.promise;
  };
}
