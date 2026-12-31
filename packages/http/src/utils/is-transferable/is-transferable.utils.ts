import type { ServerPage } from '../../types/server-page.type';
import { isPrivate, isShared } from '../shared-page/shared-page.utils';

/**
 * What the server knows of a request of a page answered by `fetch`, or by an interceptor in its place, for
 * {@link isTransferable}.
 */
export type AnsweredRequest = {
  /**
   * Whether it has credentials of its own (a `Cookie` or an `Authorization` header), or the browser may send it cookies
   * the server could not.
   */
  readonly credentialed: boolean;
  /**
   * Whether the cookies of the page are for it: forwarded, or kept back from it since the page is shared.
   */
  readonly due: boolean;
  /**
   * Whether the browser sends it the cookies of the site.
   */
  readonly cookies: boolean;
  /**
   * Whether its answer sets cookies the browser would keep and the page does not give it, written once it answers.
   */
  unset: boolean;
  /**
   * The one its languages come from: the `request` itself, whose `Accept-Language` is the same in the browser, or the
   * `page`, whose visitor's they are; `undefined` when the server does not tell them to its origin.
   */
  readonly language: 'request' | 'page' | undefined;
};

/**
 * Tells whether the value of a response may be written into the page, for the browser to start from it: whether the
 * browser receiving the page would get the same one. Called once the page is rendered, whose `Cache-Control` is then
 * known.
 *
 * N.B. Deliberate: the cookies of the page do not keep the value out of it by themselves. Any cookie would (the one of a
 * consent banner, of the language), the browser asking again for what the page, sent to this visitor alone, already
 * shows.
 *
 * @param page - The page.
 * @param response - The response.
 * @param answered - The request it answers.
 * @returns `false` when the browser has to load it again.
 */
export function isTransferable(page: ServerPage, response: Response, answered: AnsweredRequest): boolean {
  const shared = isShared(page);
  // Without its cookie the value is of nobody: the token of a form, the basket of a guest
  if (answered.credentialed || answered.unset || shared && answered.due) {
    return false;
  }

  // The visitor may be signed in without the server knowing it: the page is written for anyone, or a link of another
  // site opened it, which the browser follows without the `SameSite=Strict` cookies it then sends with the requests of
  // the page. An answer that says it depends on them is the one of a guest
  const unknown = shared || page.request!.headers.get('sec-fetch-site') === 'cross-site';
  if (unknown && answered.cookies && isPersonal(response)) {
    return false;
  }

  // The browser sends every request the languages of its visitor, which the one of the server may not have
  const spoken = answered.language === 'request' || answered.language === 'page' && !shared;
  return spoken || !varies(response, 'accept-language');
}

/**
 * Tells whether a response says that it depends on who asks for it: its `Vary` names the cookies, or its
 * `Cache-Control` keeps it for one visitor.
 *
 * @param response - The response.
 * @returns `true` when another visitor may get another one.
 */
function isPersonal(response: Response): boolean {
  return varies(response, 'cookie') || isPrivate(response.headers.get('cache-control') ?? '');
}

/**
 * Tells whether a response says that it depends on a header of its request, `Vary: *` standing for any.
 *
 * @param response - The response.
 * @param header - The name of the header, in lower case.
 * @returns `true` when another value of the header may get another response.
 */
export function varies(response: Response, header: string): boolean {
  for (const name of (response.headers.get('vary') ?? '').split(',')) {
    const varying = name.trim().toLowerCase();
    if (varying === header || varying === '*') {
      return true;
    }
  }

  return false;
}
