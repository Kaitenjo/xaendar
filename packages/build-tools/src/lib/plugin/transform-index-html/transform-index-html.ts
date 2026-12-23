import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { writeLocaleHtml } from '../../utils/locale-html/locale-html.utils';

/**
 * Vite plugin `transformIndexHtml` hook, for a build in one locale (the `i18n` option): writes the `lang` and `dir` of the
 * `<html>` of the page and, below the root, its `<base href>` (see `writeLocaleHtml`), so that the browser, the server
 * rendering the page from it, `@xaendar/i18n` reading the `lang` and the router reading the base agree on the locale.
 * The dev server and the build both transform the `index.html`, and the dev server rendering on the server does too.
 *
 * @param state - The shared plugin state, whose `localeHtml` the `config` hook set from the option.
 * @returns The `transformIndexHtml` hook handler.
 */
export function createTransformIndexHtmlHook(state: Pick<XaendarPluginState, 'localeHtml'>): HookHandler<NonNullable<Plugin['transformIndexHtml']>> {
  return function transformIndexHtml(html) {
    return state.localeHtml ? writeLocaleHtml(html, state.localeHtml) : html;
  } as HookHandler<NonNullable<Plugin['transformIndexHtml']>>;
}
