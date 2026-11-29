// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { StructuralDirective } from '../../models/structural-directive/structural-directive';
import type { _Context } from '../../types/context.type';
import type { ElementScope } from '../../types/element-scope/element-scope.type';
import { _defineDirective } from '../directive-registry/directive-registry.util';
import { _componentScope } from '../element-scope/element-scope.util';
import { _findDirective, _resolveDirective } from './resolve-directive.util';

vi.mock('../element-scope/element-scope.util', () => ({ _componentScope: vi.fn() }));

class TooltipDirective extends CustomDirective { }

class ScopedTooltipDirective extends CustomDirective { }

class GuardDirective extends StructuralDirective {
  public shouldRender(): boolean {
    return true;
  }
}

_defineDirective('resolvedTooltip', TooltipDirective);
_defineDirective('resolvedGuard', GuardDirective);

const context = [] as unknown as _Context;

const scope: ElementScope = { name: 'legacy', registry: {} as CustomElementRegistry, directives: new Map([['resolvedTooltip', ScopedTooltipDirective]]) };

describe('_resolveDirective', () => {
  it('returns the directive registered for a selector, of the expected kind', () => {
    expect(_resolveDirective({ selector: 'resolvedTooltip' }, CustomDirective, context)).toBe(TooltipDirective);
    expect(_resolveDirective({ selector: 'resolvedGuard' }, StructuralDirective, undefined)).toBe(GuardDirective);
  });

  it('returns the class given in place of a selector', () => {
    expect(_resolveDirective({ selector: TooltipDirective }, CustomDirective, context)).toBe(TooltipDirective);
  });

  it('throws when no directive is registered for the selector', () => {
    expect(() => _resolveDirective({ selector: 'unregistered' }, CustomDirective, context)).toThrow('No directive registered for selector "unregistered"');
  });

  it('throws when the scope the selector names holds no directive for it', () => {
    expect(() => _resolveDirective({ selector: 'resolvedGuard', scope }, CustomDirective, context)).toThrow('No directive registered for selector "resolvedGuard" in scope "legacy"');
  });

  it('throws when the directive is not of the expected kind', () => {
    expect(() => _resolveDirective({ selector: 'resolvedGuard' }, CustomDirective, context)).toThrow('Directive GuardDirective registered for selector "resolvedGuard" is not a CustomDirective');
    expect(() => _resolveDirective({ selector: TooltipDirective }, StructuralDirective, context)).toThrow('Directive TooltipDirective is not a StructuralDirective');
  });
});

describe('_findDirective', () => {
  it('finds the directive in the scope the selector names, never globally', () => {
    expect(_findDirective({ selector: 'resolvedTooltip', scope }, context)).toBe(ScopedTooltipDirective);
    expect(_findDirective({ selector: 'resolvedGuard', scope: { ...scope, directives: undefined } }, context)).toBeUndefined();
  });

  it('finds the directive in the scope of the component, before the global one', () => {
    vi.mocked(_componentScope).mockReturnValueOnce(scope);

    expect(_findDirective({ selector: 'resolvedTooltip' }, context)).toBe(ScopedTooltipDirective);
  });

  it('finds the global directive when the scope of the component does not hold the selector', () => {
    vi.mocked(_componentScope).mockReturnValueOnce({ ...scope, directives: undefined });

    expect(_findDirective({ selector: 'resolvedTooltip' }, context)).toBe(TooltipDirective);
  });
});
