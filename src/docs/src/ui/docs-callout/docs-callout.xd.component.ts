import { CustomElement, Property, WebComponent } from '@xaendar/core';
import type { InputSignal } from '@xaendar/core/signals';
import { computed } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import type { Messages } from '../../core/i18n/i18n.service';
import { I18nService } from '../../core/i18n/i18n.service';

/**
 * Kinds of callout.
 */
export type CalloutKind = keyof Messages['callout'];

/**
 * A highlighted aside: a note, a tip, a warning, an edge case or something not supported.
 * Its content is projected in its default slot.
 */
@WebComponent({
  selector: 'docs-callout',
  styleUrl: './docs-callout.xd.component.css',
  templateUrl: './docs-callout.xd.component.html'
})
export class DocsCalloutComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The kind of callout, one of {@link CalloutKind}. Typed as a string so that it can be bound
   * statically (`kind="tip"`): static values are type-checked as strings.
   */
  @Property('note')
  public accessor kind!: InputSignal<string>;
  /**
   * An optional title, shown after the label of the kind.
   */
  @Property('')
  public accessor heading!: InputSignal<string>;
  /**
   * The label of the kind.
   */
  public readonly label = computed(() => this._computeLabel());

  /**
   * Computes the value of `label`.
   *
   * @returns The label of the kind.
   */
  private _computeLabel(): string {
    const kind = this.kind();
    const callout = this.i18n.translations().callout;
    const isValidKind = (kind: string): kind is keyof typeof callout => kind in callout
    return isValidKind(kind) ? callout[kind] : '';
  }
}
