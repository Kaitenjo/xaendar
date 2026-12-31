import type { _Effect as Effect } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { CLEANUP, COMPONENT, LAYOUT } from '../../costants';
import { CreatedComponent } from '../../models/created-component/created-component';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { BindingSite } from '../../types/binding-site.type';
import type { Cleanup } from '../../types/cleanup.type';
import type { _Context } from '../../types/context.type';
import type { InspectedEffect } from '../../types/devtools/inspected-effect.type';
import type { HostRun } from '../../types/host/host-run.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import { forEachChild, forEachInline } from '../context/context.util';

/**
 * The fields of an effect, private to its class (see `defineEffectClass`), the devtools read.
 */
type EffectFields = {
  /**
   * The callback.
   */
  readonly _callback: (...args: never[]) => unknown;
  /**
   * The hooks: the node of the resource, for the effect a resource runs as.
   */
  readonly _options: object | undefined;
  /**
   * The first argument: the scope of a binding, what a host binding runs with, `undefined` for an `effect()`.
   */
  readonly _first: _Context | HostRun | { readonly parentContext: _Context } | undefined;
  /**
   * The second argument: the target of a binding, or the slot holding it.
   */
  readonly _second: Node | { readonly element: Element } | number | undefined;
  /**
   * The third argument: the constant of the module describing a binding.
   */
  readonly _third: { readonly name?: string, readonly expression?: unknown } | undefined;
};

/**
 * The names of the blocks, by the name of the function running their binding.
 */
const BLOCKS: Readonly<Record<string, string>> = {
  _runIf: '@if',
  _runFor: '@for',
  _runAwait: '@await',
  _runLet: '@let',
  _runRender: '@render',
  _runRenderRef: '@render',
  _runConditionalBinding: '@if on a tag',
  _updateText: 'text',
  checkWhen: 'when',
  checkPrefetchWhen: 'prefetch when'
};

/**
 * The longest source of an `effect()` its label shows.
 */
const LABEL_LENGTH = 80;

/**
 * Tells whether a node of the graph is an effect.
 *
 * @param node - The node.
 * @returns `false` for a computed signal and for any other value.
 */
export function isEffect(node: unknown): node is Effect {
  return node instanceof Signal.Computed && '_callback' in node;
}

/**
 * Describes an effect: what it updates, and the component it belongs to.
 *
 * @param effect - The effect.
 * @returns The description.
 */
export function describeEffect(effect: Effect): InspectedEffect {
  const { _callback: callback, _options: options, _first: first, _second: second, _third: third } = effect as unknown as EffectFields;
  if (first === undefined) {
    return options && 'loader' in options
      ? { kind: 'resource', label: 'resource()', owner: undefined, node: undefined }
      : { kind: 'effect', label: sourceOf(callback), owner: undefined, node: undefined };
  }

  if ('host' in first) {
    // One effect per attribute, one for every class, style or part of the host
    return { kind: 'host', label: `host ${typeof second === 'number' ? first.bindings[second].name : (first as { readonly attribute: string }).attribute}`, owner: first.host, node: first.element };
  }

  const scope = 'parentContext' in first ? first.parentContext : first;
  const target = typeof second === 'number' ? scope[second] as Node | { readonly element: Element } : second;
  return {
    kind: 'binding',
    // Only a @switch, which runs as an @if, declares an expression; the bundler renames a function whose name another
    // module takes (`_runIf$1`)
    label: third?.expression ? '@switch' : BLOCKS[callback.name.replace(/\$\d+$/, '')] ?? third?.name ?? 'binding',
    owner: scope[COMPONENT] as object | undefined,
    node: target && 'element' in target ? target.element : target
  };
}

/**
 * Finds the effects of a component: the bindings of its template and of its host, the `effect()`s and the resources it
 * and its directives created. The ones of the components it renders are theirs.
 *
 * @param component - The component.
 * @returns The effects, in the order they are found.
 */
export function getEffects(component: CustomElement): Effect[] {
  const { _xdContext: context, _xdHostDirectivesContext: directives } = component as unknown as { readonly _xdContext: _Context, readonly _xdHostDirectivesContext?: _Context };
  const found = new Array<Effect>();
  collectScope(context, found);
  if (directives) {
    collectScope(directives, found);
  }

  return found;
}

/**
 * Adds the effects of a scope and of the ones it holds.
 *
 * @param scope - The scope.
 * @param found - The effects found.
 */
function collectScope(scope: _Context, found: Effect[]): void {
  const { sites, bindings } = scope[LAYOUT];
  // A layout with bindings gives the index of their first slot
  collectSites(scope, sites, bindings!, found);
  collectCleanups(scope[CLEANUP], found);
  forEachInline(scope, collectInline, found);
  forEachChild(scope, collectScope, found);
}

/**
 * Adds the effects of a branch rendered in the scope of its block.
 *
 * @param scope - The scope.
 * @param branch - The branch.
 * @param found - The effects found.
 */
function collectInline(scope: _Context, { base, sites, cleanup }: InlineBranch, found: Effect[]): void {
  collectSites(scope, sites, base, found);
  if (cleanup !== undefined) {
    collectCleanups(scope[base + cleanup] as _Context[typeof CLEANUP], found);
  }
}

/**
 * Adds the effects of the bindings a scope keeps in its slots.
 *
 * @param scope - The scope.
 * @param sites - The bindings, `undefined` for none.
 * @param base - The index of their first slot.
 * @param found - The effects found.
 */
function collectSites(scope: _Context, sites: readonly BindingSite[] | undefined, base: number, found: Effect[]): void {
  for (const { effect } of sites ?? []) {
    // A binding reading no signal keeps no effect, only its creation number
    const held = scope[base + effect!] as Effect | number | undefined;
    if (typeof held === 'object') {
      found.push(held);
    }
  }
}

/**
 * Adds the effects among the cleanups of a scope.
 *
 * @param cleanups - The cleanups.
 * @param found - The effects found.
 */
function collectCleanups(cleanups: Cleanup | ReadonlyArray<Cleanup | null> | null | undefined, found: Effect[]): void {
  for (const cleanup of Array.isArray(cleanups) ? cleanups as ReadonlyArray<Cleanup | null> : [cleanups as Cleanup | null | undefined]) {
    if (cleanup instanceof Signal.Computed) {
      found.push(cleanup as unknown as Effect);
    } else if (cleanup && 'reads' in cleanup) {
      if (typeof cleanup.effect === 'object') {
        found.push(cleanup.effect);
      }
    } else if (cleanup && 'scope' in cleanup) {
      collectScope(cleanup.scope, found);
    } else if (cleanup instanceof CreatedComponent) {
      // The bindings of a component created in code belong to the one creating it
      collectScope(cleanup.context, found);
    }
  }
}

/**
 * Gives the source of the callback of an `effect()`, on one line, cut when it is long.
 *
 * @param callback - The callback.
 * @returns Its source.
 */
function sourceOf(callback: (...args: never[]) => unknown): string {
  const source = (callback as NoArgsVoidFunction).toString().replace(/\s+/g, ' ');
  return source.length > LABEL_LENGTH ? `${source.slice(0, LABEL_LENGTH - 1)}…` : source;
}
