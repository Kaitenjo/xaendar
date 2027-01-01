import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `counter.ts`, shown by the page signals/standalone.
 */
export const COUNTER: SourceFile = {
  name: 'counter.ts',
  lang: 'ts',
  code: `import { computed, effect, signal } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';

// Once, before the first signal is created
loadSignals();

const count = signal(0);
const double = computed(() => count() * 2);
const output = document.querySelector('output')!;
const button = document.querySelector('button')!;

// Runs at once, then again whenever a signal it read changes
const stop = effect(() => {
  output.textContent = \`\${count()} × 2 = \${double()}\`;
});

button.addEventListener('click', () => count.update(value => value + 1));

// When the page no longer needs it: stop();`
};

/**
 * The snippet `user-card.ts`, shown by the page signals/standalone.
 */
export const USER_CARD: SourceFile = {
  name: 'user-card.ts',
  lang: 'ts',
  code: `import { effect, resource, signal } from '@xaendar/reactivity';

/**
 * A custom element written by hand, without \`@xaendar/core\`, showing the name of a user.
 */
export class UserCardElement extends HTMLElement {
  /**
   * The user to show.
   */
  public readonly userId = signal(1);
  /**
   * What stops the effects of the element, one function each.
   */
  private _stops: Array<() => void> = [];

  /**
   * Loads the user and shows it, while the element is in the page.
   */
  public connectedCallback(): void {
    const user = resource(() => this.userId(), async ({ params, abortSignal }) => {
      const response = await fetch(\`/api/users/\${params}\`, { signal: abortSignal });
      return await response.json() as { name: string };
    }, { owner: null });
    this._stops = [
      effect(() => { this.textContent = user()?.name ?? 'Loading…'; }),
      // With no owner the resource lives until it is disposed
      () => user[Symbol.dispose]()
    ];
  }

  /**
   * Stops what the element started: a request in progress is aborted.
   */
  public disconnectedCallback(): void {
    this._stops.splice(0).forEach(stop => stop());
  }
}`
};
