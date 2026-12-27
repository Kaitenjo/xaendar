/**
 * The Trusted Types API, as far as the router writes a script with it: the DOM library of TypeScript does not declare
 * it, nor may the router declare the global, which core declares with the types of its own policies.
 */
type ScriptPolicyFactory = {
  /**
   * Creates a policy, throwing when the `Content-Security-Policy` does not allow its name.
   *
   * @param name - The name of the policy.
   * @param rules - What the policy makes of a script.
   * @returns The policy.
   */
  createPolicy(name: string, rules: ScriptPolicy): ScriptPolicy;
};

/**
 * A policy of the Trusted Types API creating scripts.
 */
type ScriptPolicy = {
  /**
   * Creates the text of a script: a `TrustedScript` from the policy created, typed as the string the DOM library
   * expects.
   *
   * @param text - The text.
   * @returns What to assign to the script.
   */
  createScript(text: string): string;
};

/**
 * The policy the structured data is written with: `undefined` until the first one written, `null` where the browser
 * does not support Trusted Types or the `Content-Security-Policy` does not allow it.
 *
 * N.B. Deliberate: never exported, since it keeps the text as it is: any code of the page could turn a text into a
 * script the `Content-Security-Policy` accepts.
 */
let policy: ScriptPolicy | null | undefined;

/**
 * Writes structured data into its `<script>`, whose `textContent` a page requiring Trusted Types
 * (`require-trusted-types-for 'script'`) refuses as a string, whatever the type of the script.
 *
 * @param script - The script, its type already the one of JSON-LD: a text the browser never runs.
 * @param json - The structured data.
 */
export function writeJsonLd(script: Element, json: string): void {
  if (policy === undefined) {
    policy = createPolicy();
  }

  if (policy) {
    script.textContent = policy.createScript(json);
  } else {
    // A node is accepted without a policy too: the browser reports it, and keeps the text of a script it does not run
    script.replaceChildren(document.createTextNode(json));
  }
}

/**
 * Creates the policy of the structured data.
 *
 * @returns The policy, `null` where there is none.
 */
function createPolicy(): ScriptPolicy | null {
  const factory = Reflect.get(globalThis, 'trustedTypes') as ScriptPolicyFactory | undefined;
  try {
    return factory?.createPolicy('xaendar#json-ld', { createScript: text => text }) ?? null;
  } catch {
    return null;
  }
}
