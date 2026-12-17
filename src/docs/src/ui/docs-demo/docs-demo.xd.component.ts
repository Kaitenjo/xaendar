import { CustomElement, Property, WebComponent } from '@xaendar/core';
import type { InputSignal } from '@xaendar/core/signals';
import { computed, signal, untracked } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import type { SourceFile } from '../../core/sources/source-files.utils';
import { loadDemoFiles } from '../../core/sources/sources';

/**
 * A demo application, running in an iframe, next to its source files.
 *
 * The application is a standalone project in `src/docs/demos`, written in another framework and built with its
 * own toolchain into `public/demos`: the code shown in the tabs is the code of the application that runs above
 * them. The frame is loaded only when the reader scrolls to it, and takes the height of its content. The files are
 * tabs, a single stop of the Tab key: the left and right arrows move among them, and the tab focused shows its file.
 *
 * @example
 * <docs-demo name="react" heading="A React application" />
 */
@WebComponent({
  selector: 'docs-demo',
  styleUrl: './docs-demo.xd.component.css',
  templateUrl: './docs-demo.xd.component.html'
})
export class DocsDemoComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The name of the application, i.e. its folder under `src/docs/demos`.
   */
  @Property.required()
  public accessor name!: InputSignal<string>;
  /**
   * The title of the demo.
   */
  @Property('')
  public accessor heading!: InputSignal<string>;
  /**
   * Whether the source files are shown.
   */
  public readonly open = signal(false);
  /**
   * The name of the file chosen by the reader, the first file by default.
   */
  public readonly selected = signal('');
  /**
   * The source files of the application, empty until they are loaded.
   */
  public readonly files = signal<SourceFile[]>([]);
  /**
   * The page of the application, relative to the documentation site.
   */
  public readonly src = computed(() => this._computeSrc());
  /**
   * The file being shown.
   */
  public readonly current = computed(() => this._computeCurrent());
  /**
   * The id of the tab of the file being shown, which names the panel showing it: `null` until the files are loaded.
   */
  public readonly currentTab = computed(() => this._computeCurrentTab());
  /**
   * Follows the size of the page in the frame, to keep the frame as tall as its content.
   */
  private _observer?: ResizeObserver;

  /**
   * Loads the source files the first time they are shown, and again if the application changes: they are
   * fetched only when the reader asks for them.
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
    this.open.set(!this.open());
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
   * Computes the value of `src`.
   *
   * The file is named: asking for the folder would land on the fallback of the dev server, which answers every
   * request for a page it does not have with the `index.html` of the documentation, and the frame would show
   * the documentation itself.
   *
   * @returns The page of the application, from the root of the site: a page at any path finds it.
   */
  private _computeSrc(): string {
    return `/demos/${this.name()}/index.html`;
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

  /**
   * Loads the source files of an application and, unless another one was asked for in the meantime, shows them.
   *
   * @param name - The name of the application.
   */
  private async _load(name: string): Promise<void> {
    const files = await loadDemoFiles(name);
    if (!files?.length) {
      console.error(`No files found in src/docs/demos/${name}`);
      return;
    }

    if (this.name() === name) {
      this.files.set(files);
    }
  }

  /**
   * Gives the frame the height of its content, and follows it when the page reflows.
   *
   * @param frame - The frame the application runs in.
   */
  public fit(frame: HTMLIFrameElement): void {
    const body = frame.contentDocument?.body;
    if (!body) {
      return;
    }

    const resize = () => frame.style.height = `${body.scrollHeight}px`;
    resize();
    this._observer?.disconnect();
    this._observer = new ResizeObserver(resize);
    this._observer.observe(body);
  }

  /**
   * Stops following the size of the page in the frame.
   */
  public onDestroy(): void {
    this._observer?.disconnect();
  }
}
