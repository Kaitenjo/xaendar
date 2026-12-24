import { getTextDirection } from '@xaendar/common';
import type { HookHandler, Plugin } from 'vite';
import { RESOLVED_CATALOG_MODULE_PREFIX } from '../../costants/i18n-module';
import { registerClientModules } from '../../registry/client-module-registry/client-module-registry';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { writeLocaleHtml } from '../../utils/locale-html/locale-html.utils';

/**
 * Vite plugin `generateBundle` hook, for the build of the browser. With the rendering on the server, it keeps the files each
 * module needs for the build of the server following it, whose pages preload them (see `registerClientModules`).
 *
 * In a build holding every locale whose URLs tell the one of a page, it writes each page of
 * the build of the browser (`index.html`) once per locale, into its folder (`it/index.html`), in place of the one Vite
 * writes, with its `lang`, its `dir`, its `<base href>` and the preload of its catalog, none for the source locale, whose
 * texts are in the code. The scripts, the styles and the other files of the build are shared, at the root.
 *
 * It runs after the other plugins (`order: 'post'`), once Vite wrote the page with its scripts.
 *
 * @param state - The shared plugin state, with the locales and their bases.
 * @returns The `generateBundle` hook handler.
 */
export function createGenerateBundleHook(state: Pick<XaendarPluginState, 'i18nRuntime' | 'ssr'>): HookHandler<NonNullable<Plugin['generateBundle']>> {
  return function generateBundle(this, _options, bundle) {
    const { base, consumer } = this.environment.config;
    if (state.ssr && consumer === 'client') {
      registerClientModules(bundle, base);
    }

    const { bases, catalogs } = state.i18nRuntime ?? {};
    if (!bases || !catalogs) {
      return;
    }

    const files = Object.values(bundle);
    const chunks = new Map<string, string>();
    for (const locale of catalogs.keys()) {
      const chunk = files.find(file => file.type === 'chunk' && file.moduleIds.includes(RESOLVED_CATALOG_MODULE_PREFIX + locale));
      if (chunk) {
        chunks.set(locale, chunk.fileName);
      }
    }

    for (const file of files) {
      if (file.type === 'asset' && file.fileName.endsWith('.html')) {
        for (const [locale, localeBase] of Object.entries(bases)) {
          const chunk = chunks.get(locale);
          const preload = chunk === undefined ? undefined : base + chunk;
          this.emitFile({ type: 'asset', fileName: `${locale}/${file.fileName}`, source: writeLocaleHtml(String(file.source), { lang: locale, dir: getTextDirection(locale), base: localeBase, preload }) });
        }

        delete bundle[file.fileName];
      }
    }
  } as HookHandler<NonNullable<Plugin['generateBundle']>>;
}
