import { getTextDirection } from '@xaendar/common';
import { isAbsolute, relative } from 'node:path';
import type { HtmlTagDescriptor, IndexHtmlTransformContext, IndexHtmlTransformHook } from 'vite';
import { DEVTOOLS_MODULE_PATH } from '../../costants/devtools-module';
import { RELOAD_MODULE_PATH } from '../../costants/reload-module';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { findPathLocale } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { writeLocaleHtml } from '../../utils/locale-html/locale-html.utils';
import { toPosixPath } from '../../utils/path/path.utils';

/**
 * Vite plugin `transformIndexHtml` hook. The dev server makes each page load, before the application, the module that lets it
 * load the page again (see `RELOAD_MODULE_CODE`), then, with the `devtools` option, the one starting the devtools.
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
 * It links the stylesheets of the design tokens (`tokens`) at the start of the `<head>`. It runs before Vite reads the page
 * (`order: 'pre'`), which then bundles the stylesheets, or serves them, and writes every URL below its base.
 *
 * @param state - The shared plugin state, whose `localeHtml` or `i18nRuntime` and `tokenFiles` the `config` hook set from the options.
 * @returns The `transformIndexHtml` hook handler.
 */
export function createTransformIndexHtmlHook(state: Pick<XaendarPluginState, 'localeHtml' | 'i18nRuntime' | 'devtools' | 'root' | 'tokenFiles'>): IndexHtmlTransformHook {
  return function transformIndexHtml(html, context) {
    const page = writePageLocale(state, html, context);
    const tags = new Array<HtmlTagDescriptor>();
    if (context.server) {
      // The devtools start before the application creates its signals and its components
      const modules = state.devtools ? [RELOAD_MODULE_PATH, DEVTOOLS_MODULE_PATH] : [RELOAD_MODULE_PATH];
      tags.push(...modules.map((src): HtmlTagDescriptor => ({ tag: 'script', attrs: { type: 'module', src }, injectTo: 'head-prepend' })));
    }

    if (state.tokenFiles) {
      tags.push(...state.tokenFiles.map((file): HtmlTagDescriptor => ({ tag: 'link', attrs: { rel: 'stylesheet', href: toPageUrl(file, state.root, !!context.server) }, injectTo: 'head-prepend' })));
    }

    return tags.length ? { html: page, tags } : page;
  };
}

/**
 * Gives the URL a page of the sources names a file by: its path below the root of Vite, else, for a file out of it (a
 * package installed by the workspace), its absolute path, which the dev server serves below `/@fs/`.
 *
 * @param file - The path of the file.
 * @param root - The root of Vite.
 * @param served - Whether the dev server serves the page.
 * @returns The URL, before the base of the application.
 */
function toPageUrl(file: string, root: string, served: boolean): string {
  const path = toPosixPath(relative(root, file));
  if (!path.startsWith('../') && !isAbsolute(path)) {
    return `/${path}`;
  }

  return served ? `/@fs/${file.replace(/^\//, '')}` : file;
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
