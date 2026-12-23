import { CustomElement, WebComponent } from '@xaendar/core';
import { computed } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import type { EffectView, ProviderView } from '../../../../src/types/inspected-node.type';
import { PanelStore } from '../../core/panel-store/panel-store';
import { toSourceRows, type SourceRow } from '../../core/value-rows/value-rows';

/**
 * The element selected: the members of the component and of its directives, the effects with what they read, and the
 * providers an injection from it finds.
 */
@WebComponent({
  selector: 'xdt-inspector',
  styleUrl: './xdt-inspector.xd.component.css',
  templateUrl: './xdt-inspector.xd.component.html'
})
export class XdtInspectorComponent extends CustomElement {
  /**
   * What the panel knows of the application.
   */
  @Inject(PanelStore)
  public accessor store!: PanelStore;
  /**
   * The element selected, alone in a list: its rows are kept while it is updated, a value being written included, and
   * replaced once another one is selected.
   */
  public readonly nodes = computed(() => {
    const node = this.store.node();
    return node ? [node] : [];
  });

  /**
   * Logs the element in the console of the page.
   */
  public logElement(): void {
    this.store.send({ type: 'log', path: [] });
  }

  /**
   * Lists the signals an effect reads.
   *
   * @param effect - The effect.
   * @returns The rows.
   */
  public sourcesOf(effect: EffectView): SourceRow[] {
    return toSourceRows(effect.sources);
  }

  /**
   * Tells what matters of a provider beside its value.
   *
   * @param provider - The provider.
   * @returns The notes.
   */
  public notesOf({ kind, multi, hidden, created }: ProviderView): string {
    return [kind, ...(multi ? ['one of many'] : []), ...(hidden ? ['hidden by a nearer one'] : []), ...(created || kind === 'existing' ? [] : ['not created yet'])].join(', ');
  }
}
