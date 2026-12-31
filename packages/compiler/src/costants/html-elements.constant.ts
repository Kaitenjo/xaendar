/**
 * The elements of HTML some browser has, by `@mdn/browser-compat-data`, and the DOM library of TypeScript does not declare
 * yet: their tags are known, their events are not.
 */
export const RECENT_HTML_ELEMENTS: ReadonlySet<string> = new Set(['camera', 'fencedframe', 'geolocation', 'install', 'microphone', 'model', 'usermedia']);

/**
 * The names of the elements only HTML has, the obsolete ones included, which render nothing of their own in SVG and
 * MathML content: the browser creates there an unknown element of that namespace, or, reading the HTML of the server,
 * closes the `<svg>` or the `<math>` at the ones of its "breakout" list (`<p>`, `<div>`, `<span>`…).
 *
 * N.B. Left out: `a` and `title`, which SVG has too (MathML has no `title`: the parser refuses it there), and the ones the parser checks on their own (`script`, `style`,
 * `plaintext`, `template`). `font` is here, though SVG had one: the parser of the browser closes the `<svg>` at a
 * `<font>` with a `color`, a `face` or a `size`. {@link RECENT_HTML_ELEMENTS} are here too.
 *
 * @see https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign
 */
export const HTML_ELEMENTS: ReadonlySet<string> = new Set([
  'abbr', 'acronym', 'address', 'applet', 'area', 'article', 'aside', 'audio', 'b', 'base', 'basefont', 'bdi', 'bdo', 'bgsound', 'big', 'blink', 'blockquote', 'body', 'br', 'button',
  'canvas', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'data', 'datalist', 'dd', 'del', 'details', 'dfn', 'dialog', 'dir', 'div', 'dl', 'dt', 'em', 'embed',
  'fieldset', 'figcaption', 'figure', 'font', 'footer', 'form', 'frame', 'frameset', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header', 'hgroup', 'hr', 'html',
  'i', 'iframe', 'img', 'input', 'ins', 'kbd', 'keygen', 'label', 'legend', 'li', 'link', 'listing', 'main', 'map', 'mark', 'marquee', 'menu', 'meta', 'meter',
  'nav', 'nobr', 'noembed', 'noframes', 'noscript', 'object', 'ol', 'optgroup', 'option', 'output', 'p', 'param', 'picture', 'pre', 'progress', 'q', 'rb', 'rp', 'rt', 'rtc', 'ruby',
  's', 'samp', 'search', 'section', 'select', 'selectedcontent', 'slot', 'small', 'source', 'span', 'strike', 'strong', 'sub', 'summary', 'sup',
  'table', 'tbody', 'td', 'textarea', 'tfoot', 'th', 'thead', 'time', 'tr', 'track', 'tt', 'u', 'ul', 'var', 'video', 'wbr', 'xmp',
  ...RECENT_HTML_ELEMENTS
]);
