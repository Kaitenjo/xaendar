import { Agent } from '../../models/agent/agent.model';
import { Overlay } from '../../models/overlay/overlay.model';
import type { CoreRuntime, DiRuntime } from '../../types/runtime.type';

/**
 * What the page gives the modules of the application, which the dev server makes tell the signals they declare.
 */
export type DevtoolsGlobal = {
  /**
   * Names the signals of a module.
   *
   * @param module - Its path.
   * @param variables - Its variables, by name.
   */
  readonly names: (module: string, variables: Readonly<Record<string, unknown>>) => void;
};

/**
 * The name of the global holding the {@link DevtoolsGlobal}.
 */
export const DEVTOOLS_GLOBAL = '__XAENDAR_DEVTOOLS__';

/**
 * Starts the devtools in the page: `xd start` calls it before the application, whose own runtime it is given, so that
 * they read the signals and the components the application creates.
 *
 * @param core - `@xaendar/core/devtools` of the application.
 * @param di - `@xaendar/di/devtools` of the application, `undefined` without `@xaendar/di`.
 * @param options - The options:
 *   - `panel` — the address of the panel.
 */
export function startDevtools(core: CoreRuntime, di: DiRuntime | undefined, options: { readonly panel: string }): void {
  const page = globalThis as unknown as Record<typeof DEVTOOLS_GLOBAL, DevtoolsGlobal | undefined>;
  // The module of the dev server runs once per page, unless the page declares it twice
  if (page[DEVTOOLS_GLOBAL]) {
    return;
  }

  const overlay: Overlay = new Overlay(options.panel, () => agent);
  const agent: Agent = new Agent(core, di, overlay);
  page[DEVTOOLS_GLOBAL] = { names: (module, variables) => agent.nameModule(module, variables) };
  overlay.start();
}
