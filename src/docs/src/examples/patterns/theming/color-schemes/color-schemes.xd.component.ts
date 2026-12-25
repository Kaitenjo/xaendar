import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * Tokens written once with `light-dark()`, whose colors follow the `color-scheme` of each part of the page.
 */
@WebComponent({
  selector: 'ex-color-schemes',
  styleUrl: './color-schemes.css',
  templateUrl: './color-schemes.xd.component.html'
})
export class ColorSchemesComponent extends CustomElement {
  /**
   * The schemes of the page, in the words of CSS: `light dark` follows the system.
   */
  public readonly scheme = signal('light dark');

  /**
   * Picks the schemes.
   *
   * @param event - The change event of the select.
   */
  public pickScheme(event: Event): void {
    this.scheme.set((event.target as HTMLSelectElement).value);
  }
}
