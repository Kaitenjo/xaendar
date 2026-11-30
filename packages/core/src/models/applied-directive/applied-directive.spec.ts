// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { SET_DIRECTIVE_ELEMENT } from '../../costants';
import { _addAppliedDirective, _getAppliedDirectives } from '../../utils/applied-directives/applied-directives.util';
import { CustomDirective } from '../custom-directive/custom-directive';
import { AppliedDirective } from './applied-directive';

class Tooltip extends CustomDirective {
  public destroyed = vi.fn();

  public onDestroy(): void {
    this.destroyed();
  }
}

/**
 * Applies a directive to a new element, as a template does.
 */
function apply(directive: Tooltip): HTMLElement {
  const element = document.createElement('div');
  directive[SET_DIRECTIVE_ELEMENT] = element;
  _addAppliedDirective(element, directive);
  return element;
}

describe('AppliedDirective', () => {
  it('disconnects the directive and forgets it among the ones applied to its element', () => {
    const directive = new Tooltip();
    const element = apply(directive);

    new AppliedDirective(directive).dispose();

    expect(directive.destroyed).toHaveBeenCalledOnce();
    expect(_getAppliedDirectives(element, Tooltip)).toBeUndefined();
  });

  it('forgets the directive also when its onDestroy throws, and throws its error', () => {
    const directive = new Tooltip();
    const element = apply(directive);
    directive.destroyed.mockImplementation(() => {
      throw new Error('destroy');
    });

    expect(() => new AppliedDirective(directive).dispose()).toThrow('destroy');
    expect(_getAppliedDirectives(element, Tooltip)).toBeUndefined();
  });
});
