import type { CustomElement } from '../../models/custom-element/custom-element';
import type { HostDirectives } from '../../types/web-component/host-directives.type';
import type { ResolvedHostDirectives } from '../../types/web-component/resolved-host-directives.type';

/**
 * What applies the host directives to the components: the functions of `utils/host-directives` and
 * `utils/host-callbacks`, which `CustomDirective` installs (see {@link _installHostDirectives}).
 */
export type HostDirectiveHooks = {
  /**
   * Resolves the host directives of a component class, the ones of its ancestors first (see `_resolveHostDirectives`).
   */
  readonly resolve: (klass: object) => ResolvedHostDirectives,
  /**
   * Creates the host directives of a component (see `_createHostDirectives`).
   */
  readonly create: (element: CustomElement) => HostDirectives,
  /**
   * Checks once per class that the fields of a component are named apart from the inputs its host directives expose (see
   * `_checkExposedFields`).
   */
  readonly checkFields: (element: CustomElement) => void,
  /**
   * Gives a component class the native form callbacks of its host directives (see `_applyHostCallbacks`).
   */
  readonly applyCallbacks: (klass: object, resolved: ResolvedHostDirectives) => boolean
};

/**
 * Shared empty array whose iterators the methods of {@link NO_HOST_DIRECTIVE_MAP} return.
 */
const NO_ENTRIES = /* @__PURE__ */ new Array<unknown>();

/**
 * The `hostDirectives` of the components without host directives: one object for all of them instead of an empty map
 * each.
 */
export const NO_HOST_DIRECTIVE_MAP = {
  forEach(_: (value: unknown, key: unknown, map: ReadonlyMap<unknown, unknown>) => void, __?: unknown): void { },
  get(_: unknown) {
    return undefined;
  },
  has(_: unknown) {
    return false;
  },
  keys() {
    return NO_ENTRIES[Symbol.iterator]();
  },
  values() {
    return NO_ENTRIES[Symbol.iterator]();
  },
  entries() {
    return NO_ENTRIES[Symbol.iterator]();
  },
  [Symbol.iterator]() {
    return this.entries();
  },
  size: 0
};

/**
 * The host directives of a class neither declaring nor inheriting any.
 */
export const NO_HOST_DIRECTIVES: ResolvedHostDirectives = /* @__PURE__ */ Object.freeze({ directives: Object.freeze([]), inputs: null });

/**
 * The hooks installed, `null` until a component declares a host directive.
 */
let hooks: HostDirectiveHooks | null = null;

/**
 * Installs what applies the host directives, which `@WebComponent` asks `CustomDirective` for when a component declares
 * some: until then no component has any, and an application declaring none bundles none of that code.
 *
 * @param installed - The hooks.
 */
export function _installHostDirectives(installed: HostDirectiveHooks): void {
  hooks = installed;
}

/**
 * Tells whether what applies the host directives is installed.
 *
 * @returns Whether it is.
 */
export function hostDirectivesInstalled(): boolean {
  return hooks !== null;
}

/**
 * Resolves the host directives of a component class.
 *
 * @param klass - The class.
 * @returns Its host directives, none while no component declared any.
 */
export function resolveHostDirectives(klass: object): ResolvedHostDirectives {
  return hooks ? hooks.resolve(klass) : NO_HOST_DIRECTIVES;
}

/**
 * Creates the host directives of a component.
 *
 * @param element - The component.
 * @returns Its host directives, the shared empty map while no component declared any.
 */
export function createHostDirectives(element: CustomElement): HostDirectives {
  return hooks ? hooks.create(element) : NO_HOST_DIRECTIVE_MAP as HostDirectives;
}

/**
 * Checks the fields of a component holding host directives, against the inputs they expose. Called in development only.
 *
 * @param element - The component, which holds host directives: the hooks are installed.
 */
export function checkExposedFields(element: CustomElement): void {
  hooks!.checkFields(element);
}

/**
 * Gives a component class the native form callbacks of its host directives.
 *
 * @param klass - The class.
 * @returns Whether a host directive declares one, so the class is form-associated: never while no component declared any
 *   host directive.
 */
export function applyHostCallbacks(klass: object): boolean {
  return hooks ? hooks.applyCallbacks(klass, hooks.resolve(klass)) : false;
}

/**
 * Describes a host directive that is not a custom directive.
 *
 * @param className - The name of the class declaring it.
 * @param directiveName - The name of the class declared.
 * @returns The message.
 */
export function describeInvalidHostDirective(className: string, directiveName: string): string {
  return `${className} declares ${directiveName} among its hostDirectives, which is not a custom directive: a host directive extends CustomDirective, never StructuralDirective`;
}
