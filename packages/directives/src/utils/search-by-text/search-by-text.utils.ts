import type { RovingFocus } from '../../models/roving-focus/roving-focus.model';
import { ROW_LISTS } from '../row-list/row-list.utils';

/**
 * How long a search waits for its next character, in milliseconds.
 */
const PAUSE = 500;

/**
 * The characters typed so far in each group, and when the last one was, as the `timeStamp` of its event: the first letter
 * typed in a submenu just opened does not go on with the one that led to it.
 */
const SEARCHES = new WeakMap<RovingFocus, { readonly typed: string, readonly typedAt: number }>();

/**
 * Tells whether a key writes a character, and not in a text field: the one in the shadow root of an item included.
 *
 * @param event - The `keydown`.
 * @returns `true` for a character to search.
 */
export function isTypedText(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || [...event.key].length !== 1) {
    return false;
  }

  const field = event.composedPath()[0] as HTMLElement;
  return !field.isContentEditable && !field.matches('input, textarea, select');
}

/**
 * Moves the focus to the item of a group whose text starts with the characters typed, one after the other: from the item
 * holding the focus on, going round. A single character, or the same one again, looks from the item after it. The key is
 * taken also when no item is found.
 *
 * @param event - The `keydown` of a character ({@link isTypedText}), left alone when it is pressed on no item, nor on a long
 *   list which took the focus from one, and for a space no text comes before.
 * @param group - The group.
 */
export function searchByText(event: KeyboardEvent, group: RovingFocus): void {
  const { key, timeStamp } = event;
  const target = event.target as HTMLElement;
  const found = group.found();
  const index = found.indexOf(target);
  if (index < 0 && !(ROW_LISTS.has(target) && group.holds(target))) {
    return;
  }

  const last = SEARCHES.get(group);
  const before = last && timeStamp - last.typedAt <= PAUSE ? last.typed : '';
  if (key === ' ') {
    if (!before) {
      return;
    }

    event.stopPropagation();
  }

  event.preventDefault();
  // One form for the accents, which a text may write as characters of their own
  const typed = (before + key).normalize();
  SEARCHES.set(group, { typed, typedAt: timeStamp });
  const text = typed.replace(/^(.)\1+$/iu, '$1');
  const skip = [...text].length === 1 ? 1 : 0;
  // Made once for all the items, as they may be thousands
  const { compare } = new Intl.Collator(undefined, { sensitivity: 'base' });
  const isMatch = (label: string) => compare(label.normalize().trim().replace(/\s+/g, ' ').slice(0, text.length), text) === 0;
  if (group.listOf(target)?.search(group, target, skip, isMatch)) {
    return;
  }

  const items = group.items();
  const from = index < 0 ? 0 : index + skip;
  const next = [...found.slice(from), ...found.slice(0, from)].find(item => isMatch(item.getAttribute('aria-label') || textOf(item)) && items.includes(item));
  if (next) {
    group.focus(next);
  }
}

/**
 * Gives the text of a node as a screen reader reads it: without what is `aria-hidden`, as an icon written by a ligature or
 * an emoji.
 *
 * @param node - The node.
 * @returns The text.
 */
function textOf(node: Node): string {
  if (node instanceof Text) {
    return node.data;
  }

  return node instanceof Element && node.getAttribute('aria-hidden') === 'true' ? '' : Array.from(node.childNodes, textOf).join('');
}
