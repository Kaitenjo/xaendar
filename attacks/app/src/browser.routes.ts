import { defineRoutes } from '@xaendar/router';

/**
 * The pages of the attacks in the browser.
 */
export const browserRoutes = defineRoutes([
  { path: 'holders', load: async () => (await import('./pages/holders-page.xd.component')).HoldersPage },
  { path: 'media', load: async () => (await import('./pages/media-page.xd.component')).MediaPage },
  { path: 'types', load: async () => (await import('./pages/types-page.xd.component')).TypesPage }
]);
