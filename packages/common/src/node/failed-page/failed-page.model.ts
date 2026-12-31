/**
 * What the renderer of the pages rejects with when a page fails once it has set cookies: its error, with the cookies the page of
 * the failure sends.
 */
export class FailedPage {
  /**
   * @param error - What the page failed with.
   * @param cookies - The values of the `Set-Cookie` of the page.
   */
  constructor(public readonly error: unknown, public readonly cookies: readonly string[]) { }
}
