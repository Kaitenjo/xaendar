/**
 * The id of the module of Vite every `import()` of a build goes through: it first adds the links preloading the files the
 * module needs, and tells the page of an `import()` that failed with the event `vite:preloadError`.
 */
export const PRELOAD_HELPER_MODULE = '\0vite/preload-helper.js';

/**
 * What a build adds to {@link PRELOAD_HELPER_MODULE}: it asks again, past the cache, for a module whose preload failed.
 * WebKit keeps the failure of a `<link rel="modulepreload">` in memory and gives it to every later `import` of the module,
 * without a request, reloads of the page included, until the tab is closed: a second without network would leave out a part
 * of the application, or all of it. The answer of the `fetch` takes its place, for the next load of the page.
 *
 * The events of the links do not bubble: they are heard while they are captured. The links written in the page (without the
 * `as` Vite gives its own) may have failed before this module runs, and nothing tells which did: all of them are asked again,
 * once, when an `import()` fails.
 */
export const PRELOAD_RETRY_CODE = `
const askAgain = ({ href }) => fetch(href, { cache: 'reload' }).catch(() => {});
addEventListener('error', ({ target }) => { target.rel === 'modulepreload' && askAgain(target); }, true);
addEventListener('vite:preloadError', () => document.querySelectorAll('link[rel="modulepreload"]:not([as])').forEach(askAgain), { once: true });
`;
