/**
 * Generates the content of `src/pwa.ts`: it registers the service worker of the build, and gives the updates of the application as a
 * signal the templates read.
 *
 * @returns The formatted TypeScript source string.
 */
export function pwaTs(): string {
  return `import { registerServiceWorker } from '@xaendar/pwa';
import { fromExternal } from '@xaendar/reactivity';

/**
 * The updates of the application: updates.apply() loads the page again with the new version.
 */
export const updates = registerServiceWorker();

/**
 * Whether a newer version than the one the page runs is ready.
 */
export const updateAvailable = fromExternal(updates.subscribe, () => updates.available);
`;
}
