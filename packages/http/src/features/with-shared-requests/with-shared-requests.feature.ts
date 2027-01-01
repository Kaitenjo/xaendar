import type { HttpFeature } from '../../types/http-feature.type';
import type { SendShared } from '../../types/send-shared.type';

/**
 * A request several callers may wait for.
 */
type SharedRequest = {
  /**
   * The answer, its body whole: each caller reads a clone.
   */
  readonly answer: Promise<Response>;
  /**
   * Aborts it.
   */
  readonly controller: AbortController;
  /**
   * How many callers wait for it: the last one leaving aborts it.
   */
  waiting: number;
  /**
   * Whether its answer came: nothing is left to abort.
   */
  done: boolean;
};

/**
 * Has the equal `GET`s of a document sent once: the ones asked for while the first is on its way get its answer, each a
 * copy of its own. Equal when they have the same URL, `credentials`, `cache` and headers once the interceptors have run.
 * On the server the answer serves the whole page; in the browser it is forgotten as it comes, so that a later request
 * asks again.
 *
 * It shares the requests of `httpRequest()` and the ones of `json()` and `text()` of the `HttpClient`, whose answer is given
 * once its body is whole; never the ones of its `fetch()`, whose body may be a stream without an end, those with `cache:
 * 'no-store'`, nor another method than `GET`. A request that writes (any method but `GET` and `HEAD`, out of
 * `httpRequest()`, which only reads) is never answered by what was asked before it: the next ones are sent again.
 *
 * @returns The feature.
 * @example
 * await provideRoot([...provideHttp(withInterceptors([auth]), withSharedRequests())]);
 */
export function withSharedRequests(): HttpFeature {
  return { share: shareRequests };
}

/**
 * Creates what shares the requests of a document.
 *
 * N.B. Deliberate: in place of `fetch`, not an interceptor: an interceptor sees neither the cookies nor the language the
 * client adds after it, and would give the answer of before a session was renewed.
 *
 * @param keep - Whether an answer is kept once it came, for the life of the page: on the server.
 * @returns What sends a request in place of `fetch`.
 */
function shareRequests(keep: boolean): SendShared {
  const requests = new Map<string, SharedRequest>();
  return async (request, init, { whole, reads }) => {
    const { method, cache } = request;
    if (!reads && method !== 'GET' && method !== 'HEAD') {
      // What it writes may change any answer: neither one asked for before it nor one asked for meanwhile is given later
      requests.clear();
      try {
        return await fetch(request, init);
      } finally {
        requests.clear();
      }
    }

    if (!whole || method !== 'GET' || cache === 'no-store') {
      return fetch(request, init);
    }

    const { signal } = init;
    signal.throwIfAborted();
    const key = JSON.stringify([request.url, request.credentials, cache, ...request.headers]);
    const shared = requests.get(key) ?? start(requests, key, request, init, keep);
    shared.waiting++;
    let left = false;
    const leave = (): void => {
      if (left) {
        return;
      }

      left = true;
      if (--shared.waiting === 0 && !shared.done) {
        forget(requests, key, shared);
        shared.controller.abort();
      }
    };
    let stop!: () => void;
    const stopped = new Promise<never>((_, reject) => {
      stop = () => {
        // N.B. Deliberate: at once, in the listener: a reload() aborts its load, then sends its own, which must not join it
        leave();
        reject(signal.reason);
      };
    });
    signal.addEventListener('abort', stop);
    try {
      const answer = await Promise.race([shared.answer, stopped]);
      return answer.clone();
    } finally {
      // A signal following one that lasts as long as the application, listened to, would hold every answer with it
      signal.removeEventListener('abort', stop);
      leave();
    }
  };
}

/**
 * Sends a request the next equal ones share, with a signal of its own: the one of a caller stops that caller alone.
 *
 * @param requests - The requests shared, by key.
 * @param key - Its key.
 * @param request - The request.
 * @param init - The options of `fetch`.
 * @param keep - Whether its answer is kept once it came. Never one that failed, which an interceptor trying again would
 *   receive once more, nor one setting a cookie, which given later would put it back over a newer one.
 * @returns The request.
 */
function start(requests: Map<string, SharedRequest>, key: string, request: Request, init: RequestInit, keep: boolean): SharedRequest {
  const controller = new AbortController();
  const shared: SharedRequest = { answer: fetchWhole(request, { ...init, signal: controller.signal }), controller, waiting: 0, done: false };
  requests.set(key, shared);
  shared.answer.then(response => {
    shared.done = true;
    if (!keep || !response.ok || response.headers.has('set-cookie')) {
      forget(requests, key, shared);
    }
  }, () => forget(requests, key, shared));
  return shared;
}

/**
 * Has the next equal requests sent again, unless another one took the place of this one already.
 *
 * @param requests - The requests shared, by key.
 * @param key - The key.
 * @param shared - The request.
 */
function forget(requests: Map<string, SharedRequest>, key: string, shared: SharedRequest): void {
  if (requests.get(key) === shared) {
    requests.delete(key);
  }
}

/**
 * Sends a request and waits for its whole body, which the abort of a caller, once given a clone, could not stop.
 *
 * @param request - The request.
 * @param init - The options of `fetch`.
 * @returns The response, its body still to read: one cut by the network too when the status is out of 200-299, which is
 *   worth more than the reason (see `readError`).
 */
async function fetchWhole(request: Request, init: RequestInit): Promise<Response> {
  const response = await fetch(request, init);
  try {
    await response.clone().arrayBuffer();
  } catch (error) {
    if (response.ok) {
      throw error;
    }
  }

  return response;
}
