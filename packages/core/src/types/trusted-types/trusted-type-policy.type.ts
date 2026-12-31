import type { TrustedHtml } from './trusted-html.type';

/**
 * A policy of the Trusted Types API, as far as Xaendar uses it.
 */
export interface TrustedTypePolicy {
  /**
   * Creates a `TrustedHTML` from an HTML, through the `createHTML` the policy was created with.
   *
   * @param html - The HTML.
   * @returns The `TrustedHTML` holding it.
   */
  createHTML(html: string): TrustedHtml;
  /**
   * Creates a `TrustedScript` from the code of an event, through the `createScript` the policy was created with.
   *
   * @param script - The code.
   * @returns The `TrustedScript` holding it.
   */
  createScript(script: string): object;
  /**
   * Creates a `TrustedScriptURL` from a URL, through the `createScriptURL` the policy was created with.
   *
   * @param url - The URL.
   * @returns The `TrustedScriptURL` holding it.
   */
  createScriptURL(url: string): object;
}
