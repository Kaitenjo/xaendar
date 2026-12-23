import { getTextDirection } from '@xaendar/common';
import type { HookHandler, Plugin } from 'vite';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { findPathLocale } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { writeLocaleHtml } from '../../utils/locale-html/locale-html.utils';

/**
 * Vite plugin `transformIndexHtml` hook, for a build in one locale (the `i18n` option): writes the `lang` and `dir` of the
 * `<html>` of the page and, below the root, its `<base href>` (see `writeLocaleHtml`), so that the browser, the server
 * rendering the page from it, `@xaendar/i18n` reading the `lang` and the router reading the base agree on the locale.
 * The dev server and the build both transform the `index.html`, and the dev server rendering on the server does too.
 *
 * In a build holding every locale, the page is the one of the source locale when the URLs do not tell the locale; when they
 * do, the dev server writes the locale of the path asked for, with its base, and the build leaves the page to the
 * `generateBundle` hook, which writes one per locale.
 *
 * @param state - The shared plugin state, whose `localeHtml` or `i18nRuntime` the `config` hook set from the option.
 * @returns The `transformIndexHtml` hook handler.
 */
export function createTransformIndexHtmlHook(state: Pick<XaendarPluginState, 'localeHtml' | 'i18nRuntime'>): HookHandler<NonNullable<Plugin['transformIndexHtml']>> {
  return function transformIndexHtml(html, context) {
    const { i18nRuntime } = state;
    if (i18nRuntime) {
      const { bases, sourceLocale } = i18nRuntime;
      const locale = bases ? findPathLocale(bases, context.originalUrl ?? context.path) : sourceLocale;
      return locale === undefined ? html : writeLocaleHtml(html, { lang: locale, dir: getTextDirection(locale), base: bases?.[locale] });
    }

    return state.localeHtml ? writeLocaleHtml(html, state.localeHtml) : html;
  } as HookHandler<NonNullable<Plugin['transformIndexHtml']>>;
}
