import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { virtualRows } from '@xaendar/directives';
import { computed, signal, untracked } from '@xaendar/reactivity';
import { PanelStore } from '../../core/panel-store/panel-store';
import { findHolders, moveInTree, toTreeRows } from '../../core/tree-rows/tree-rows';

/**
 * The height of a row in pixels, the one the stylesheet gives it.
 */
const ROW_HEIGHT = 20;

/**
 * The components of the page, and the other elements the devtools show, as a tree that is searched and walked with the
 * keyboard.
 */
@WebComponent({
  selector: 'xdt-tree',
  styleUrl: './xdt-tree.xd.component.css',
  templateUrl: './xdt-tree.xd.component.html'
})
export class XdtTreeComponent extends CustomElement {
  /**
   * What the panel knows of the application.
   */
  @Inject(PanelStore)
  public accessor store!: PanelStore;
  /**
   * The text searched.
   */
  public readonly search = signal('');
  /**
   * The elements closed.
   */
  public readonly closed = signal<ReadonlySet<number>>(new Set());
  /**
   * The rows of the elements shown.
   */
  public readonly rows = computed(() => toTreeRows(this.store.tree(), this.closed(), this.search()));
  /**
   * The rows in view, the only ones drawn: an application may have thousands of components, and the panel shares the
   * thread of the page.
   */
  public readonly drawn = virtualRows(() => this.rows(), { size: ROW_HEIGHT, track: ({ node }) => node.id });

  /**
   * The identifier of the element selected, the same while its values change.
   */
  public readonly selected = computed(() => this.store.node()?.id);
  /**
   * The `id` of the row selected, `null` while it is not drawn.
   */
  public readonly active = computed(() => this.drawn().some(({ node }) => node.id === this.selected()) ? `node-${this.selected()}` : null);

  /**
   * Brings the element selected in view once it is selected: the user chose it in the page, or walks the tree. The closed
   * elements holding it are opened, the other ones stay closed. A change of its values leaves the tree where the user
   * scrolled it.
   */
  public afterRender(): void {
    this.effect(() => {
      const id = this.selected();
      const index = untracked(() => {
        this._openHolders(id);
        return this.rows().findIndex(({ node }) => node.id === id);
      });
      if (index >= 0) {
        this.drawn.scrollTo(index, { block: 'nearest' });
      }
    });
  }

  /**
   * Opens the closed elements holding another one, which has no row until then.
   *
   * @param id - The identifier of the element held.
   */
  private _openHolders(id: number | undefined): void {
    const closed = this.closed();
    const holders = findHolders(this.store.tree(), id).filter(holder => closed.has(holder));
    if (holders.length) {
      this.closed.set(new Set(Array.from(closed).filter(element => !holders.includes(element))));
    }
  }

  /**
   * Searches the tree.
   *
   * @param event - The event of the field.
   */
  public onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  /**
   * Moves the selection with a key.
   *
   * @param event - The event of the key.
   */
  public onKeydown(event: KeyboardEvent): void {
    const move = moveInTree(this.rows(), this.selected(), event.key);
    if (move) {
      event.preventDefault();
      if (move.select !== undefined) {
        this.store.send({ type: 'select', id: move.select });
      } else {
        this.toggle(move.toggle!);
      }
    }
  }

  /**
   * Opens or closes an element.
   *
   * @param id - Its identifier.
   */
  public toggle(id: number): void {
    const closed = new Set(this.closed());
    if (!closed.delete(id)) {
      closed.add(id);
    }

    this.closed.set(closed);
  }

  /**
   * Shows where an element is in the page.
   *
   * @param id - Its identifier, `undefined` for none.
   */
  public highlight(id?: number): void {
    this.store.send({ type: 'highlight', id });
  }
}
