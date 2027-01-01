import { CustomDirective, Directive, HostListener, Property, type InputSignal } from '@xaendar/core';
import { ROVING_FOCUS_ITEMS, RovingFocus } from '../../models/roving-focus/roving-focus.model';
import type { RovingFocusOrientation } from '../../types/roving-focus-orientation.type';

/**
 * Makes a composite widget (tabs, a menu, a list of options, a toolbar, a radio group) a single stop of the Tab key, as
 * the patterns of WAI-ARIA ask: its active item has `tabindex="0"` and the others `-1`, the arrow keys move the focus
 * among the items, `Home` and `End` to the first and the last one, and the Tab key leaves the group. The active item is
 * the one holding the focus, given by the keys, the mouse or code; while the focus is elsewhere, the selected or checked
 * one (`aria-selected`, `aria-checked`), else the current one (`aria-current`), else the last one focused, at first the
 * first one.
 *
 * The keys an item handles itself, calling `preventDefault()`, and the ones moving the caret of a text field are left to
 * them: from the field, an arrow moves the focus once the caret is at that end of the text.
 *
 * The items are the descendants matching `items`, disabled, hidden and inert ones left out, read whenever they are
 * needed: the ones a `@for` or an `@if` adds or removes follow. In a long list (`@@virtualRows`) the keys reach the rows not
 * rendered too. Nothing runs on the server: the browser writes the
 * `tabindex` once it renders or hydrates the element.
 *
 * @example
 * ```html
 * <div role="tablist" @@rovingFocus(orientation="horizontal")>
 *   @for (tab of tabs(); track tab.id) {
 *     <button role="tab" aria-selected="{ tab.id === selected() }" (click)="selected.set(tab.id)">{ tab.label }</button>
 *   }
 * </div>
 * ```
 */
@Directive({
  selector: 'rovingFocus'
})
export class RovingFocusDirective extends CustomDirective<HTMLElement> {
  /**
   * The CSS selector of the items, matched among the descendants of the element: by default the roles of the composite
   * widgets (`tab`, `menuitem`, `menuitemradio`, `menuitemcheckbox`, `option`, `radio`, `treeitem`, `gridcell`). Give
   * `items="[role=row]"` for a list of rows the focus moves among as a whole.
   */
  @Property<InputSignal<string>>(ROVING_FOCUS_ITEMS)
  public accessor items!: InputSignal<string>;
  /**
   * The arrow keys moving the focus: up and down (`vertical`, the default), left and right (`horizontal`, swapped in a
   * right-to-left text), or all four (`both`). Among items in rows (`role="row"`, `<tr>`) up and down follow the
   * column, and with `both` the keys are the ones of a grid: `Home` and `End` go to the ends of the row, with `Control`
   * to the first and the last cell.
   */
  @Property<InputSignal<RovingFocusOrientation>>('vertical')
  public accessor orientation!: InputSignal<RovingFocusOrientation>;
  /**
   * Whether the focus goes from the last item to the first one, and back: `true` by default. In a grid, whether it goes from
   * the end of a row or of a column to the next one.
   */
  @Property<InputSignal<boolean>>(true)
  public accessor wrap!: InputSignal<boolean>;
  /**
   * The roving tabindex of the element, `null` until it renders.
   */
  private _roving: RovingFocus | null = null;

  /**
   * Starts managing the items once the element rendered them, and again whenever the inputs change.
   */
  public afterRender(): void {
    this.effect(() => {
      const options = { items: this.items(), orientation: this.orientation(), wrap: this.wrap() };
      this._roving ? this._roving.setOptions(options) : this._roving = new RovingFocus(this.element, options);
    });
  }


  /**
   * Moves the focus for the keys of the pattern, makes active an item focused by the mouse or by code, and the selected
   * one again once the focus leaves the group.
   *
   * @param event - The `keydown`, the `focusin` or the `focusout`.
   */
  @HostListener('keydown')
  @HostListener('focusin')
  @HostListener('focusout')
  private _handle(event: Event): void {
    this._roving?.handleEvent(event);
  }

  /**
   * Stops following the items.
   */
  public onDestroy(): void {
    this._roving?.destroy();
    this._roving = null;
  }
}
