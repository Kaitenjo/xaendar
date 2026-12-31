import { getTextDirection } from '@xaendar/common';
import type { IndexHtmlTransformContext, IndexHtmlTransformHook } from 'vite';
import { DEVTOOLS_MODULE_PATH } from '../../costants/devtools-module';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { findPathLocale } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { describeBaseMismatch } from '../../utils/page-base/page-base.utils';
import { createStartPreloads } from '../../utils/start-modules/start-modules.utils';
import { writeLocaleHtml } from '../../utils/locale-html/locale-html.utils';

/**
 * Vite plugin `transformIndexHtml` hook. With the `devtools` option the dev server makes each page load, before the
 * application, the module starting the devtools.
 *
 * The page of a build preloads the modules the application always loads as it starts (see `createStartPreloads`).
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
 * With the rendering on the server, it warns once of a page whose `<base href>` is not the `base` of Vite (see
 * `describeBaseMismatch`), in the build and in the dev server, which serves both and would tell nothing; never when the URLs
 * tell the locale, whose bases the build writes.
 *
 * @param state - The shared plugin state, whose `localeHtml` or `i18nRuntime` the `config` hook set from the option, and
 *   whose `startModules` the `buildEnd` hook set.
 * @returns The `transformIndexHtml` hook handler.
 */
export function createTransformIndexHtmlHook(state: Pick<XaendarPluginState, 'localeHtml' | 'i18nRuntime' | 'devtools' | 'startModules' | 'ssr' | 'base'>): IndexHtmlTransformHook {
  let checked = false;
  return function transformIndexHtml(this, html, context) {
    const page = writePageLocale(state, html, context);
    if (state.ssr && !checked && !state.i18nRuntime?.bases && context.path === '/index.html') {
      checked = true;
      const mismatch = describeBaseMismatch(page, state.base!);
      if (mismatch) {
        this.warn(mismatch);
      }
    }

    if (!context.server) {
      const { bundle, chunk } = context;
      const modules = chunk?.facadeModuleId ? state.startModules?.get(chunk.facadeModuleId) : undefined;
      return modules ? { html: page, tags: createStartPreloads(page, chunk!, bundle!, modules) } : page;
    }

    if (!state.devtools) {
      return page;
    }

    const src = context.server.config.base.replace(/\/$/, '') + DEVTOOLS_MODULE_PATH;
    // Before the application creates its signals and its components
    return { html: page, tags: [{ tag: 'script', attrs: { type: 'module', src }, injectTo: 'head-prepend' }] };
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
