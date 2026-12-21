// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { CONTAINER_SLOTS, DIRECTIVE_AFTER_RENDER, DIRECTIVE_CONNECT, HEADER, LEAVE_HANDLER, LEAVE_OWNER, SET_DIRECTIVE_ELEMENT } from '../../costants';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { _ScopeLayout } from '../../types/scope-layout.type';
import { _scope, clear, containerSlot, ELEMENT_LAYOUT, trackNode } from '../context/context.util';
import { onLeave } from '../on-leave/on-leave.util';
import { endDirective, forgetLeave, registerLeave, startDirective } from './leave.util';

loadSignals();

/**
 * The layout of a scope holding a block.
 */
const HOLDER: _ScopeLayout = { size: HEADER + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER };

/**
 * Renders an element at the top of a scope held by another one, as the branch of a block.
 */
function render() {
  const holder = _scope(null, HOLDER);
  const scope = _scope(holder, ELEMENT_LAYOUT);
  holder[containerSlot(holder)] = scope;
  const parent = document.createElement('div');
  const element = parent.appendChild(document.createElement('p'));
  trackNode(element, parent, scope, HEADER);
  return { holder, scope, parent, element };
}

/**
 * A directive doing nothing.
 */
class PlainDirective extends CustomDirective { }

/**
 * Creates a directive applied to an element.
 */
function directiveOf(element: Element): PlainDirective {
  const directive = new PlainDirective();
  directive[SET_DIRECTIVE_ELEMENT] = element;
  return directive;
}

/**
 * The handler an element holds, and the directive owning it.
 */
function leaveOf(element: Element) {
  const leaving = element as Element & Partial<Record<typeof LEAVE_HANDLER | typeof LEAVE_OWNER, unknown>>;
  return { handler: leaving[LEAVE_HANDLER], owner: leaving[LEAVE_OWNER] };
}

describe('registerLeave', () => {
  it('registers the handler on the element, a second registration replacing the first, and marks the scope of the directive starting', () => {
    const { holder, scope, parent, element } = render();
    const first = vi.fn();
    const second = vi.fn(() => new Promise<void>(() => undefined));

    startDirective(scope, directiveOf(element));
    registerLeave(element, first);
    registerLeave(element, second);
    endDirective();
    clear(scope, true, holder);

    expect(leaveOf(element).handler).toBe(second);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.parentNode).toBe(parent);
    clear(holder);
  });

  it('gives the handler to the innermost directive starting, the one starting before owning it again once the inner one has started', () => {
    const outer = directiveOf(document.createElement('p'));
    const inner = directiveOf(document.createElement('p'));
    const [first, second, third] = Array.from({ length: 3 }, () => document.createElement('i'));

    startDirective(_scope(null, ELEMENT_LAYOUT), outer);
    registerLeave(first, vi.fn());
    startDirective(_scope(null, ELEMENT_LAYOUT), inner);
    registerLeave(second, vi.fn());
    endDirective();
    registerLeave(third, vi.fn());
    endDirective();

    expect([first, second, third].map(element => leaveOf(element).owner)).toEqual([outer, inner, outer]);
  });
});

describe('onLeave from a directive', () => {
  /**
   * A directive leaving with a handler it registers in its `onInit`, throwing after it when told to.
   */
  class LeavingDirective extends CustomDirective {
    public readonly handler = vi.fn(() => new Promise<void>(() => undefined));
    public fails = false;

    public onInit(): void {
      onLeave(this.element, this.handler);
      if (this.fails) {
        throw new Error('boom');
      }
    }
  }

  it('marks the scope the directive starts in and gives it the handler, and leaves no directive starting once it has started, even when onInit throws', () => {
    const { holder, scope, parent, element } = render();
    const directive = new LeavingDirective();
    directive[SET_DIRECTIVE_ELEMENT] = element;
    const failing = new LeavingDirective();
    failing.fails = true;
    failing[SET_DIRECTIVE_ELEMENT] = document.createElement('i');
    const outside = document.createElement('i');

    directive[DIRECTIVE_CONNECT](scope);
    expect(() => failing[DIRECTIVE_CONNECT](_scope(null, ELEMENT_LAYOUT))).toThrow('boom');
    clear(scope, true, holder);
    // Registered outside a directive, it makes every scope read the handlers of its nodes from now on
    registerLeave(outside, vi.fn());

    expect(leaveOf(element).owner).toBe(directive);
    expect(leaveOf(failing.element).owner).toBe(failing);
    expect(leaveOf(outside).owner).toBeNull();
    expect(directive.handler).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.parentNode).toBe(parent);
    clear(holder);
  });

  it('gives the directive the handler its afterRender registers, and leaves no directive starting once it has started, even when afterRender throws', () => {
    /**
     * A directive leaving with a handler it registers in its `afterRender`, then throwing.
     */
    class LateDirective extends CustomDirective {
      public afterRender(): void {
        onLeave(this.element, vi.fn());
        throw new Error('late');
      }
    }
    const directive = new LateDirective();
    directive[SET_DIRECTIVE_ELEMENT] = document.createElement('p');
    const outside = document.createElement('i');

    directive[DIRECTIVE_CONNECT](_scope(null, ELEMENT_LAYOUT));
    expect(() => directive[DIRECTIVE_AFTER_RENDER]()).toThrow('late');
    registerLeave(outside, vi.fn());

    expect(leaveOf(directive.element).owner).toBe(directive);
    expect(leaveOf(outside).owner).toBeNull();
  });
});

describe('forgetLeave', () => {
  it('forgets the handler the directive registered on its element', () => {
    const element = document.createElement('p');
    const directive = directiveOf(element);
    startDirective(_scope(null, ELEMENT_LAYOUT), directive);
    registerLeave(element, vi.fn());
    endDirective();

    forgetLeave(directive);

    expect(leaveOf(element)).toEqual({ handler: undefined, owner: undefined });
  });

  it('keeps the handler another directive registered later, or one registered outside a directive, and does nothing on an element holding none', () => {
    const element = document.createElement('p');
    const first = directiveOf(element);
    const second = directiveOf(element);
    const handler = vi.fn();
    const outside = vi.fn();
    startDirective(_scope(null, ELEMENT_LAYOUT), first);
    registerLeave(element, vi.fn());
    endDirective();
    startDirective(_scope(null, ELEMENT_LAYOUT), second);
    registerLeave(element, handler);
    endDirective();

    forgetLeave(first);
    expect(leaveOf(element)).toEqual({ handler, owner: second });

    registerLeave(element, outside);
    forgetLeave(second);
    expect(leaveOf(element)).toEqual({ handler: outside, owner: null });

    const plain = document.createElement('p');
    forgetLeave(directiveOf(plain));
    expect(leaveOf(plain)).toEqual({ handler: undefined, owner: undefined });
  });
});
