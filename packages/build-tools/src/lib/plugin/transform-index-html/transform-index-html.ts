import { getTextDirection } from '@xaendar/common';
import type { IndexHtmlTransformContext, IndexHtmlTransformHook } from 'vite';
import { RELOAD_MODULE_PATH } from '../../costants/reload-module';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { findPathLocale } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { writeLocaleHtml } from '../../utils/locale-html/locale-html.utils';

/**
 * Vite plugin `transformIndexHtml` hook. The dev server makes each page load, before the application, the module that lets it
 * load the page again (see `RELOAD_MODULE_CODE`).
 *
 * For a build in one locale (the `i18n` option) it writes the `lang` and `dir` of the `<html>` of the page and, below the
 * root, its `<base href>` (see `writeLocaleHtml`), so that the browser, the server rendering the page from it,
 * `@xaendar/i18n` reading the `lang` and the router reading the base agree on the locale. The dev server and the build both
 * transform the `index.html`, and the dev server rendering on the server does too.
 *
 * In a build holding every locale, the page is the one of the source locale when the URLs do not tell the locale; when they
 * do, the dev server writes the locale of the path asked for, with its base, and the build leaves the page to the
 * `generateBundle` hook, which writes one per locale.
 *
 * @param state - The shared plugin state, whose `localeHtml` or `i18nRuntime` the `config` hook set from the option.
 * @returns The `transformIndexHtml` hook handler.
 */
export function createTransformIndexHtmlHook(state: Pick<XaendarPluginState, 'localeHtml' | 'i18nRuntime'>): IndexHtmlTransformHook {
  return function transformIndexHtml(html, context) {
    const page = writePageLocale(state, html, context);
    return context.server
      ? { html: page, tags: [{ tag: 'script', attrs: { type: 'module', src: context.server.config.base.replace(/\/$/, '') + RELOAD_MODULE_PATH }, injectTo: 'head-prepend' }] }
      : page;
  };
}

/**
 * Writes the locale of a page.
 *
 * @param state - The shared plugin state.
 * @param html - The HTML of the page.
 * @param context - The page transformed.
 * @returns The HTML, as it is without a locale.
 */
function writePageLocale({ i18nRuntime, localeHtml }: Pick<XaendarPluginState, 'localeHtml' | 'i18nRuntime'>, html: string, { originalUrl, path }: IndexHtmlTransformContext): string {
  if (i18nRuntime) {
    const { bases, sourceLocale } = i18nRuntime;
    const locale = bases ? findPathLocale(bases, originalUrl ?? path) : sourceLocale;
    return locale === undefined ? html : writeLocaleHtml(html, { lang: locale, dir: getTextDirection(locale), base: bases?.[locale] });
  }

  return localeHtml ? writeLocaleHtml(html, localeHtml) : html;
}
