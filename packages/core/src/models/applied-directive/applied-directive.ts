import { DIRECTIVE_DISCONNECT, DIRECTIVE_RESUME, DIRECTIVE_SUSPEND } from '../../costants';
import { _removeAppliedDirective } from '../../utils/applied-directives/applied-directives.util';
import { forgetLeave } from '../../utils/leave/leave.util';
import type { CustomDirective } from '../custom-directive/custom-directive';

/**
 * Stops a custom directive a template applies to an element, once its context is cleared: the directive is
 * disconnected, running its `onDestroy`, then forgotten among the ones applied to its element, along with the function
 * it registered on the element with `onLeave`, also when `onDestroy` throws.
 *
 * N.B. Deliberate, to save memory: one cleanup object per directive, holding the directive alone, since the directive
 * holds its element, registered in the context and disposed with `dispose()`, instead of an arrow capturing the element
 * and the directive, which cost every directive a function and two contexts. The directive itself cannot be the
 * cleanup: its class is written by the application, whose members could be taken for the ones the cleanups are told
 * apart by. Do not register a closure per directive.
 */
export class AppliedDirective {
  /**
   * Creates the cleanup of a directive.
   *
   * @param _directive - The directive, already holding the element it is applied to.
   */
  constructor(private readonly _directive: CustomDirective) { }

  /**
   * Disconnects the directive and forgets it, and the function it registered with `onLeave`: a block removing the
   * element read it already (see `clear`).
   *
   * @throws The error of the `onDestroy` of the directive, once the directive is forgotten.
   */
  public dispose(): void {
    const directive = this._directive;
    try {
      directive[DIRECTIVE_DISCONNECT]();
    } finally {
      _removeAppliedDirective(directive.element, directive);
      forgetLeave(directive);
    }
  }

  /**
   * Suspends the directive, as the component holding its element is suspended (see `suspendScope`): runs its
   * `onDisconnect`. Its effects, among the cleanups of the context, are suspended by the context.
   *
   * @throws The error of the `onDisconnect` of the directive.
   */
  public suspend(): void {
    this._directive[DIRECTIVE_SUSPEND]();
  }

  /**
   * Resumes the directive, as the component holding its element resumes: runs its `onConnect`.
   *
   * @throws The error of the `onConnect` of the directive.
   */
  public resume(): void {
    this._directive[DIRECTIVE_RESUME]();
  }
}
