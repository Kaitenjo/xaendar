import type { HttpInterceptor } from '@xaendar/http';

/**
 * What a guard learnt of the visitor of a page, one for each document.
 */
export class Visit {
  /**
   * The answer of the API.
   */
  public answer: unknown;
}

/**
 * The answers kept for every visitor, those of the requests without credentials.
 */
const kept = new Map<string, Response>();

/**
 * Keeps the answers, as the documentation shows, to the requests whose URL holds `kept`.
 */
const keep: HttpInterceptor = async (request, next, { credentialed }) => {
  if (!request.url.includes('kept=') || credentialed) {
    return next(request);
  }

  const found = kept.get(request.url) ?? await next(request);
  kept.set(request.url, found);
  return found.clone();
};

/**
 * Answers by itself the requests whose URL holds `alone`: nothing reaches `fetch`.
 */
const alone: HttpInterceptor = (request, next) => request.url.includes('alone=') ? Promise.resolve(Response.json({ note: 'answered alone' })) : next(request);

/**
 * Sends the requests whose URL holds `signed` with a token of the server, then once more without it for `signed=twice`.
 */
const sign: HttpInterceptor = async (request, next) => {
  if (!request.url.includes('signed=')) {
    return next(request);
  }

  const headers = new Headers(request.headers);
  headers.set('authorization', 'Bearer of-the-server');
  const answer = await next(new Request(request, { headers }));
  if (request.url.includes('signed=twice')) {
    await next(request);
  }

  return answer;
};

/**
 * Passes on to the requests whose URL holds `passed` the headers of the page it names, as they are.
 */
const pass: HttpInterceptor = (request, next, { pageRequest }) => {
  const names = new URL(request.url).searchParams.getAll('passed');
  if (!names.length) {
    return next(request);
  }

  const headers = new Headers(request.headers);
  names.forEach(name => headers.set(name, pageRequest?.headers.get(name) ?? ''));
  return next(new Request(request, { headers }));
};

/**
 * The interceptors of the server.
 */
export const interceptors = [keep, alone, sign, pass] as const;
