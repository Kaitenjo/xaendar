/**
 * The module the pages of the dev server load first, making them load again when the server asks for it.
 */
export const RELOAD_MODULE = 'virtual:xaendar-reload';

/**
 * The resolved id of {@link RELOAD_MODULE}.
 */
export const RESOLVED_RELOAD_MODULE = `\0${RELOAD_MODULE}`;

/**
 * The path the dev server serves {@link RELOAD_MODULE} at, below its base: the one Vite gives a virtual module, whose null
 * byte no URL holds.
 */
export const RELOAD_MODULE_PATH = `/@id/__x00__${RELOAD_MODULE}`;

/**
 * The code of {@link RELOAD_MODULE}. The router takes a reload the page asks for as a navigation, showing the route again with
 * the modules of before, so its listener is not called for the one the dev server announces (a module changed that cannot be
 * replaced, a dependency bundled late), nor for the ones announcing nothing: the one Vite makes once the server, whose
 * connection was lost, answers again (it restarted), without which the page would follow no change any more, and the one the
 * first update makes while the page shows the overlay of an error. This one is registered first: the page loads the module
 * before the application.
 *
 * N.B. The reload is told as the update comes, for good: WebKit dispatches its `navigate` event later, after a timer.
 */
export const RELOAD_MODULE_CODE = `let reloading = false;
let updated = false;
import.meta.hot?.on('vite:beforeFullReload', () => { reloading = true; });
import.meta.hot?.on('vite:beforeUpdate', () => {
  reloading ||= !updated && !!document.querySelector('vite-error-overlay');
  updated = true;
});
import.meta.hot?.on('vite:ws:disconnect', () => { reloading = true; });
globalThis.navigation?.addEventListener('navigate', event => {
  if (reloading && event.navigationType === 'reload') {
    event.stopImmediatePropagation();
  }
});
`;
