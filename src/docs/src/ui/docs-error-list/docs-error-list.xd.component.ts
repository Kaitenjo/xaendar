import { CustomElement, WebComponent } from '@xaendar/core';
import { computed, signal } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import { RouterService } from '../../core/router/router.service';
import type { ErrorEntry } from '../../pages/reference/errors/errors.data';
import { ERRORS } from '../../pages/reference/errors/errors.data';

/**
 * The searchable list of the messages of the compiler, the build, the runtime and the CLI.
 */
@WebComponent({
  selector: 'docs-error-list',
  styleUrl: '../reference-list.css',
  templateUrl: './docs-error-list.xd.component.html'
})
export class DocsErrorListComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The router of the documentation, injected at the first read.
   */
  @Inject(RouterService)
  public accessor router!: RouterService;
  /**
   * The phases offered by the filter, in pipeline order.
   */
  public readonly phases = [...new Set(ERRORS.map(entry => entry.phase))];
  /**
   * The text typed in the filter.
   */
  public readonly query = signal('');
  /**
   * The phase chosen, or an empty string for every phase.
   */
  public readonly phase = signal('');
  /**
   * The entries matching the filters, with their texts in the current language.
   */
  public readonly entries = computed(() => this._computeEntries());

  /**
   * Stores the text typed in the filter.
   *
   * @param event - The input event of the field.
   */
  public search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  /**
   * Stores the phase chosen.
   *
   * @param event - The change event of the select.
   */
  public pickPhase(event: Event): void {
    this.phase.set((event.target as HTMLSelectElement).value);
  }

  /**
   * Computes the value of `entries`.
   *
   * @returns The entries matching the filters, with their texts in the current language.
   */
  private _computeEntries(): Array<ErrorEntry & { causeText: string; fixText: string; href: string }> {
    const query = this.query().trim().toLowerCase();
    const phase = this.phase();
    const current = this.router.lang();
    const texts = this.i18n.translations().errors;
    return ERRORS
      .filter(entry => !phase || entry.phase === phase)
      .map(entry => ({ ...entry, causeText: texts[entry.message].cause, fixText: texts[entry.message].fix, href: `#/${current}/${entry.page}` }))
      .filter(entry => !query || `${entry.message} ${entry.causeText} ${entry.fixText}`.toLowerCase().includes(query));
  }
}
