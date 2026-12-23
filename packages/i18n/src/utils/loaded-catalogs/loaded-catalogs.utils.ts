import type { CompiledCatalog } from '../../types/compiled-catalog.type';

/**
 * The catalogs loaded so far, by locale, written by `startI18n` and `setLocale` before the locale changes, and read by the
 * messages in the one of `locale()`.
 *
 * N.B. Deliberate: a plain map, no signal. A message reads the `locale` signal, which is set once its catalog is here, so
 * the texts and the formatters change together. Do not make it a second one.
 */
export const LOADED_CATALOGS = /* @__PURE__ */ new Map<string, CompiledCatalog>();
