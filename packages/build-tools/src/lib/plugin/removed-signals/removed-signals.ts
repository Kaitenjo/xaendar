import type { HookHandler, Plugin } from 'vite';

/**
 * The `resolveId` hook of `@xaendar/core/signals` alone, which `@xaendar/core` does not have: an error telling where its
 * exports are. It runs before the resolution of Vite, which would only say that the `package.json` of `@xaendar/core` does
 * not export the module.
 *
 * @returns The `resolveId` hook handler.
 */
export function createRemovedSignalsHook(): NonNullable<HookHandler<Plugin['resolveId']>> {
  return function resolveId(source, importer) {
    return this.error(`${source}, which ${importer ?? 'the application'} imports, does not exist: import signal, computed, effect and the other functions and types of the signals from @xaendar/reactivity (npm install @xaendar/reactivity), and the types of the inputs, models and queries (InputSignal, ModelSignal, QuerySignal) from @xaendar/core`);
  };
}
