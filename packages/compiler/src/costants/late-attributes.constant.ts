/**
 * The attributes of an `<img>` telling the browser whether, when and how to ask for its image, and which one of `srcset`.
 */
const IMAGE_REQUEST_ATTRIBUTES: readonly string[] = ['crossorigin', 'fetchpriority', 'loading', 'referrerpolicy', 'sizes'];

/**
 * The attributes the browser reads together with others of their element as soon as they are written, by the tag name of
 * the element, in the order they are to be written, each one with the ones it has to be written after: the names are in
 * lower case.
 *
 * The `value` of an `<input type="range">` is brought within its limits when it is written, and stays there once they
 * change. WebKit asks for an image as soon as its `src`, its `srcset` or the `href` of an SVG one is written: `loading`
 * comes too late then, and another attribute changing the request, or the image chosen, makes a second one: `srcset` goes
 * before `src`, the image of which the dense screens of Apple would ask for and not show.
 */
export const LATE_ATTRIBUTES: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>> = new Map([
  ['input', new Map([['value', new Set(['type', 'min', 'max', 'step'])]])],
  ['img', new Map([['srcset', new Set(IMAGE_REQUEST_ATTRIBUTES)], ['src', new Set([...IMAGE_REQUEST_ATTRIBUTES, 'srcset'])]])],
  ['image', new Map([['href', new Set(['crossorigin'])], ['xlink:href', new Set(['crossorigin'])]])]
]);
