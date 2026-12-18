import { _COMPONENT, _getComponentRuntime, _resolveDirective, _selectBranch, _SSR_MARKERS, StructuralDirective, type _Context, type RenderElementStructuralDirective, type RenderElementStructuralDirectiveConditionalBinding } from '@xaendar/core';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerRuntime } from '../../types/server-runtime.type';
import type { ServerStructuralConfig } from '../../types/server-structural-config.type';
import { renderLater } from '../abandon-output/abandon-output.util';
import { _renderInTree, _runOnServer } from '../server-runtime/server-runtime.util';

/**
 * The marker opening an element structural directives allow.
 */
const RENDERED = `<!--${_SSR_MARKERS.structural}:1-->`;

/**
 * The marker opening the place of an element structural directives do not allow.
 */
const NOT_RENDERED = `<!--${_SSR_MARKERS.structural}:0-->`;

/**
 * The marker closing the place of an element structural directives are applied to, where the browser places its anchor.
 */
const CLOSE = `<!--/${_SSR_MARKERS.structural}-->`;

/**
 * Writes an element only when every structural directive applied to it allows it, as the client renders it: the ones
 * applied directly, then the ones of the branches the conditional bindings select. Each one is created, its properties
 * set, and `shouldRender` evaluated once.
 *
 * The element is written at once when every outcome is synchronous. When some is a promise, the place of the element in
 * the output is held by the promise of its own output, written once every promise settles, with the runtime of the page,
 * the inline styles of the tree it is in and the node it is written into: a rejected one renders nothing, like a `false`. A synchronous `false` renders nothing without waiting.
 *
 * The element is written between the markers of the browser, `<!--xd-s:1-->` and `<!--/xd-s-->`, the place of the anchor
 * of the element; when it is not rendered, the markers are `<!--xd-s:0--><!--/xd-s-->`. The last node of its parent
 * (`last`) has no closing marker.
 *
 * @param out - The output.
 * @param context - The runtime context the structural directives are applied in.
 * @param config - The element, a constant of the module of the template: the structural directives applied directly,
 *   the conditional bindings applying structural directives, and the function of the module writing the element in the
 *   given output, in `context` itself, called with the component as `this`.
 * @throws When no structural directive is registered for a selector.
 */
export function _ssrStructural(out: ServerOutput, context: _Context, config: ServerStructuralConfig): void {
  const { render } = config;
  const outcomes = new Array<boolean | Promise<boolean>>();
  try {
    collectOutcomes(context, config.structuralDirectives, config.structuralConditionalBindings, outcomes);
  } catch (error) {
    // A directive throwing after another one answered with a promise: nothing would wait for that promise
    for (let i = 0; i < outcomes.length; i++) {
      const outcome = outcomes[i];
      if (typeof outcome !== 'boolean') {
        outcome.then(undefined, ignoreOutcome);
      }
    }

    throw error;
  }

  let rendered = true;
  const pending = new Array<Promise<boolean>>();
  for (let i = 0; i < outcomes.length; i++) {
    const outcome = outcomes[i];
    if (typeof outcome === 'boolean') {
      rendered &&= outcome;
    } else {
      // Every promise gets its handler, also when a synchronous false renders nothing: a rejection is never left unhandled
      pending.push(outcome.then(value => value, () => false));
    }
  }

  if (!rendered) {
    out.push(NOT_RENDERED);
  } else if (!pending.length) {
    out.push(RENDERED);
    render.call(context[_COMPONENT], out, context);
  } else {
    // The element is rendered once the promises settle, out of the synchronous segment running with the runtime of the page
    const runtime = _getComponentRuntime();
    const { styles, parent } = runtime as Partial<ServerRuntime>;
    out.push(Promise.all(pending).then(values => {
      // A page over (failed, aborted) writes nothing: its components are not created after their providers were disposed of
      if ((runtime as Partial<ServerRuntime>).ended) {
        return [];
      }

      if (!values.every(value => value)) {
        return [NOT_RENDERED];
      }

      return renderLater([RENDERED], output => _runOnServer(runtime, () => _renderInTree(styles, parent as ServerParentNode, () => render.call(context[_COMPONENT], output, context))));
    }));
  }

  // The last node of its parent is closed by no marker, as the client renders it without anchor
  if (!config.last) {
    out.push(CLOSE);
  }
}

/**
 * Ignores the rejection of the outcome of a structural directive whose element is not rendered: another directive of
 * the element threw, which is the error of the page.
 */
function ignoreOutcome(): void {
  // The element fails with the error thrown: the rejection of an outcome nothing waits for would end Node
}

/**
 * Creates the structural directives, sets their properties and evaluates them.
 *
 * @param context - The runtime context the structural directives are applied in, which their properties read.
 * @param structuralDirectives - The structural directives applied directly, if any.
 * @param conditionalBindings - The conditional bindings applying structural directives, if any.
 * @param outcomes - Collects the outcome of each one of them, in order.
 * @throws When no structural directive is registered for a selector.
 */
function collectOutcomes(context: _Context, structuralDirectives: readonly RenderElementStructuralDirective[] | undefined, conditionalBindings: readonly RenderElementStructuralDirectiveConditionalBinding[] | undefined, outcomes: Array<boolean | Promise<boolean>>): void {
  if (structuralDirectives?.length) {
    for (let i = 0; i < structuralDirectives.length; i++) {
      const descriptor = structuralDirectives[i];
      const { attributes } = descriptor;
      const Directive = _resolveDirective(descriptor, StructuralDirective, context);
      const directive = new Directive();
      if (attributes?.length) {
        for (let j = 0; j < attributes.length; j++) {
          const attribute = attributes[j];
          attribute.setter(context, directive, attribute);
        }
      }

      outcomes.push(directive.shouldRender());
    }
  }

  if (conditionalBindings?.length) {
    for (let i = 0; i < conditionalBindings.length; i++) {
      const branch = _selectBranch(conditionalBindings[i], context);
      if (branch) {
        collectOutcomes(context, branch.structuralDirectives, branch.conditionalBindings, outcomes);
      }
    }
  }
}
