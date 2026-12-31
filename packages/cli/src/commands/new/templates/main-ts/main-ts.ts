/**
 * Generates the content of the project entry point `src/main.ts`.
 *
 * It installs the Signal polyfill, then loads `bootstrap.ts` on demand: the root component of
 * `index.html`, created as soon as its class is defined, and the modules creating a signal as they are evaluated, a store
 * or `@xaendar/i18n`, need the polyfill, so they must not be imported statically.
 *
 * @returns The formatted TypeScript source string.
 */
export function mainTs(): string {
  return `import { loadSignals } from '@xaendar/signals';

loadSignals();
await import('./bootstrap');`;
}
