/**
 * The `trustedTypes` global of the browsers supporting Trusted Types, as far as the URL of a script needs it: the DOM library of
 * TypeScript has none.
 */
export type TrustedScriptUrlFactory = {
  /**
   * Creates a policy.
   *
   * @param name - Its name, which the `trusted-types` of a `Content-Security-Policy` lists.
   * @param rules - What the policy makes of a URL.
   * @returns The policy.
   * @throws When the `Content-Security-Policy` does not allow the name.
   */
  readonly createPolicy: (name: string, rules: { readonly createScriptURL: (url: string) => string }) => { readonly createScriptURL: (url: string) => object };
};
