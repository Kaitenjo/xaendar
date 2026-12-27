/**
 * A page `xd prerender` wrote: its file in the build of the browser, with `/` separators, the status it answered when not
 * 200, and its headers but `Set-Cookie`.
 */
export type PrerenderedPage = {
  readonly file: string;
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string | string[]>>;
};

/**
 * What `xd prerender` writes into `prerendered.json`: the pages answering 2xx by URL, the prefix of the language and the query
 * string included, and the other files it wrote (the redirect pages, the pages answering an error, each `404.html`), never served.
 */
export type PrerenderManifest = {
  readonly pages?: Readonly<Record<string, PrerenderedPage>>;
  readonly hidden?: readonly string[];
};
