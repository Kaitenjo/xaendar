/**
 * What the devtools of Xaendar read the injectors with: not a public API, it changes with `@xaendar/devtools` without
 * notice.
 */
export type { InspectedProvider } from '../types/inspected-provider.type';
export type { ProviderLevel } from '../types/provider-level.type';
export { inspectProviders } from '../utils/injector/injector.utils';
