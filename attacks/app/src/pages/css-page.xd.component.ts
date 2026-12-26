import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * The pieces the fragments are made of.
 */
const TOKENS = [
  'a', 'color', '--x', ':', ':', ';', ' ', '{', '}', '(', ')', '[', ']', '"', "'", '\\', '\n', '/*', '*/', 'url(', 'u\\72l(', '!important', '!',
  '@media', '@', '#', '<!--', '-->', '</style>', '<', '/', 'red', 'é', '\0', '\f', '\r', 'src(', '5', '%', '&', '.b', '*', '\\a ', '\\7d', '\u2028',
  ',', '|', '~', 'u+', '?', '-', 'e3', '\\\n'
];

/**
 * Writes random fragments of CSS in the styles of the elements.
 */
@WebComponent({
  selector: 'css-page',
  templateUrl: './css-page.xd.component.html'
})
export class CssPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The fragments, the same in the browser and on the server for the same seed.
   */
  public readonly values = computed(() => {
    let state = Number(this.router.query()['seed'] ?? 1);
    // mulberry32
    const next = (limit: number): number => {
      state = state + 0x6D2B79F5 | 0;
      let mixed = Math.imul(state ^ state >>> 15, 1 | state);
      mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
      return ((mixed ^ mixed >>> 14) >>> 0) % limit;
    };
    return Array.from({ length: 1000 }, () => {
      const text = Array.from({ length: 1 + next(14) }, () => TOKENS[next(TOKENS.length)]).join('');
      return `${['--x:', 'color:', ''][next(3)]}${text}`;
    });
  });
}
