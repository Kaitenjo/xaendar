import { CustomDirective, Directive, HostAttribute, Property, type InputSignal } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import { RowsViewport } from '../../models/rows-viewport/rows-viewport.model';
import type { VirtualRows } from '../../types/virtual-rows.type';
import { toSpacerStyle } from '../../utils/rows-spacer/rows-spacer.utils';

/**
 * Makes the rows of a long list follow the scroll: only the ones in view, and a few around them, are rendered, and the
 * element it is applied to, the one holding the rows (`<ul>`, `<tbody>`, `<div>`…), keeps the room of the others. What
 * scrolls is that element, the nearest one around it whose `overflow` lets it, through the shadow roots, or the page.
 *
 * The rows are the ones of `virtualRows`, one element each and nothing else inside the element, whose `::before` and
 * `::after` keep the room of the others.
 *
 * A row holding the focus that goes out of view gives it to the element, instead of losing it. With `@@rovingFocus` the keys
 * go on from that row, and reach the ones not rendered as well: `Home` and `End` are the first and the last item. So does
 * `@@typeahead`, with the option `text` of `virtualRows`. The rows out of view are not in the page: the search of the
 * browser does not find them, and a screen reader knows them from `aria-setsize` and `aria-posinset` (`aria-rowcount` and
 * `aria-rowindex` in a table), written with `rows.total()` and `rows.start()`.
 *
 * The server renders the first rows: the room of the others comes with the hydration.
 *
 * @example
 * ```html
 * @import { VirtualRowsDirective } from '@xaendar/directives'
 *
 * <ul @@virtualRows(rows="{rows}")>
 *   @for (user of rows(); track user.id) {
 *     <li>{ user.name }</li>
 *   }
 * </ul>
 * ```
 */
@Directive({
  selector: 'virtualRows'
})
export class VirtualRowsDirective extends CustomDirective<HTMLElement> {
  /**
   * The rows, which `virtualRows` created.
   */
  @Property.required()
  public accessor rows!: InputSignal<VirtualRows<unknown>>;

  /**
   * The room of the rows not rendered.
   *
   * @returns The declarations.
   */
  @HostAttribute('style')
  private get _style(): string {
    return toSpacerStyle(this.rows()._window);
  }

  /**
   * What follows the scroll, `undefined` on the server.
   */
  private _viewport?: RowsViewport;

  /**
   * Follows the scroll, in the browser alone, and the items as they change.
   */
  public afterRender(): void {
    const viewport = this._viewport = new RowsViewport(this.element);
    this.effect(() => {
      const window = this.rows()._window;
      window.items();
      untracked(() => viewport.follow(window));
    });
  }

  /**
   * Stops following the scroll while the component holding the element is out of the DOM.
   */
  public onDisconnect(): void {
    this._viewport?.release();
  }

  /**
   * Follows the scroll again, of what holds the element now.
   */
  public onConnect(): void {
    this._viewport?.refresh();
  }

  /**
   * Stops following the scroll.
   */
  public onDestroy(): void {
    this._viewport?.destroy();
  }
}
