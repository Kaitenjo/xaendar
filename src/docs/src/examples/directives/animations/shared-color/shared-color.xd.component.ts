import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * A palette whose color grows into its detail, and shrinks back into its place, with a view transition of the browser.
 */
@WebComponent({
  selector: 'ex-shared-color',
  styleUrl: './shared-color.css',
  templateUrl: './shared-color.xd.component.html'
})
export class SharedColorComponent extends CustomElement {
  /**
   * The colors.
   */
  public readonly colors: readonly string[] = ['tomato', 'orchid', 'seagreen', 'steelblue'];
  /**
   * The color opened, `null` while the palette is shown.
   */
  public readonly opened = signal<string | null>(null);

  /**
   * Opens a color, or goes back to the palette, animating the change where the browser has view transitions.
   *
   * @param color - The color, `null` for the palette.
   */
  public open(color: string | null): void {
    const change = (): void => this.opened.set(color);
    typeof document.startViewTransition === 'function' ? document.startViewTransition(change) : change();
  }
}
