import { inject, ProvideIn } from '@xaendar/di';
import { untracked } from '@xaendar/reactivity';
import { HTTP_SCOPE } from '../../tokens/http-scope.token';
import type { HttpRequest } from '../../types/http-request.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { prepareRequest } from '../../utils/prepare-request/prepare-request.utils';
import { readJson, readText } from '../../utils/response/response.utils';
import { send, type Sent, type SendOptions } from '../../utils/send/send.utils';
import { pageOf } from '../../utils/server-page/server-page.utils';

/**
 * The methods of a response reading its body.
 */
const BODY_READERS = ['arrayBuffer', 'blob', 'bytes', 'formData', 'json', 'text'] as const;

/**
 * The class of the client, whose name the messages of `@xaendar/di` show: what the package exports is {@link RootHttpClient}.
 */
class HttpClient implements RootHttpClient {
  /**
   * What the requests of the document whose root created the client are sent with.
   */
  private readonly _scope = inject(HTTP_SCOPE);

  /**
   * Sends a request (see {@link RootHttpClient}).
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the response.
   */
  public fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response> {
    return this._answer(request, signal, SERVER ? response => holdBody(response, answer => this._whilePage(answer)) : itself);
  }

  /**
   * Sends a request and reads the body of its response as JSON (see {@link RootHttpClient}).
   *
   * @template Value - The type of the value.
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the value.
   */
  public json<Value = unknown>(request: string | HttpRequest, signal?: AbortSignal): Promise<Value> {
    return this._answer(request, signal, readJson, { json: true }) as Promise<Value>;
  }

  /**
   * Sends a request and reads the body of its response as text (see {@link RootHttpClient}).
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the text.
   */
  public text(request: string | HttpRequest, signal?: AbortSignal): Promise<string> {
    return this._answer(request, signal, readText);
  }

  /**
   * Sends a request and reads its response (see {@link _whilePage}).
   *
   * @template Value - The type of what is read.
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @param read - Reads the response.
   * @param options - How the request is sent.
   * @returns A promise of what is read.
   */
  private _answer<Value>(request: string | HttpRequest, signal: AbortSignal | undefined, read: (response: Response) => Value | PromiseLike<Value>, options?: SendOptions): Promise<Value> {
    return this._whilePage(this._prepared(request, signal, options).then(({ response }) => read(response)));
  }

  /**
   * Prepares a request and sends it: in the promise, so that what cannot be written rejects it as any failure does,
   * instead of throwing past the `catch` and the `finally` of the caller. The interceptors run untracked: an effect
   * sending the request would send it again when a signal they read, as a token, changes.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @param options - How it is sent.
   * @returns What {@link send} gives.
   */
  private async _prepared(request: string | HttpRequest, signal: AbortSignal | undefined, options: SendOptions | undefined): Promise<Sent> {
    const prepared = prepareRequest(request);
    const sent = (): Promise<Sent> => send(this._scope, prepared, signal, options);
    // The client needs no signals: without them loaded, nothing is tracked
    return 'Signal' in globalThis ? untracked(sent) : sent();
  }

  /**
   * Gives what a request answers, never settling once the page it belongs to is over on the server, which aborted it.
   *
   * N.B. Deliberate: rejected, the request a component makes without waiting for it (`onInit() { this.http.json(…).then(…) }`)
   * would be an unhandled rejection, which ends the process of Node: any page answered before its request does, or left by
   * its visitor, would stop the server for everyone.
   *
   * @template Value - The type of the answer.
   * @param answer - The answer.
   * @returns The answer, itself in the browser.
   */
  private _whilePage<Value>(answer: Promise<Value>): Promise<Value> {
    if (!SERVER) {
      return answer;
    }

    return answer.catch(error => {
      const { document, over } = this._scope;
      if (over!.aborted || pageOf(document)?.signal?.aborted) {
        return new Promise<Value>(() => undefined);
      }

      throw error;
    });
  }
}

/**
 * Sends the requests of a document through the interceptors `provideHttp` gives (`withInterceptors`), then `fetch`:
 * one per document, created by the root the first time it is injected (`inject(this.element, HttpClient)`, or in a
 * service `inject(HttpClient)`), without `provideHttp` too. Relative URLs are resolved against the `<base href>` of the
 * page.
 *
 * On the server, in the document of a page `@xaendar/ssr` renders: relative URLs are resolved against the origin of the
 * site, `withServerOrigin` or else `ssr.origin` (on the development server the address it listens on), never the
 * `Host` the request names, which anyone writes (a request without such an origin throws); the `Cookie`
 * header of the request of the page is forwarded to the site (that origin, and `ssr.origin`, the one the browser loads
 * the page from) and, with `credentials: 'include'`, to the ones of `withForwardedCookies` only, as the browser sends
 * its cookies; the `Accept-Language` of that request to the same origins, whatever the credentials, unless the request
 * gives one; never another header of the visitor. `X-Xaendar-Page` tells the server of the pages to render none for a
 * request to the site. The cookies those origins set in their answers join the ones the page sets, as if the browser had
 * received them, and go with the requests that follow. For a page a shared cache may keep neither are forwarded, its HTML
 * showing everyone what a guest gets, and no cookie is added; asked for what is of the visitor before its route gives it
 * such a `Cache-Control` (by a guard, an initializer), the page is sent with `no-store`. The requests are aborted with the
 * page, and once the page is over (the root of its document disposed): their promises, and the ones reading the
 * body of a response, its stream included, then never settle, as nothing is left to read them.
 *
 * @example
 * ```ts
 * \@ProvideIn('root')
 * export class Cart {
 *   private readonly _http = inject(HttpClient);
 *   public add(id: string): Promise<CartLine> {
 *     return this._http.json<CartLine>({ url: 'api/cart', method: 'POST', body: { id } });
 *   }
 * }
 * ```
 */
const RootHttpClient: new () => RootHttpClient = /* @__PURE__ */ rootClass(HttpClient);

/**
 * A client: see the constant.
 *
 * N.B. Deliberate: written apart from the class, which the package does not export: TypeScript could not name it in the
 * declarations of a library exporting something that holds a client.
 */
type RootHttpClient = {
  /**
   * Sends a request.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the response, whatever its status; rejected when no response comes (the network, an abort) and
   *   when the request cannot be sent (a body that cannot be written as JSON, a URL that is not valid).
   */
  fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response>;
  /**
   * Sends a request and reads the body of its response as JSON, which the request asks for (`Accept: application/json`)
   * unless it gives an `Accept` of its own.
   *
   * @template Value - The type of the value, as the server answers it: nothing checks it.
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the value, `undefined` for an empty body; rejected with an `HttpError` for a status out of
   *   200-299.
   */
  json<Value = unknown>(request: string | HttpRequest, signal?: AbortSignal): Promise<Value>;
  /**
   * Sends a request and reads the body of its response as text.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the text; rejected with an `HttpError` for a status out of 200-299.
   */
  text(request: string | HttpRequest, signal?: AbortSignal): Promise<string>;
};

export { RootHttpClient as HttpClient };

/**
 * Has the root create a class without a provider, as one decorated with `@ProvideIn('root')`.
 *
 * N.B. Deliberate: a call a bundler drops when nothing uses its result. A decorator, or a static block, keeps the class
 * and the injector in the bundle of whoever imports anything of the package.
 *
 * @template Target - The type of the class.
 * @param target - The class.
 * @returns The class.
 */
function rootClass<Target extends new () => unknown>(target: Target): Target {
  ProvideIn('root')(target);
  return target;
}

/**
 * Gives a response as it is.
 *
 * @param response - The response.
 * @returns The response.
 */
function itself(response: Response): Response {
  return response;
}

/**
 * Makes the methods reading the body of a response, its stream and its clones give what the client gives of an answer on the
 * server (see {@link HttpClient}): the body may end after the page, which aborts it, once the promise of the response is
 * already fulfilled.
 *
 * @param response - The response.
 * @param hold - Gives the promise to answer in place of the one reading the body.
 * @returns The response.
 */
function holdBody(response: Response, hold: <Value>(answer: Promise<Value>) => Promise<Value>): Response {
  for (const name of BODY_READERS) {
    const read = response[name] as (() => Promise<unknown>) | undefined;
    // `bytes` is not in every version of Node
    if (read) {
      Object.defineProperty(response, name, { configurable: true, writable: true, value: () => hold(read.call(response)) });
    }
  }

  let body: ReadableStream | undefined;
  Object.defineProperty(response, 'body', { configurable: true, get: () => bodyOf(response) && (body ??= holdStream(() => bodyOf(response)!, hold)) });
  const { clone } = response;
  Object.defineProperty(response, 'clone', { configurable: true, writable: true, value: () => holdBody(clone.call(response), hold) });
  return response;
}

/**
 * Gives the stream of the body of a response under the one {@link holdBody} shows: another one once it is cloned.
 *
 * @param response - The response.
 * @returns The stream, `null` without a body.
 */
function bodyOf(response: Response): ReadableStream | null {
  return Reflect.get(Object.getPrototypeOf(response) as Response, 'body', response) as ReadableStream | null;
}

/**
 * Gives a stream reading another one as {@link holdBody} reads a body: read by hand once the page is over, it waits
 * instead of failing.
 *
 * @param source - Gives the stream, which nothing locks until this one is read.
 * @param hold - Gives the promise to answer in place of the one reading a chunk.
 * @returns The stream.
 */
function holdStream(source: () => ReadableStream, hold: <Value>(answer: Promise<Value>) => Promise<Value>): ReadableStream {
  let reader: ReadableStreamDefaultReader | undefined;
  return new ReadableStream({
    async pull(controller) {
      reader ??= source().getReader();
      const { done, value } = await hold(reader.read());
      if (done) {
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
    cancel: reason => reader ? reader.cancel(reason) : source().cancel(reason)
  }, { highWaterMark: 0 });
}
