/**
 * What an `aria-*` attribute holds: one of some words, a list of them, a number, or any text.
 */
export type AriaValue = { readonly words: readonly string[], readonly list?: true } | 'number' | 'text';

/**
 * The value of a state that is on or off.
 */
const BOOLEAN: AriaValue = { words: ['true', 'false'] };
/**
 * The value of a state that is on or off, or that the element does not have (`undefined`).
 */
const OPTIONAL_BOOLEAN: AriaValue = { words: ['true', 'false', 'undefined'] };
/**
 * The value of a state that can be partly on.
 */
const TRISTATE: AriaValue = { words: ['true', 'false', 'mixed', 'undefined'] };

/**
 * The attributes of ARIA 1.2, and the ones 1.3 adds, with what they hold.
 *
 * @see https://www.w3.org/TR/wai-aria-1.2/#state_prop_def
 */
export const ARIA_ATTRIBUTES: ReadonlyMap<string, AriaValue> = new Map<string, AriaValue>([
  ['aria-actions', 'text'],
  ['aria-activedescendant', 'text'],
  ['aria-atomic', BOOLEAN],
  ['aria-autocomplete', { words: ['inline', 'list', 'both', 'none'] }],
  ['aria-braillelabel', 'text'],
  ['aria-brailleroledescription', 'text'],
  ['aria-busy', BOOLEAN],
  ['aria-checked', TRISTATE],
  ['aria-colcount', 'number'],
  ['aria-colindex', 'number'],
  ['aria-colindextext', 'text'],
  ['aria-colspan', 'number'],
  ['aria-controls', 'text'],
  ['aria-current', { words: ['page', 'step', 'location', 'date', 'time', 'true', 'false'] }],
  ['aria-describedby', 'text'],
  ['aria-description', 'text'],
  ['aria-details', 'text'],
  ['aria-disabled', BOOLEAN],
  ['aria-dropeffect', { words: ['copy', 'execute', 'link', 'move', 'none', 'popup'], list: true }],
  ['aria-errormessage', 'text'],
  ['aria-expanded', OPTIONAL_BOOLEAN],
  ['aria-flowto', 'text'],
  ['aria-grabbed', OPTIONAL_BOOLEAN],
  ['aria-haspopup', { words: ['true', 'false', 'menu', 'listbox', 'tree', 'grid', 'dialog'] }],
  ['aria-hidden', OPTIONAL_BOOLEAN],
  ['aria-invalid', { words: ['true', 'false', 'grammar', 'spelling'] }],
  ['aria-keyshortcuts', 'text'],
  ['aria-label', 'text'],
  ['aria-labelledby', 'text'],
  ['aria-level', 'number'],
  ['aria-live', { words: ['off', 'polite', 'assertive'] }],
  ['aria-modal', BOOLEAN],
  ['aria-multiline', BOOLEAN],
  ['aria-multiselectable', BOOLEAN],
  ['aria-orientation', { words: ['horizontal', 'vertical', 'undefined'] }],
  ['aria-owns', 'text'],
  ['aria-placeholder', 'text'],
  ['aria-posinset', 'number'],
  ['aria-pressed', TRISTATE],
  ['aria-readonly', BOOLEAN],
  ['aria-relevant', { words: ['additions', 'removals', 'text', 'all'], list: true }],
  ['aria-required', BOOLEAN],
  ['aria-roledescription', 'text'],
  ['aria-rowcount', 'number'],
  ['aria-rowindex', 'number'],
  ['aria-rowindextext', 'text'],
  ['aria-rowspan', 'number'],
  ['aria-selected', OPTIONAL_BOOLEAN],
  ['aria-setsize', 'number'],
  ['aria-sort', { words: ['ascending', 'descending', 'none', 'other'] }],
  ['aria-valuemax', 'number'],
  ['aria-valuemin', 'number'],
  ['aria-valuenow', 'number'],
  ['aria-valuetext', 'text']
]);

/**
 * The roles of the elements a user acts on, or which handle the keyboard for their content.
 */
export const INTERACTIVE_ROLES: ReadonlySet<string> = new Set(['alertdialog', 'application', 'button', 'checkbox', 'combobox', 'dialog', 'grid', 'gridcell', 'link', 'listbox', 'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'radio', 'radiogroup', 'row', 'scrollbar', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab', 'tablist', 'textbox', 'tree', 'treegrid', 'treeitem']);

/**
 * The roles of ARIA 1.2 an element can have, and the ones 1.3 adds. The ones of the publications (`doc-*`) and of the
 * graphics (`graphics-*`) are apart, in specifications of their own; `text`, which ARIA left out, is read by VoiceOver.
 *
 * @see https://www.w3.org/TR/wai-aria-1.2/#role_definitions
 */
export const ARIA_ROLES: ReadonlySet<string> = new Set([...INTERACTIVE_ROLES, 'alert', 'article', 'banner', 'blockquote', 'caption', 'cell', 'code', 'columnheader', 'comment', 'complementary', 'contentinfo', 'definition', 'deletion', 'directory', 'document', 'emphasis', 'feed', 'figure', 'form', 'generic', 'group', 'heading', 'image', 'img', 'insertion', 'list', 'listitem', 'log', 'main', 'mark', 'marquee', 'math', 'meter', 'navigation', 'none', 'note', 'paragraph', 'presentation', 'progressbar', 'region', 'rowgroup', 'rowheader', 'search', 'sectionfooter', 'sectionheader', 'separator', 'status', 'strong', 'subscript', 'suggestion', 'superscript', 'table', 'tabpanel', 'term', 'text', 'time', 'timer', 'toolbar', 'tooltip']);

/**
 * The attribute each role has to have, without which a screen reader tells a wrong state or none, and the element of HTML
 * that has it on its own, if any.
 */
export const REQUIRED_ARIA_ATTRIBUTES: ReadonlyMap<string, { readonly attribute: string, readonly native?: string }> = new Map([
  ['checkbox', { attribute: 'aria-checked', native: '<input type="checkbox">' }],
  ['combobox', { attribute: 'aria-expanded' }],
  ['heading', { attribute: 'aria-level', native: '<h2>' }],
  ['menuitemcheckbox', { attribute: 'aria-checked' }],
  ['menuitemradio', { attribute: 'aria-checked' }],
  ['meter', { attribute: 'aria-valuenow', native: '<meter>' }],
  ['radio', { attribute: 'aria-checked', native: '<input type="radio">' }],
  ['scrollbar', { attribute: 'aria-valuenow' }],
  ['slider', { attribute: 'aria-valuenow', native: '<input type="range">' }],
  ['switch', { attribute: 'aria-checked', native: '<input type="checkbox" role="switch">' }]
]);
