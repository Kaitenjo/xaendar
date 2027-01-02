/**
 * The attributes of every HTML element.
 *
 * @see https://html.spec.whatwg.org/multipage/indices.html#attributes-3
 */
export const GLOBAL_HTML_ATTRIBUTES: readonly string[] = ['accesskey', 'anchor', 'autocapitalize', 'autocorrect', 'autofocus', 'class', 'contenteditable', 'dir', 'draggable', 'enterkeyhint', 'exportparts', 'hidden', 'id', 'inert', 'inputmode', 'itemid', 'itemprop', 'itemref', 'itemscope', 'itemtype', 'lang', 'nonce', 'part', 'popover', 'role', 'slot', 'spellcheck', 'style', 'tabindex', 'title', 'translate', 'writingsuggestions'];

/**
 * The attributes every button and `<input>` submitting a form, or opening something, shares.
 */
const SUBMITTER = ['command', 'commandfor', 'disabled', 'form', 'formaction', 'formenctype', 'formmethod', 'formnovalidate', 'formtarget', 'interestfor', 'name', 'popovertarget', 'popovertargetaction', 'type', 'value'];

/**
 * The attributes `<audio>` and `<video>` share.
 */
const MEDIA = ['autoplay', 'controls', 'controlslist', 'crossorigin', 'disableremoteplayback', 'loop', 'muted', 'preload', 'src'];

/**
 * The attributes of a cell of a table.
 */
const CELL = ['abbr', 'colspan', 'headers', 'rowspan', 'scope'];

/**
 * The attributes each HTML element has beside {@link GLOBAL_HTML_ATTRIBUTES}, by its tag: a mistyped name is compared with
 * the ones of its element alone, since `row`, which a stylesheet may read, is not the `rows` of a `<textarea>`.
 *
 * @see https://html.spec.whatwg.org/multipage/indices.html#attributes-3
 */
export const HTML_ATTRIBUTES: ReadonlyMap<string, readonly string[]> = new Map([
  ['a', ['attributionsrc', 'download', 'href', 'hreflang', 'interestfor', 'name', 'ping', 'referrerpolicy', 'rel', 'target', 'type']],
  ['area', ['alt', 'coords', 'download', 'href', 'interestfor', 'ping', 'referrerpolicy', 'rel', 'shape', 'target']],
  ['audio', MEDIA],
  ['base', ['href', 'target']],
  ['blockquote', ['cite']],
  ['button', SUBMITTER],
  ['canvas', ['height', 'width']],
  ['col', ['span']],
  ['colgroup', ['span']],
  ['data', ['value']],
  ['del', ['cite', 'datetime']],
  ['details', ['name', 'open']],
  ['dialog', ['closedby', 'open']],
  ['embed', ['height', 'src', 'type', 'width']],
  ['fieldset', ['disabled', 'form', 'name']],
  ['form', ['accept-charset', 'action', 'autocomplete', 'enctype', 'method', 'name', 'novalidate', 'rel', 'target']],
  ['iframe', ['allow', 'allowfullscreen', 'credentialless', 'csp', 'height', 'loading', 'name', 'referrerpolicy', 'sandbox', 'src', 'srcdoc', 'width']],
  ['img', ['alt', 'attributionsrc', 'crossorigin', 'decoding', 'elementtiming', 'fetchpriority', 'height', 'ismap', 'loading', 'referrerpolicy', 'sizes', 'src', 'srcset', 'usemap', 'width']],
  ['input', [...SUBMITTER, 'accept', 'alpha', 'alt', 'autocomplete', 'capture', 'checked', 'colorspace', 'dirname', 'height', 'list', 'max', 'maxlength', 'min', 'minlength', 'multiple', 'pattern', 'placeholder', 'readonly', 'required', 'size', 'src', 'step', 'switch', 'webkitdirectory', 'width']],
  ['ins', ['cite', 'datetime']],
  ['label', ['for']],
  ['li', ['value']],
  ['link', ['as', 'blocking', 'color', 'crossorigin', 'disabled', 'fetchpriority', 'href', 'hreflang', 'imagesizes', 'imagesrcset', 'integrity', 'media', 'referrerpolicy', 'rel', 'sizes', 'type']],
  ['map', ['name']],
  ['meta', ['charset', 'content', 'http-equiv', 'media', 'name', 'property']],
  ['meter', ['high', 'low', 'max', 'min', 'optimum', 'value']],
  ['object', ['data', 'form', 'height', 'name', 'type', 'usemap', 'width']],
  ['ol', ['reversed', 'start', 'type']],
  ['optgroup', ['disabled', 'label']],
  ['option', ['disabled', 'label', 'selected', 'value']],
  ['output', ['for', 'form', 'name']],
  ['progress', ['max', 'value']],
  ['q', ['cite']],
  ['select', ['autocomplete', 'disabled', 'form', 'multiple', 'name', 'required', 'size']],
  ['slot', ['name']],
  ['source', ['height', 'media', 'sizes', 'src', 'srcset', 'type', 'width']],
  ['td', CELL],
  ['template', ['shadowrootclonable', 'shadowrootdelegatesfocus', 'shadowrootmode', 'shadowrootserializable']],
  ['textarea', ['autocomplete', 'cols', 'dirname', 'disabled', 'form', 'maxlength', 'minlength', 'name', 'placeholder', 'readonly', 'required', 'rows', 'wrap']],
  ['th', CELL],
  ['time', ['datetime']],
  ['track', ['default', 'kind', 'label', 'src', 'srclang']],
  ['video', [...MEDIA, 'disablepictureinpicture', 'height', 'playsinline', 'poster', 'width']]
]);

/**
 * The attributes HTML no longer has, which the browsers still read.
 */
const OBSOLETE = ['align', 'alink', 'allowtransparency', 'archive', 'axis', 'background', 'behavior', 'bgcolor', 'border', 'bordercolor', 'cellpadding', 'cellspacing', 'char', 'charoff', 'classid', 'clear', 'code', 'codebase', 'codetype', 'compact', 'declare', 'direction', 'event', 'face', 'frame', 'frameborder', 'hspace', 'language', 'link', 'longdesc', 'lowsrc', 'marginheight', 'marginwidth', 'noresize', 'noshade', 'nowrap', 'profile', 'rev', 'rules', 'scheme', 'scrollamount', 'scrolling', 'standby', 'summary', 'text', 'valign', 'valuetype', 'version', 'vlink', 'vspace'];

/**
 * The words a letter away from an attribute, which an application may give its own meaning.
 */
const WORDS = ['accent', 'art', 'glass', 'insert', 'invert', 'leading', 'mini', 'once', 'pin', 'score', 'slope', 'stale', 'styled', 'swatch', 'tile', 'titled', 'translated', 'weight'];

/**
 * The names never taken for a mistyped one: every attribute of HTML, on an element without it too, and a few words.
 */
export const WRITTEN_RIGHT: ReadonlySet<string> = new Set([...GLOBAL_HTML_ATTRIBUTES, ...Array.from(HTML_ATTRIBUTES.values()).flat(), ...OBSOLETE, ...WORDS]);

/**
 * The attributes that mean something without a value (`<input disabled>`): a name written without one is compared with these
 * alone, since `tile` is a mark for a stylesheet more likely than a `title` without text.
 */
export const VALUELESS_HTML_ATTRIBUTES: ReadonlySet<string> = new Set(['allowfullscreen', 'alpha', 'autofocus', 'autoplay', 'capture', 'checked', 'contenteditable', 'controls', 'default', 'disabled', 'disablepictureinpicture', 'disableremoteplayback', 'download', 'formnovalidate', 'hidden', 'inert', 'ismap', 'itemscope', 'loop', 'multiple', 'muted', 'novalidate', 'open', 'playsinline', 'popover', 'readonly', 'required', 'reversed', 'selected', 'webkitdirectory']);
