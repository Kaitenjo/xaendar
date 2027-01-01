import { _DEV_MODE, CustomDirective, Directive, HostListener } from '@xaendar/core';
import { GROUPS } from '../../models/roving-focus/roving-focus.model';
import { isTypedText, searchByText } from '../../utils/search-by-text/search-by-text.utils';

/**
 * Moves the focus to the item whose text starts with the characters typed, as the menus and the lists of a desktop do:
 * beside `@@rovingFocus`, on the same element, whose items it searches.
 *
 * The text is the `aria-label` of the item, else its content without what is `aria-hidden`, whatever the case and the
 * accents. The characters typed within half a second of each other make one search; the same one again goes to the next
 * item starting with it. In a long list (`@@virtualRows`) the rows not rendered are found by the option `text` of
 * `virtualRows`.
 *
 * The characters typed in a text field, and the ones pressed with `Control`, `Alt` or `Meta`, are left alone. A space is
 * part of the text once a search started, and chooses the item otherwise.
 *
 * @example
 * ```html
 * <div role="menu" @@rovingFocus @@typeahead>
 *   <button role="menuitem">Copy</button>
 *   <button role="menuitem">Undo</button>
 * </div>
 * ```
 */
@Directive({
  selector: 'typeahead'
})
export class TypeaheadDirective extends CustomDirective<HTMLElement> {
  /**
   * Searches the items for the character typed.
   *
   * N.B. Deliberate, in the capture: a space of the text searched must not reach the item, whose listener would choose it.
   *
   * @param event - The `keydown`.
   * @throws In development, when the element has no `@@rovingFocus`: not before, as a conditional binding may apply it later.
   */
  @HostListener('keydown', { capture: true })
  private _search(event: KeyboardEvent): void {
    if (!isTypedText(event)) {
      return;
    }

    const group = GROUPS.get(this.element);
    if (group) {
      searchByText(event, group);
    } else if (_DEV_MODE) {
      throw new Error('@@typeahead needs @@rovingFocus on the same element, whose items it searches');
    }
  }
}
