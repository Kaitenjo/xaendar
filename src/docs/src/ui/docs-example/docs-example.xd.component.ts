import { CustomElement, Property, WebComponent } from '@xaendar/core';
import type { InputSignal } from '@xaendar/core/signals';
import { computed, signal, untracked } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import type { SourceFile } from '../../core/sources/source-files.utils';
import { loadExampleFiles } from '../../core/sources/sources';

/**
 * The narrowest the file list can be resized to, in pixels: dragging further compacts it.
 */
const MIN_LIST_WIDTH = 96;
/**
 * The width the code keeps when the file list is widened, in pixels.
 */
const MIN_CODE_WIDTH = 160;
/**
 * How far the pointer moves before it resizes the file list, in pixels: less is the jitter of a double click.
 */
const DRAG_THRESHOLD = 3;
/**
 * How much an arrow key resizes the file list, in pixels.
 */
const KEY_STEP = 16;

/**
 * A live example: the running component, projected in its default slot, next to its source files.
 *
 * The files are read from the example folder in `src/examples`, so the code shown is exactly
 * the code that runs.
 *
 * The files are tabs, a single stop of the Tab key: the up and down arrows move among them, and the tab focused shows
 * its file. The separator between the list of the files and the code resizes them when dragged, or with the left and
 * right arrows; a double click, or Enter, compacts the list to the icons of the files and expands it again.
 *
 * @example
 * <docs-example name="signals/overview/counter" heading="A counter">
 *   <ex-counter />
 * </docs-example>
 */
@WebComponent({
  selector: 'docs-example',
  styleUrl: './docs-example.xd.component.css',
  templateUrl: './docs-example.xd.component.html'
})
export class DocsExampleComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The path of the example folder, relative to `src/examples`.
   */
  @Property.required()
  public accessor name!: InputSignal<string>;
  /**
   * The title of the example.
   */
  @Property('')
  public accessor heading!: InputSignal<string>;
  /**
   * The kind of example: `edge` for an edge case, empty for a regular one.
   */
  @Property('')
  public accessor kind!: InputSignal<string>;
  /**
   * Whether the source files are shown initially.
   */
  @Property(true)
  public accessor code!: InputSignal<boolean>;
  /**
   * Whether the source files are shown, `undefined` until the reader toggles them.
   */
  public readonly toggled = signal<boolean | undefined>(undefined);
  /**
   * Whether the source files are shown.
   */
  public readonly open = computed(() => this._computeOpen());
  /**
   * The name of the file chosen by the reader, the first file by default.
   */
  public readonly selected = signal('');
  /**
   * The source files of the example, empty until they are loaded.
   */
  public readonly files = signal<SourceFile[]>([]);
  /**
   * The file being shown.
   */
  public readonly current = computed(() => this._computeCurrent());
  /**
   * The id of the tab of the file being shown, which names the panel showing it: `null` until the files are loaded.
   */
  public readonly currentTab = computed(() => this._computeCurrentTab());
  /**
   * The width of the file list chosen by the reader, in pixels, `undefined` until it is resized: the stylesheet
   * decides it.
   */
  public readonly listWidth = signal<number | undefined>(undefined);
  /**
   * Whether the file list only shows the icons of the files.
   */
  public readonly compact = signal(false);
  /**
   * Where the pointer dragging the separator started, and the width the file list had, `undefined` when no pointer
   * is dragging it.
   */
  private _drag: { readonly x: number; readonly width: number; moved: boolean } | undefined;

  /**
   * Loads the source files the first time they are shown, and again if the example changes: they are fetched
   * only when a page shows them.
   */
  public onInit(): void {
    this.effect(() => {
      const name = this.name();
      if (this.open()) {
        untracked(() => this._load(name));
      }
    });
  }

  /**
   * Shows or hides the source files.
   */
  public toggleCode(): void {
    this.toggled.set(!this.open());
  }

  /**
   * Shows a file.
   *
   * @param name - The name of the file.
   */
  public select(name: string): void {
    this.selected.set(name);
  }

  /**
   * Shows the file of a tab clicked, and focuses the tab, which Safari and Firefox on macOS do not do for a button
   * clicked: the tab focused before would keep the Tab key, and reaching it would show its file again.
   *
   * @param event - The `click` of the tab.
   * @param name - The name of the file.
   */
  public selectTab(event: MouseEvent, name: string): void {
    (event.currentTarget as HTMLElement).focus();
    this.select(name);
  }

  /**
   * Compacts the file list, or expands it to the width it had.
   */
  public toggleCompact(): void {
    this.compact.set(!this.compact());
  }

  /**
   * Starts dragging the separator, which keeps receiving the events of the pointer wherever it goes.
   *
   * @param event - The `pointerdown` on the separator.
   */
  public startResize(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }

    const separator = event.currentTarget as HTMLElement;
    // without it, dragging selects the text of the page
    event.preventDefault();
    separator.focus();
    separator.setPointerCapture(event.pointerId);
    this._drag = { x: event.clientX, width: this._listOf(separator).offsetWidth, moved: false };
  }

  /**
   * Resizes the file list while the separator is dragged.
   *
   * @param event - A `pointermove` over the separator.
   */
  public resize(event: PointerEvent): void {
    const drag = this._drag;
    if (!drag) {
      return;
    }

    const delta = event.clientX - drag.x;
    if (drag.moved || Math.abs(delta) > DRAG_THRESHOLD) {
      drag.moved = true;
      this._setWidth(event.currentTarget as HTMLElement, drag.width + delta);
    }
  }

  /**
   * Stops dragging the separator.
   */
  public endResize(): void {
    this._drag = undefined;
  }

  /**
   * Resizes the file list by a step, from the keyboard.
   *
   * @param event - The `keydown` of an arrow on the separator.
   * @param direction - `-1` to narrow the list, `1` to widen it.
   */
  public nudge(event: Event, direction: -1 | 1): void {
    const separator = event.currentTarget as HTMLElement;
    event.preventDefault();
    if (!this.compact()) {
      this._setWidth(separator, this._listOf(separator).offsetWidth + direction * KEY_STEP);
    } else if (direction === 1) {
      this.compact.set(false);
    }
  }

  /**
   * Finds the file list resized by the separator.
   *
   * @param separator - The separator.
   * @returns The element before the separator.
   */
  private _listOf(separator: HTMLElement): HTMLElement {
    return separator.previousElementSibling as HTMLElement;
  }

  /**
   * Gives the file list a width, leaving room for the code: a width too narrow for the names compacts the list,
   * which keeps the width it had.
   *
   * @param separator - The separator.
   * @param width - The width asked for, in pixels.
   */
  private _setWidth(separator: HTMLElement, width: number): void {
    const compact = width < MIN_LIST_WIDTH;
    this.compact.set(compact);
    if (!compact) {
      const max = separator.parentElement!.offsetWidth - MIN_CODE_WIDTH;
      this.listWidth.set(Math.max(MIN_LIST_WIDTH, Math.min(width, max)));
    }
  }

  /**
   * Computes the value of `open`.
   *
   * @returns Whether the source files are shown.
   */
  private _computeOpen(): boolean {
    return this.toggled() ?? this.code();
  }

  /**
   * Loads the source files of an example and, unless another example was asked for in the meantime, shows them.
   *
   * @param name - The path of the example folder.
   */
  private async _load(name: string): Promise<void> {
    const files = await loadExampleFiles(name);
    if (!files.length) {
      console.error(`No files found in src/examples/${name}`);
    }

    if (this.name() === name) {
      this.files.set(files);
    }
  }

  /**
   * Computes the value of `current`.
   *
   * @returns The file being shown.
   */
  private _computeCurrent(): SourceFile {
    const files = this.files();
    return files.find(file => file.name === this.selected()) ?? files[0] ?? { name: '', lang: 'text', code: '' };
  }

  /**
   * Computes the value of `currentTab`.
   *
   * @returns The id of the tab of the file being shown, `null` until the files are loaded.
   */
  private _computeCurrentTab(): string | null {
    const index = this.files().indexOf(this.current());
    return index < 0 ? null : `tab-${index}`;
  }
}
