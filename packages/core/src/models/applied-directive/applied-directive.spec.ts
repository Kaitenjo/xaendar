// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { DIRECTIVE_CONNECT, LEAVE_HANDLER, SET_DIRECTIVE_ELEMENT } from '../../costants';
import { _addAppliedDirective, _getAppliedDirectives } from '../../utils/applied-directives/applied-directives.util';
import { _scope, ELEMENT_LAYOUT } from '../../utils/context/context.util';
import { endDirective, registerLeave, startDirective } from '../../utils/leave/leave.util';
import { CustomDirective } from '../custom-directive/custom-directive';
import { AppliedDirective } from './applied-directive';

class Tooltip extends CustomDirective {
  public destroyed = vi.fn();

  public onDestroy(): void {
    this.destroyed();
  }
}

/**
 * Applies a directive to a new element, as a template does, the directive registering on it a function with `onLeave`
 * while it starts.
 */
function apply(directive: Tooltip): HTMLElement {
  const element = document.createElement('div');
  directive[SET_DIRECTIVE_ELEMENT] = element;
  _addAppliedDirective(element, directive);
  const context = _scope(null, ELEMENT_LAYOUT);
  directive[DIRECTIVE_CONNECT](context);
  startDirective(context, directive);
  registerLeave(element, vi.fn());
  endDirective();
  return element;
}

/**
 * The function an element holds, registered with `onLeave`.
 */
const leaveOf = (element: Element) => (element as Element & Partial<Record<typeof LEAVE_HANDLER, unknown>>)[LEAVE_HANDLER];

describe('AppliedDirective', () => {
  it('disconnects the directive and forgets it among the ones applied to its element, along with the function it registered with onLeave', () => {
    const directive = new Tooltip();
    const element = apply(directive);
    expect(leaveOf(element)).toBeTypeOf('function');

    new AppliedDirective(directive).dispose();

    expect(directive.destroyed).toHaveBeenCalledOnce();
    expect(_getAppliedDirectives(element, Tooltip)).toBeUndefined();
    expect(leaveOf(element)).toBeUndefined();
  });

  it('forgets the directive and its function also when its onDestroy throws, and throws its error', () => {
    const directive = new Tooltip();
    const element = apply(directive);
    directive.destroyed.mockImplementation(() => {
      throw new Error('destroy');
    });

    expect(() => new AppliedDirective(directive).dispose()).toThrow('destroy');
    expect(_getAppliedDirectives(element, Tooltip)).toBeUndefined();
    expect(leaveOf(element)).toBeUndefined();
  });

  it('invokes the onDisconnect and the onConnect of the directive as the component holding its element is suspended and resumes, keeping it', () => {
    const calls = new Array<string>();
    const directive = new class extends Tooltip {
      public onDisconnect(): void {
        calls.push('onDisconnect');
      }

      public onConnect(): void {
        calls.push('onConnect');
      }
    }();
    const element = apply(directive);
    const applied = new AppliedDirective(directive);

    applied.suspend();
    applied.resume();

    expect(calls).toEqual(['onDisconnect', 'onConnect']);
    expect(directive.destroyed).not.toHaveBeenCalled();
    expect(_getAppliedDirectives(element, Tooltip)).toEqual([directive]);
    new AppliedDirective(new Tooltip()).suspend();
    new AppliedDirective(new Tooltip()).resume();
  });
});
