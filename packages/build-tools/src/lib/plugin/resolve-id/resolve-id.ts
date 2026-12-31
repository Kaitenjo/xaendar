import type { HookHandler, Plugin } from 'vite';
import { DEVTOOLS_MODULE, DEVTOOLS_PACKAGE, RESOLVED_DEVTOOLS_MODULE } from '../../costants/devtools-module';
import { CATALOG_MODULE_PREFIX, I18N_MODULE } from '../../costants/i18n-module';
import { RELOAD_MODULE, RESOLVED_RELOAD_MODULE } from '../../costants/reload-module';
import { STYLE_MODULE_PREFIX } from '../../costants/style-module-prefix';
import { TEMPLATE_MODULE_PREFIX } from '../../costants/template-module-prefix';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { parseTemplateModuleId } from '../plugin-utils/plugin.utils';

/**
 * Resolves the import specifiers of compiled template and style modules (injected in
 * component files by the `transform` hook) to virtual module ids, loaded by the `load` hook.
 *
 * Every `import` must be resolved to a module id before Vite can load it. Since the
 * specifier points to no file nor package, without this hook Vite would fail with
 * "Failed to resolve import". The returned id is prefixed with a null byte, the
 * Rollup/Vite convention marking a virtual module, so that no other plugin (nor
 * Vite itself) tries to read it from disk.
 *
 * What a template module imports (the runtime helpers, the symbols of the template) is resolved from the template, as
 * from a file next to it: a virtual module has no directory, and the package a template imports from is installed
 * where the template lives, e.g. in a package of a monorepo.
 *
 * `virtual:xaendar-i18n`, the locales of an application holding them all, is resolved in the project of one: importing it in
 * another is an error telling how to be one.
 *
 * @example
 * // foo.xd.component.ts, after the `transform` hook
 * import { render as __Foo_render } from 'virtual:xaendar-template:/src/foo/foo.xd.component.html?signals=count&chunk=/foo.xd.component.js';
 *
 * // The hook is invoked with that specifier and returns
 * '\0virtual:xaendar-template:/src/foo/foo.xd.component.html?signals=count&chunk=/foo.xd.component.js'
 *
 * // which is then passed to the `load` hook, compiling the template into
 * // `export { render }`. A `bar.xd.component.ts` using the same template and
 * // signals imports the same specifier: it resolves to the same id, so Vite
 * // loads (and compiles) the module only once.
 *
 * @example
 * // Style modules are resolved the same way, and shared by every component using the same style file
 * import { sheet as __Foo_sheet } from 'virtual:xaendar-style?path=/src/foo/foo.css&lang.js';
 * // resolved to '\0virtual:xaendar-style?path=/src/foo/foo.css&lang.js'
 *
 * @example
 * // A template module importing a package: resolved by the other plugins as imported by /src/foo/foo.xd.component.html
 * import { formatPrice as __import_formatPrice } from '@acme/format';
 *
 * @example
 * // Any other specifier is left to the other plugins
 * import { CustomElement } from '@xaendar/core'; // → null
 *
 * @param state - The shared plugin state, with the locales of the application and the root of Vite.
 * @returns The `resolveId` hook handler.
 */
export function createResolveIdHook(state: Pick<XaendarPluginState, 'i18nRuntime' | 'root'>): NonNullable<HookHandler<Plugin['resolveId']>> {
  return function resolveId(source, importer) {
    if (source.startsWith(TEMPLATE_MODULE_PREFIX) || source.startsWith(STYLE_MODULE_PREFIX) || source === RELOAD_MODULE || source === RESOLVED_RELOAD_MODULE) {
      return source.startsWith('\0') ? source : `\0${source}`;
    }

    if (source === DEVTOOLS_MODULE || source === RESOLVED_DEVTOOLS_MODULE) {
      return RESOLVED_DEVTOOLS_MODULE;
    }

    // A dependency of this package, which the project may not reach by its name
    if (source === DEVTOOLS_PACKAGE && importer === RESOLVED_DEVTOOLS_MODULE) {
      return this.resolve(source, import.meta.filename, { skipSelf: true });
    }

    if (source === I18N_MODULE || source.startsWith(CATALOG_MODULE_PREFIX)) {
      return state.i18nRuntime
        ? `\0${source}`
        : this.error(`${I18N_MODULE}, which ${importer ?? 'the application'} imports, holds the languages of a project speaking them all in one build: write "mode": "runtime" in the i18n section of its xaendar.json`);
    }

    const template = importer && parseTemplateModuleId(importer);
    return template ? this.resolve(source, resolvePosixPath(state.root, template.templatePath), { skipSelf: true }) : null;
  };
}
