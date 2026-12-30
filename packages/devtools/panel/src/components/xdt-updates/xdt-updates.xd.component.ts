import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import type { CauseView, UpdateView, WorkView } from '../../../../src/types/update-view.type';
import { formatDuration, formatTime, toBar } from '../../core/format/format';
import { PanelStore } from '../../core/panel-store/panel-store';

/**
 * The updates recorded, what caused each one and how long what it ran took, and what each component cost in all.
 */
@WebComponent({
  selector: 'xdt-updates',
  styleUrl: './xdt-updates.xd.component.css',
  templateUrl: './xdt-updates.xd.component.html'
})
export class XdtUpdatesComponent extends CustomElement {
  /**
   * What the panel knows of the application.
   */
  @Inject(PanelStore)
  public accessor store!: PanelStore;
  /**
   * The number of the update shown, `undefined` for the cost of the components.
   */
  public readonly selected = signal<number | undefined>(undefined);
  /**
   * The update shown.
   */
  public readonly update = computed(() => this.store.updates().find(({ id }) => id === this.selected()));
  /**
   * The longest update, the measure of the bars.
   */
  public readonly longest = computed(() => Math.max(0, ...this.store.updates().map(({ duration }) => duration)));
  /**
   * The cost of the components, the most expensive first.
   */
  public readonly profile = computed(() => [...this.store.profile()].sort((first, second) => second.time - first.time));
  /**
   * How a duration is written.
   */
  public readonly formatDuration = formatDuration;
  /**
   * How a time is written.
   */
  public readonly formatTime = formatTime;
  /**
   * The width of a bar.
   */
  public readonly toBar = toBar;

  /**
   * Forgets the updates.
   */
  public clear(): void {
    this.store.clear();
    this.selected.set(undefined);
  }

  /**
   * Says in a line what an update did.
   *
   * @param update - The update.
   * @returns The signals written, or what was rendered.
   */
  public summaryOf({ causes, work }: UpdateView): string {
    const names = causes.length ? causes.map(({ name }) => name) : work.filter(({ depth }) => !depth).map(run => this.titleOf(run));
    return Array.from(new Set(names)).join(', ');
  }

  /**
   * Says in a line what a write changed.
   *
   * @param cause - The write.
   * @returns What the signal held and what it holds, the latter alone when the former is not known.
   */
  public changeOf({ previous, next }: CauseView): string {
    return previous === undefined ? next : `${previous} → ${next}`;
  }

  /**
   * Names a run.
   *
   * @param run - The run.
   * @returns The component, with what the effect updates.
   */
  public titleOf({ kind, owner, label }: WorkView): string {
    return kind === 'render' ? `render ${owner}` : `${owner} ${label}`.trimStart();
  }
}
