/**
 * The elements whose whitespace is content, named in lower case: the browser shows `<pre>`, `<listing>` and `<xmp>` with
 * `white-space: pre`, and the text of a `<textarea>` is its value.
 */
export const PREFORMATTED_ELEMENTS: ReadonlySet<string> = new Set(['pre', 'listing', 'xmp', 'textarea']);
