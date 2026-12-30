import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import { PanelStore } from '../../core/panel-store/panel-store';
import { moveInTree, toTreeRows } from '../../core/tree-rows/tree-rows';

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
   * The rows shown.
   */
  public readonly rows = computed(() => toTreeRows(this.store.tree(), this.closed(), this.search()));

  /**
   * The identifier of the element selected, the same while its values change.
   */
  public readonly selected = computed(() => this.store.node()?.id);

  /**
   * Brings the element selected in view once it is selected: the user chose it in the page, or walks the tree. A change
   * of its values leaves the tree where the user scrolled it.
   */
  public afterRender(): void {
    this.effect(() => {
      if (this.selected() !== undefined) {
        queueMicrotask(() => this.shadowRoot?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
      }
    });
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
