import type { TrustedScriptUrlFactory } from '../../types/trusted-script-url-factory.type';

/**
 * The name of the Trusted Types policy the service worker is registered through, which the `trusted-types` of a
 * `Content-Security-Policy` lists.
 */
const POLICY = 'xaendar#service-worker';

/**
 * The policy, created once, since a `Content-Security-Policy` refuses a second one of the same name: `undefined` before, `null`
 * where there is none.
 *
 * N.B. Deliberate: never exported, nor a function creating it. It trusts any URL, so other code of the page would load a script of
 * its own through it.
 */
let policy: ReturnType<TrustedScriptUrlFactory['createPolicy']> | null | undefined;

/**
 * Prepares the URL of the service worker for `register()`: a `TrustedScriptURL` where the browser supports Trusted Types and the
 * `Content-Security-Policy` allows the policy, so that a page requiring them (`require-trusted-types-for 'script'`) registers the
 * worker, the URL itself otherwise. Called by `registerServiceWorker` alone.
 *
 * @param url - The URL of the worker.
 * @returns What to give to `register()`, typed as the string the DOM library of TypeScript expects.
 */
export function toScriptUrl(url: string): string {
  if (policy === undefined) {
    try {
      policy = (globalThis as { trustedTypes?: TrustedScriptUrlFactory }).trustedTypes?.createPolicy(POLICY, { createScriptURL: trusted => trusted }) ?? null;
    } catch {
      // Not allowed: a page requiring no Trusted Types takes the URL as it is
      policy = null;
    }
  }

  return policy ? policy.createScriptURL(url) as string & object : url;
}
