import { _assertPortable, CustomDirective, Directive, Property, type InputSignal } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import type { OpenPortal } from '../../types/open-portal.type';
import { closePortal, movePortal, openPortal, resolvePortalTarget, resumePortal, suspendPortal } from '../../utils/portal/portal.utils';

/**
 * Renders the element it is applied to elsewhere in the DOM, at the end of a target (the body of the document by
 * default), keeping it part of its template: its bindings, its listeners, its effects and the directives it applies
 * follow the component, which removes it with the context rendering it, once it left (`onLeave`, `@@animation`), and
 * puts it back in its place when a conditional binding stops applying the directive. It is moved into an `<xd-portal>` whose shadow
 * root adopts the stylesheets of the component, so its rules keep applying; the properties it inherits, custom
 * properties included, come from the target, and `:host`, `::part()`, the slots and the queries of the component no longer
 * reach it.
 * The components inside find the services of `@xaendar/di` from the place the element is written in.
 *
 * Removed with the DOM APIs, the component holding the element takes the holder out of the target with it, until it
 * is inserted again.
 *
 * The server renders the element in its place: the browser moves it once it hydrates. Prefer the top layer of the
 * platform (`popover`, `<dialog>` with `showModal()`) for what only has to be above the page.
 *
 * @example
 * ```html
 * <aside @@portal class="drawer">…</aside>
 * <div @@portal(target="#overlays") class="toast">{ message() }</div>
 * ```
 */
@Directive({
  selector: 'portal'
})
export class PortalDirective extends CustomDirective<HTMLElement> {
  /**
   * Where the element is moved: an element, a CSS selector matched in the document, or the body of the document when
   * left out (`undefined`, or `null`: an element not there yet). A change moves it into the new target. The target has
   * to stay in the document as long as the element: removed, it takes the element with it, and a selector is matched
   * when it is given, never again.
   */
  @Property<InputSignal<Element | string | null | undefined>>(undefined)
  public accessor target!: InputSignal<Element | string | null | undefined>;
  /**
   * The element moved, `null` until it is.
   */
  private _portal: OpenPortal | null = null;

  /**
   * Moves the element, once rendered, into the target, and again whenever the target changes: only the target is
   * tracked, the components the element holds connecting as it moves.
   */
  public afterRender(): void {
    _assertPortable(this);
    this.effect(() => {
      const target = this.target();
      untracked(() => {
        const element = resolvePortalTarget(target);
        this._portal ? movePortal(this._portal.holder, element) : this._portal = openPortal(this.element, element);
      });
    });
  }

  /**
   * Takes the holder out of the target as the component holding the element is removed with the DOM APIs (see
   * `suspendPortal`).
   */
  public onDisconnect(): void {
    if (this._portal) {
      suspendPortal(this._portal.holder);
    }
  }

  /**
   * Puts the holder back into the target as the component holding the element is inserted again (see `resumePortal`).
   */
  public onConnect(): void {
    if (this._portal) {
      resumePortal(this._portal.holder, resolvePortalTarget(untracked(this.target)));
    }
  }

  /**
   * Closes the portal (see `closePortal`): the holder goes with the element the runtime removes, or the element goes
   * back to its place.
   */
  public onDestroy(): void {
    if (this._portal) {
      closePortal(this.element, this._portal);
      this._portal = null;
    }
  }
}
