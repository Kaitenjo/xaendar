import type { DevtoolsHook } from '@xaendar/core/devtools';
import { Agent } from '../../models/agent/agent.model';
import { Overlay } from '../../models/overlay/overlay.model';
import type { MismatchView } from '../../types/mismatch-view.type';
import type { Runtime } from '../../types/runtime.type';

/**
 * What the page gives the application: the runtime tells it what the devtools listen to, and the modules, as the dev
 * server makes them do, the signals they declare.
 */
export type DevtoolsGlobal = {
  /**
   * What the devtools listen to, read by `@xaendar/core` as it is evaluated.
   */
  readonly hook: DevtoolsHook;
  /**
   * Names the signals of a module.
   *
   * @param module - Its name.
   * @param variables - Its variables, by name.
   */
  readonly names: (module: string, variables: Readonly<Record<string, unknown>>) => void;
};

/**
 * The name of the global holding the {@link DevtoolsGlobal}.
 */
export const DEVTOOLS_GLOBAL = '__XAENDAR_DEVTOOLS__';

/**
 * The most differences of the hydration kept.
 */
const MAX_MISMATCHES = 200;

/**
 * How often, in milliseconds, a panel open since the page was loaded looks for the global `Signal`.
 */
const SIGNALS_DELAY = 20;

/**
 * Starts the devtools in the page: `xd start` calls it before the application, so that nothing of its hydration is
 * missed.
 *
 * N.B. Deliberate: the runtime of the application is loaded once a panel connects, not here: until then a page pays the
 * button, the names of its signals and the differences of its hydration. The agent, which reads the signals, waits for
 * the application to call `loadSignals()`: the devtools never do it, or an application forgetting the call would work in
 * development and fail once built.
 *
 * @param load - Loads the runtime: `@xaendar/core/devtools` and `@xaendar/di/devtools`, the copies of the application.
 * @param options - The options:
 *   - `panel` — the address of the panel.
 */
export function startDevtools(load: () => Promise<Runtime>, options: { readonly panel: string }): void {
  const page = globalThis as unknown as Record<typeof DEVTOOLS_GLOBAL, DevtoolsGlobal | undefined>;
  // The module of the dev server runs once per page, unless the page declares it twice
  if (page[DEVTOOLS_GLOBAL]) {
    return;
  }

  const mismatches = new Array<MismatchView>();
  const named = new Array<Parameters<DevtoolsGlobal['names']>>();
  const hook: DevtoolsHook = {
    mismatch: (host, detail) => {
      if (mismatches.length < MAX_MISMATCHES) {
        mismatches.push({ host, detail });
      }
    }
  };
  let agent: Agent | undefined;
  let starting: Promise<Agent> | undefined;
  // What comes while the runtime loads waits for it, in its order
  const withAgent = (callback: (agent: Agent) => void): void => {
    starting ??= waitForSignals().then(load).then(runtime => {
      agent = new Agent(runtime, overlay, hook, mismatches);
      named.splice(0).forEach(([module, variables]) => agent!.nameModule(module, variables));
      return agent;
    });
    void starting.then(callback);
  };
  const overlay = new Overlay(options.panel, {
    receive: message => withAgent(agent => agent.receive(message)),
    select: element => withAgent(agent => agent.select(element))
  });
  page[DEVTOOLS_GLOBAL] = { hook, names: (module, variables) => agent ? agent.nameModule(module, variables) : void named.push([module, variables]) };
  overlay.start();
}

/**
 * Waits for the application to install the global `Signal`, which an element with `id="Signal"` is not.
 */
async function waitForSignals(): Promise<void> {
  while (!Object.hasOwn(globalThis, 'Signal')) {
    await new Promise(resolve => setTimeout(resolve, SIGNALS_DELAY));
  }
}
