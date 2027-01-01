import type { Effect } from '../../types/effect.type';
import { effectSource } from '../effect-source/effect-source.util';

/**
 * An effect created in the run of another one.
 */
type CreatedEffect = {
  /**
   * The effect.
   */
  readonly effect: Effect;
  /**
   * The component or the directive whose `effect` created it, `undefined` for the standalone `effect()`.
   */
  readonly owner: object | undefined;
  /**
   * The source of its function, the same for the ones a line of code creates.
   */
  readonly source: string;
  /**
   * The number of the run that created it.
   */
  readonly run: number;
};

/**
 * What the runs of an effect created.
 */
type OuterEffect = {
  /**
   * The number of the run going on, or of the last one.
   */
  run: number;
  /**
   * The effects created, the ones no longer watched left out at the end of each run: `undefined` once the warning was given.
   */
  created: CreatedEffect[] | undefined;
};

/**
 * The effects whose runs created others, held weakly: one disposed goes with the list of the ones it created. Filled only in
 * development.
 */
const OUTER_EFFECTS = /* @__PURE__ */ new WeakMap<Effect, OuterEffect>();

/**
 * Records an effect created in the run of another one.
 *
 * @param outer - The effect running.
 * @param effect - The effect created.
 * @param owner - The component or the directive whose `effect` created it, `undefined` for the standalone one.
 */
export function recordNestedEffect(outer: Effect, effect: Effect, owner: object | undefined): void {
  let record = OUTER_EFFECTS.get(outer);
  if (!record) {
    record = { run: 0, created: [] };
    OUTER_EFFECTS.set(outer, record);
  }

  record.created?.push({ effect, owner, source: effectSource(effect), run: record.run });
}

/**
 * Ends the run of an effect: warns, once per effect, when two runs of it left watching an effect of the same owner and with the
 * same function, as an effect created in another one does, each run adding one that nothing stops.
 *
 * N.B. Deliberate: what the runs leave is looked at, never the creation of an effect in another one alone, which is right
 * when the next run stops it, or when it is created once, as by a service injected first there. The owners tell apart the
 * effects of a component each run creates and shows, which are the ones of that component, and the functions the ones of the
 * services that the components shown by an outlet inject first, each created once.
 *
 * @param outer - The effect.
 */
export function checkNestedEffects(outer: Effect): void {
  const record = OUTER_EFFECTS.get(outer);
  if (!record?.created) {
    return;
  }

  // Disposed, or suspended with its component, an effect is not watched
  record.created = record.created.filter(({ effect }) => Signal.subtle.hasSinks(effect));
  record.run++;
  const runs = new Map<object | undefined, Map<string, number>>();
  for (const { owner, source, run } of record.created) {
    const ownerRuns = runs.get(owner) ?? new Map<string, number>();
    if ((ownerRuns.get(source) ?? run) !== run) {
      record.created = undefined;
      console.warn(`Xaendar: each run of this effect creates another effect, and the ones of its earlier runs still run. Read the signals in one effect, or create the inner one in a watch() and give what stops it to onCleanup.\n${effectSource(outer)}`);
      return;
    }

    runs.set(owner, ownerRuns.set(source, run));
  }
}
