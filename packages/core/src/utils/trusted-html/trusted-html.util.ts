import type { TrustedTypePolicy } from '../../types/trusted-types/trusted-type-policy.type';

/**
 * The name of the Trusted Types policy of what the template writes itself, which holds no value of the application: the
 * static content of a standard `<template>`, as the compiler serialized it, and the static attributes the browser takes
 * from a policy alone (see {@link toTrustedAttribute}).
 */
export const TEMPLATE_CONTENT_POLICY = 'xaendar#template';

/**
 * The Trusted Types policies created, by name: `null` for one the `Content-Security-Policy` does not allow.
 *
 * N.B. Deliberate: the policies are created by core alone, for what the compiler writes, and no function creating
 * them is exported (`@@innerHtml` creates its own in `@xaendar/directives`). Their functions keep the text as it is:
 * exported, it would let any code of the page turn an HTML never sanitized into a `TrustedHTML` of a policy the
 * `Content-Security-Policy` allows. Do not export it.
 */
const policies = new Map<string, TrustedTypePolicy | null>();

/**
 * Prepares an HTML Xaendar writes into the `innerHTML` of an element: a `TrustedHTML` of a policy where the browser
 * supports Trusted Types and the `Content-Security-Policy` allows the policy, so that a page requiring them
 * (`require-trusted-types-for 'script'`) accepts it, the HTML itself otherwise. The policy keeps the HTML as it is: it is
 * trusted, or sanitized, before.
 *
 * @param html - The HTML.
 * @param policyName - The name of the policy, which the `trusted-types` of the `Content-Security-Policy` lists.
 * @returns What to assign to the `innerHTML`, typed as the string the DOM library of TypeScript expects.
 */
export function toTrustedHtml(html: string, policyName: string): string {
  const policy = readPolicy(policyName);
  return policy ? policy.createHTML(html) as unknown as string : html;
}

/**
 * Prepares the static text of an attribute the browser takes from a Trusted Types policy alone where the
 * `Content-Security-Policy` requires them, as {@link toTrustedHtml} does with an HTML: the `srcdoc` of an `<iframe>` as an
 * HTML, the code of an event (`onload`) as a script, any other (`data` of an `<object>`) as the URL of a script.
 *
 * @param name - The name of the attribute.
 * @param text - The text the template writes.
 * @returns What to give to `setAttribute`, typed as the string the DOM library of TypeScript expects.
 */
export function toTrustedAttribute(name: string, text: string): string {
  const policy = readPolicy(TEMPLATE_CONTENT_POLICY);
  if (!policy) {
    return text;
  }

  const lowerCase = name.toLowerCase();
  const trusted = lowerCase === 'srcdoc' ? policy.createHTML(text) : lowerCase.startsWith('on') ? policy.createScript(text) : policy.createScriptURL(text);
  return trusted as unknown as string;
}

/**
 * Reads a Trusted Types policy, creating it the first time: its functions keep the text as it is.
 *
 * @param name - The name of the policy.
 * @returns The policy, `null` where the browser does not support Trusted Types, or the `Content-Security-Policy` does
 *   not allow the name (assigning a string then fails when Trusted Types are required, as it must).
 */
function readPolicy(name: string): TrustedTypePolicy | null {
  const factory = globalThis.trustedTypes;
  if (!factory) {
    return null;
  }

  let policy = policies.get(name);
  if (policy === undefined) {
    try {
      policy = factory.createPolicy(name, { createHTML: keepText, createScript: keepText, createScriptURL: keepText });
    } catch {
      policy = null;
    }

    policies.set(name, policy);
  }

  return policy;
}

/**
 * The functions of the Trusted Types policies of Xaendar: the text is trusted, or sanitized, before.
 *
 * @param text - The text.
 * @returns The same text.
 */
function keepText(text: string): string {
  return text;
}
