/**
 * An element left open before an offset of a template: its tag name, then its static `is` attribute, `undefined` when
 * it has none.
 */
export type OpenElement = [tagName: string, is: string | undefined];
