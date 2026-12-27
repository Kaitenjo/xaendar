import type { _Effect as Effect } from '@xaendar/reactivity';
import { untracked } from '@xaendar/reactivity';
import { _SSR_MARKERS, BRANCH, COMPONENT, CONTENT, HEADER, LAYOUT, MAX_BLOCK_RENDERS, PARENT, POSITION } from '../../costants';
import { _bindSite } from '../../signals/binding/binding';
import type { _BoundTemplate } from '../../types/bound-template.type';
import type { _Context } from '../../types/context.type';
import type { LetBinding } from '../../types/let-binding.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { RenderTemplateConfig } from '../../types/render-template-config.type';
import type { RenderTemplateRefConfig } from '../../types/render-template-ref-config.type';
import type { _Template } from '../../types/template.type';
import { openBlock, takeOpenedBlock } from '../branch/branch.util';
import { _declare, blockParent, clear, containerSlot, disposeReporting, endBlockRender, getNodeStrategy, holdInstance, refresh, startBlockRender, update } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { _let } from '../let/let.util';

/**
 * The values of the arguments of a `@render` passing none, shared by every one of them: the function rendering the
 * instance only reads them.
 */
const NO_ARGUMENTS: readonly unknown[] = /* @__PURE__ */ Object.freeze([]);

/**
 * The templates read as values from each scope declaring them (see {@link _templateRef}): one, or an array of them.
 */
const boundTemplates = new WeakMap<_Context, _BoundTemplate | _BoundTemplate[]>();

/**
 * Declares a parameter with a default value in the context of an instance of a template: the value of its argument, or,
 * when the `@render` leaves the argument out or passes `undefined`, as a JavaScript function takes it, and as the
 * type-check reads it, its default value, computed as the value of a `@let` (see `_let`), so that it is computed again
 * when a signal or another parameter it reads changes. A later argument giving a value stops it, one giving `undefined`
 * computes it again (see `updateInstance`).
 *
 * @param context - The context of the instance.
 * @param params - The values of the arguments the `@render` passes, in the order of the parameters.
 * @param binding - The binding of the default value: the expression computing it, reading the parameters before it in
 *   the context of the instance, the slot of the parameter, whose position it tells, since the parameters are the first
 *   variables of the context, and its identifier (see `LetBinding`).
 */
export function _parameter(context: _Context, params: readonly unknown[], binding: LetBinding): void {
  const slot = binding.variable;
  const value = params[slot - HEADER];
  if (value !== undefined) {
    context[slot] = value;
    return;
  }

  _declare(context, slot, 'let');
  _let(context, binding);
}

/**
 * Renders an instance of a template the scope declares, e.g. for `@render row(item, $index)`.
 *
 * The template is a constant of the module (see `_Template`), and the context of the instance is a child of the context
 * of the scope declaring it, `depth` scopes up the chain of the context rendering it, so its content reads the
 * variables visible there, but it is owned by the context rendering it: it is destroyed with it, and its nodes move with it
 * (e.g. with the row of a `@for`). Its nodes are got with the strategy of the context rendering it: in the hydration of
 * a component, the ones the server rendered there are adopted.
 *
 * The arguments are a binding (see `_bindSite`): they are computed again whenever a signal, or a variable of the
 * template, they read changes. The first run renders the instance, whose parameters are the values of the arguments; a
 * later one writes the values that changed into the context of the instance and refreshes it with their identifiers (see
 * `refresh`): the instance is rendered once, and only the bindings reading a parameter run again.
 *
 * @param parentNode - The element the instance is rendered into.
 * @param parentContext - The context rendering the instance, which owns it and which the arguments read.
 * @param referenceNode - The node the instance is rendered before, `null` to append it to `parentNode`: an anchor, or,
 *   in a row of a `@for`, the first node of the next row, whatever it is.
 * @param config - The `@render`, a constant of the module of the template.
 */
export function _renderTemplate(parentNode: Element, parentContext: _Context, referenceNode: Node | null, config: RenderTemplateConfig): void {
  // The instance renders before the node, or at the end of the element when there is none
  parentContext[containerSlot(parentContext, config.container) + POSITION] = referenceNode ?? parentNode;
  _bindSite(parentContext, config, parentNode, _runRender);
}

/**
 * Computes the arguments of a `@render`, then renders its instance, or updates it: the callback of the binding of
 * {@link _renderTemplate}, shared by every `@render` calling a template by name, which the compiler names in the
 * binding. Only the arguments are tracked, read again once the instance changed (see {@link readArguments}). The
 * instance, and where it renders until it does, live in the container of the `@render` (see `CONTAINER_SLOTS`).
 *
 * @param context - The context rendering the instance.
 * @param parentNode - The element the instance is rendered into, read by the first run alone.
 * @param config - The `@render`.
 * @throws When the content keeps changing the arguments (see `MAX_BLOCK_RENDERS`).
 */
export function _runRender(context: _Context, parentNode: Element | undefined, config: RenderTemplateConfig): void {
  const { args } = config;
  const container = containerSlot(context, config.container);
  let values = readArguments(context, args);
  // The signals read while rendering or refreshing the instance are not dependencies of the arguments
  for (let renders = 1; untracked(() => showTemplate(context, container, parentNode, config, values)); renders++) {
    assertSettles(renders);
    values = readArguments(context, args, values);
  }
}

/**
 * Renders an instance of the template an expression gives, e.g. for `@render rowTemplate()(item)`: a template as a value
 * (see {@link _templateRef}), which another component may declare and pass as an input or as content.
 *
 * It renders as {@link _renderTemplate} does, its content reading the scope the value holds, but it is a block: the
 * template is computed again when a signal, or a variable of the template, the expression reads changes, and another one
 * replaces the instance, in its place, before the anchor of the block.
 *
 * @param parentNode - The element the instance is rendered into.
 * @param parentContext - The context rendering the instance, which owns it and which the expression and the arguments read.
 * @param referenceNode - The node to insert the block before, `null` to append it.
 * @param config - The `@render`, a constant of the module of the template.
 */
export function _renderTemplateRef(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, config: RenderTemplateRefConfig): void {
  openBlock(parentNode, parentContext, referenceNode, config, 'render', _SSR_MARKERS.render, _runRenderRef);
}

/**
 * Computes the template a `@render` calls and its arguments, then renders its instance, or updates it: the callback of
 * the binding of {@link _renderTemplateRef}, shared by every `@render` calling an expression, which the compiler names
 * in the binding. Only the expression and the arguments are tracked: when the template changes, the instance is
 * replaced, and none is rendered while the expression gives `null` or `undefined`. The template rendered is in the
 * container of the `@render`, in place of the branch of an `@if`.
 *
 * @param context - The context rendering the instance.
 * @param _target - Unused: the `@render` keeps its state in its container.
 * @param config - The `@render`.
 * @throws When the content keeps changing the template or the arguments (see `MAX_BLOCK_RENDERS`).
 */
export function _runRenderRef(context: _Context, _target: unknown, config: RenderTemplateRefConfig): void {
  const { args, ref } = config;
  const component = context[COMPONENT];
  const container = containerSlot(context, config.container);
  let bound = ref.call(component, context) ?? null;
  let values = readArguments(context, args);
  // The signals read while rendering or refreshing the instance are not dependencies of the template, nor of the arguments
  for (let renders = 1; untracked(() => showInstance(context, container, bound, values)); renders++) {
    assertSettles(renders);
    const again = ref.call(component, context) ?? null;
    values = readArguments(context, args, again === bound ? values : undefined);
    bound = again;
  }
}

/**
 * Creates the value of a template read by an expression of the template declaring it, e.g. `rowTemplate="{row}"`
 * (see `TemplateRef`): the template, and the scope declaring it, `depth` scopes up the chain of the context reading it.
 * Reading the template again in the same scope gives the same value, so that an input bound to it is not set again.
 *
 * N.B. Deliberate, to save memory: the values are created only when a template is read, and kept by a `WeakMap` of the
 * scopes, one value or an array of the exact number of templates read from the scope, instead of an object created with
 * each scope declaring a template, read or not, or a `Map` per scope. Do not keep them in the scopes.
 *
 * @param context - The context of the expression.
 * @param depth - How many scopes up the chain the scope declaring the template is, `0` for `context` itself.
 * @param template - What describes the template: its constant in the browser, the function writing it on the server.
 * @returns The template as a value.
 */
export function _templateRef<Template>(context: _Context, depth: number, template: Template): _BoundTemplate<Template> {
  const scope = findDeclaringScope(context, depth);
  const known = boundTemplates.get(scope) as _BoundTemplate<Template> | _BoundTemplate<Template>[] | undefined;
  const found = Array.isArray(known) ? known.find(bound => bound.template === template) : known?.template === template ? known : undefined;
  if (found) {
    return found;
  }

  const bound: _BoundTemplate<Template> = Object.freeze({ template, context: scope });
  boundTemplates.set(scope, known ? ([] as _BoundTemplate<Template>[]).concat(known, bound) : bound);
  return bound;
}

/**
 * Computes the arguments of a `@render`, tracked. They are read again after each render or refresh of the instance,
 * whose content may write what they read (an input of its component, an `onInit`): the effect running is not notified of
 * a write made during its own run.
 *
 * An argument built at each read (an object literal) differs then from the one the instance has though nothing changed:
 * it differs from the one of another read as well, and the instance keeps its own, so that a component given it does not
 * take it for another value.
 *
 * @param context - The context rendering the instance.
 * @param args - The function computing the arguments, `undefined` for a `@render` passing none.
 * @param shown - The arguments the instance has, when they are read again.
 * @returns The arguments.
 */
function readArguments(context: _Context, args: RenderTemplateConfig['args'], shown?: readonly unknown[]): readonly unknown[] {
  if (!args) {
    return NO_ARGUMENTS;
  }

  const values = args.call(context[COMPONENT], context);
  if (!shown || values.every((value, i) => Object.is(value, shown[i]))) {
    return values;
  }

  const other = untracked(() => args.call(context[COMPONENT], context));
  return values.map((value, i) => Object.is(value, other[i]) ? value : shown[i]);
}

/**
 * Tells that the content of a `@render` changes what the `@render` reads at each render, instead of rendering forever.
 *
 * @param renders - How many times in a row the instance was rendered or refreshed, in one run of the effect.
 * @throws At the last render allowed (see `MAX_BLOCK_RENDERS`).
 */
function assertSettles(renders: number): void {
  if (renders === MAX_BLOCK_RENDERS) {
    throw new Error(DEV_MODE ? `A @render rendered ${MAX_BLOCK_RENDERS} times in a row: its content keeps changing its template or its arguments` : '@render: endless renders');
  }
}

/**
 * Finds the scope declaring a template, `depth` scopes up the chain of a context.
 *
 * @param context - The context.
 * @param depth - How many scopes up the scope is, `0` or `undefined` for `context` itself.
 * @returns The scope.
 */
function findDeclaringScope(context: _Context, depth: number | undefined): _Context {
  let owner = context;
  for (let i = 0; i < (depth ?? 0); i++) {
    owner = owner[PARENT]!;
  }

  return owner;
}

/**
 * Shows the template a `@render` calls by name: its instance is rendered by the first run, updated by the others.
 *
 * @param context - The context rendering the instance.
 * @param container - The first slot of the container of the `@render`.
 * @param parentNode - The element the instance is rendered into, read by the first run alone.
 * @param config - The `@render`.
 * @param values - The values of the arguments.
 * @returns `true` when the instance was rendered or refreshed.
 */
function showTemplate(context: _Context, container: number, parentNode: Element | undefined, { template, depth, separated }: RenderTemplateConfig, values: readonly unknown[]): boolean {
  const instance = context[container + CONTENT] as _Context | undefined;
  if (instance) {
    return updateInstance(instance, template.parameters, values);
  }

  const nodeStrategy = getNodeStrategy(context);
  // The first run passes over the `<!---->` the server wrote before the instance, if any
  nodeStrategy.separator(parentNode!, !!separated);
  renderInstance(context, container, parentNode!, template, findDeclaringScope(context, depth), values, nodeStrategy);
  // Rendered once: the container does not hold the node after it, which may be of another row of a @for
  context[container + POSITION] = null;
  return true;
}

/**
 * Shows the template a `@render` calling an expression gives: its instance is updated when it is the one rendered
 * already, replaced otherwise. The first render, run synchronously by {@link _renderTemplateRef}, gets its nodes with
 * the strategy of the context: in a hydration, it adopts the ones of the server.
 *
 * @param context - The context rendering the instance.
 * @param container - The first slot of the container of the `@render`.
 * @param bound - The template, `null` to render none.
 * @param values - The values of the arguments.
 * @returns `true` when an instance was rendered, refreshed or destroyed.
 */
function showInstance(context: _Context, container: number, bound: _BoundTemplate<_Template> | null, values: readonly unknown[]): boolean {
  const rendered = context[container + BRANCH];
  if (rendered === bound) {
    // An instance is there only for a template
    return !!bound && updateInstance(context[container + CONTENT] as _Context, bound.template.parameters, values);
  }

  const parentNode = blockParent(context[container + POSITION] as Node) as HTMLElement;
  const nodeStrategy = getNodeStrategy(context);
  if (rendered === -1) {
    const block = takeOpenedBlock();
    replaceInstance(context, container, parentNode, bound, values, nodeStrategy.adopt(parentNode, block, ''));
    nodeStrategy.close(parentNode, block);
  } else {
    replaceInstance(context, container, parentNode, bound, values, nodeStrategy);
  }

  return true;
}

/**
 * Renders the template a `@render` calling an expression gives in place of the previous one: its instance, if any, is
 * destroyed, and the new template, if any, is rendered, its content reading the scope declaring it. When its render
 * throws, the `@render` shows none, and its next run renders it again.
 *
 * @param context - The context rendering the instance.
 * @param container - The first slot of the container of the `@render`.
 * @param parentNode - The element the instance is rendered into.
 * @param bound - The template, `null` to render none.
 * @param values - The values of the arguments.
 * @param nodeStrategy - The strategy the instance gets its nodes with.
 */
function replaceInstance(context: _Context, container: number, parentNode: Element, bound: _BoundTemplate<_Template> | null, values: readonly unknown[], nodeStrategy: NodeStrategy): void {
  const previous = context[container + CONTENT] as _Context | null | undefined;
  if (previous) {
    clear(previous);
  }

  // The template is the one shown only once rendered
  context[container + BRANCH] = null;
  context[container + CONTENT] = null;
  if (bound) {
    const instance = renderInstance(context, container, parentNode, bound.template, bound.context, values, nodeStrategy);
    context[container + BRANCH] = bound;
    // A refresh of the declaring scope reaches the instance through its containers only when it holds the rendering
    // one: a template given by another component (as content or as an input) is held by its declaring scope instead
    if (!isWithin(context, bound.context)) {
      holdInstance(bound.context, instance);
    }
  }
}

/**
 * Renders the instance of a `@render` where its container tells. The parent of its context is the scope declaring the
 * template. An instance whose render throws halfway is cleared, its nodes removed (see `startBlockRender`): the
 * container holds none.
 *
 * @param context - The context rendering the instance.
 * @param container - The first slot of the container of the `@render`.
 * @param parentNode - The element the instance is rendered into.
 * @param template - The template.
 * @param owner - The scope declaring the template.
 * @param values - The values of the arguments.
 * @param nodeStrategy - The strategy the instance gets its nodes with.
 * @returns The context of the instance.
 * @throws The error of the render, once the instance is cleared.
 */
function renderInstance(context: _Context, container: number, parentNode: Element, template: _Template, owner: _Context, values: readonly unknown[], nodeStrategy: NodeStrategy): _Context {
  const position = context[container + POSITION] as Node;
  const outer = startBlockRender();
  let instance: _Context;
  try {
    instance = template.render(parentNode, owner, position === parentNode ? null : position, values, nodeStrategy);
  } catch (error) {
    endBlockRender(outer, true);
    throw error;
  }

  endBlockRender(outer, false);
  return context[container + CONTENT] = instance;
}

/**
 * Tells whether a scope is a scope or inside it, up the chain of its parents.
 *
 * @param scope - The scope.
 * @param ancestor - The scope it may be inside.
 * @returns `true` when `ancestor` is `scope` or one of its parents.
 */
function isWithin(scope: _Context, ancestor: _Context): boolean {
  for (let current: _Context | null = scope; current; current = current[PARENT]) {
    if (current === ancestor) {
      return true;
    }
  }

  return false;
}

/**
 * Writes the new values of the arguments into the parameters of an instance, the slots following its header, then
 * refreshes it with the identifiers of the ones that changed, if any. A parameter with a default value takes it for an
 * argument `undefined` (see `writeParameter`): when the default value throws, the parameter keeps its value, the others
 * are written and the instance refreshed all the same, then the error is thrown, so that no parameter written stays
 * unknown to the bindings reading it.
 *
 * N.B. The bindings of the default values are the first ones of the content of the template, in the order of their
 * parameters, as the compiler writes them first (`_parameter`): each one is found by its slot as the parameters are
 * visited, with no list of them in the template.
 *
 * @param instance - The context of the instance.
 * @param parameters - The identifiers of the parameters of the template.
 * @param values - The values of the arguments, one for each parameter passed. The ones past the parameters are left
 *   out, as the first render does: the slots after the parameters hold the variables and nodes of the instance (a
 *   template given as a value may declare fewer parameters than the `@render` passes arguments, as a function does).
 * @returns `true` when a parameter changed.
 * @throws The first error thrown by a default value, once the instance is refreshed.
 */
function updateInstance(instance: _Context, parameters: readonly number[], values: readonly unknown[]): boolean {
  let changed: number[] | null = null;
  let failure: { error: unknown } | null = null;
  const { sites, bindings } = instance[LAYOUT];
  // The next binding of a default value
  let next = 0;
  const count = Math.min(values.length, parameters.length);
  for (let i = 0; i < count; i++) {
    const id = parameters[i];
    const site = sites?.[next] as LetBinding | undefined;
    let written: boolean;
    if (site?.variable === HEADER + i) {
      next++;
      try {
        written = writeParameter(instance, site, bindings! + site.effect!, values[i]);
      } catch (error) {
        failure ??= { error };
        written = false;
      }
    } else {
      written = update(instance, HEADER + i, values[i]);
    }

    if (written) {
      changed ? changed.push(id) : changed = [id];
    }
  }

  if (changed) {
    refresh(instance, changed);
  }

  if (failure) {
    throw failure.error;
  }

  return changed !== null;
}

/**
 * Writes the new value of the argument of a parameter with a default value, as a JavaScript function takes it: a value
 * stops the binding of the default value, if it runs, so that a signal or a parameter it reads no longer writes the
 * parameter; `undefined` starts it, unless it runs already, keeping the parameter up to date.
 *
 * N.B. The slot of the effect of the binding tells whether it runs: `undefined` when it is not bound (see `_bindSite`),
 * which a refresh passes over, as the first render leaves it for an argument given. Do not keep it otherwise.
 *
 * @param instance - The context of the instance.
 * @param site - The binding of the default value.
 * @param slot - The slot of the effect of the binding.
 * @param value - The value of the argument.
 * @returns `true` when the parameter holds another value.
 * @throws The exception thrown by the default value, the parameter keeping its value.
 */
function writeParameter(instance: _Context, site: LetBinding, slot: number, value: unknown): boolean {
  const effect = instance[slot] as Effect | null | undefined;
  if (value !== undefined) {
    if (effect !== undefined) {
      disposeReporting(effect);
      instance[slot] = undefined;
    }

    return update(instance, site.variable, value);
  }

  if (effect !== undefined) {
    return false;
  }

  const previous = instance[site.variable];
  // The first run initializes the parameter, which tells no change: the refresh of the instance tells it
  _declare(instance, site.variable, 'let');
  try {
    _let(instance, site);
  } catch (error) {
    instance[site.variable] = previous;
    throw error;
  }

  return !Object.is(previous, instance[site.variable]);
}
