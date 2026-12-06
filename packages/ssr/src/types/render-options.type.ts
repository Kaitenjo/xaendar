/**
 * The options of `renderToString`.
 */
export type RenderOptions = {
  /**
   * The transfer state of the page: values the server gives the browser, by key, such as the data the entry fetched to
   * render the page, so that the browser starts from them without fetching them again. The components read them with
   * `getTransferState(key)` on both sides. They are written into the page as JSON, which carries `undefined`, `NaN`,
   * `±Infinity`, a `bigint`, a `Date`, a `Map` and a `Set` too.
   */
  readonly state?: Readonly<Record<string, unknown>>;
  /**
   * The nonce of the `Content-Security-Policy` of the response, written on the script of the event contract and on the
   * `<style>` elements, the stylesheets of the components and the inline styles of the elements, which a strict policy
   * would block as any inline script and style. It must be a new one for each response, the same of the header.
   */
  readonly nonce?: string;
  /**
   * The signal aborting the rendering, such as `AbortSignal.timeout(ms)` or the one of the request: once it aborts, the
   * promise of `renderToString` rejects with its reason, so that a part of the page never settling (a request without a
   * timeout) holds neither the response nor the page. Aborted before the call, no code of the components runs. What the
   * page awaits is not cancelled: give the same signal to the requests the entry and the components make.
   */
  readonly signal?: AbortSignal;
};
