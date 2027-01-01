/**
 * The fields of an effect, private to its class (see `defineEffectClass`), its source is read from.
 */
type EffectFields = {
  /**
   * The callback.
   */
  readonly _callback: unknown;
  /**
   * The hooks: the node of the resource for the effect a `resource` runs as, the ones holding the callback of the
   * application for the one of a `watch`.
   */
  readonly _options: { readonly params?: unknown, readonly callback?: unknown } | undefined;
  /**
   * The first argument of the callback: `undefined` but for the bindings of a template.
   */
  readonly _first: unknown;
};

/**
 * The longest source shown, in characters.
 */
const SOURCE_LENGTH = 200;

/**
 * Tells whether an effect is one of the runtime of the templates, a binding or a block, and not one the application creates
 * with `effect()`, `watch()` or `resource()`.
 *
 * @param effect - The effect.
 * @returns `true` when it is.
 */
export function isTemplateEffect(effect: object): boolean {
  return (effect as EffectFields)._first !== undefined;
}

/**
 * Gives the source of the function the application wrote an effect with, on a line, for the messages of development: the
 * effects have no name.
 *
 * @param effect - The effect.
 * @returns The source, cut when it is long.
 */
export function effectSource(effect: object): string {
  if (isTemplateEffect(effect)) {
    return 'a binding of a template';
  }

  const { _callback: callback, _options: options } = effect as EffectFields;
  const source = String(options?.callback ?? options?.params ?? callback).replace(/\s+/g, ' ');
  return source.length > SOURCE_LENGTH ? `${source.slice(0, SOURCE_LENGTH)}…` : source;
}
