import { LEAVE_HANDLER, LEAVE_OWNER } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { _Context } from '../../types/context.type';
import type { LeaveHandler } from '../../types/leave-handler.type';
import { markLeavingScope } from '../context/context.util';

/**
 * An element holding the function registered with `onLeave`, and the directive that registered it.
 */
type LeavingElement = Element & Partial<Record<typeof LEAVE_HANDLER, LeaveHandler>> & Partial<Record<typeof LEAVE_OWNER, CustomDirective | null>>;

/**
 * The directives starting now (see {@link startDirective}), the innermost last: a directive starts another one when its
 * `onInit` creates a component, whose template applies directives. The last one owns a handler registered now.
 *
 * N.B. Deliberate, to save memory: starting a directive is synchronous, so the directive and its scope travel through
 * arrays of the module, read only by `onLeave`, instead of a member of every directive. Do not keep the scope on the
 * directives.
 */
const startingDirectives = /* @__PURE__ */ new Array<CustomDirective>();

/**
 * The scopes the directives of {@link startingDirectives} start in, at the same positions: the scope of the element a
 * handler registered in the `onInit` or the `afterRender` of the last one belongs to.
 */
const startingScopes = /* @__PURE__ */ new Array<_Context>();

/**
 * Tells which directive starts now, and in which scope, so that a handler it registers with `onLeave` marks the scope of
 * its element (see `markLeavingScope`) and goes with the directive once it stops (see {@link forgetLeave}). Each call is
 * followed by {@link endDirective}, also when the directive throws.
 *
 * @param scope - The scope the directive starts in.
 * @param directive - The directive.
 */
export function startDirective(scope: _Context, directive: CustomDirective): void {
  startingScopes.push(scope);
  startingDirectives.push(directive);
}

/**
 * Tells that the directive of the last {@link startDirective} has started: the one starting before, if any, starts again.
 */
export function endDirective(): void {
  startingScopes.pop();
  startingDirectives.pop();
}

/**
 * Registers on an element the function the runtime calls when it is about to remove it, in place of the one registered
 * before, and marks the scope of the element, so that clearing it reads the handler (see `onLeave`). The directive
 * starting, if any, owns the function: it goes once the directive stops.
 *
 * @param element - The element.
 * @param handler - The function.
 */
export function registerLeave(element: Element, handler: LeaveHandler): void {
  const last = startingDirectives.length - 1;
  const leaving = element as LeavingElement;
  leaving[LEAVE_HANDLER] = handler;
  leaving[LEAVE_OWNER] = last < 0 ? null : startingDirectives[last];
  markLeavingScope(last < 0 ? null : startingScopes[last]);
}

/**
 * Forgets the function registered on the element of a directive stopping, when the directive registered it: a directive
 * stopping while its element stays, as the branch of a conditional binding no longer applied, takes its exit with it.
 * A function registered later by another directive, or outside a directive, stays.
 *
 * Called once the directive has stopped, after the nodes of a block removing the element have read the function, so
 * that the element still leaves with it (see `clear`).
 *
 * @param directive - The directive stopping.
 */
export function forgetLeave(directive: CustomDirective): void {
  const element = directive.element as LeavingElement;
  if (element[LEAVE_OWNER] === directive) {
    element[LEAVE_HANDLER] = undefined;
    element[LEAVE_OWNER] = undefined;
  }
}
