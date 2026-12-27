// @vitest-environment happy-dom
import { DEV_SOURCE } from '@xaendar/internals';
import { describe, expect, it, vi } from 'vitest';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { StructuralDirective } from '../../models/structural-directive/structural-directive';
import { _defineDirective, _getDirective } from './directive-registry.util';

class FirstDirective extends CustomDirective {
  public onInit(): undefined {
    return;
  }
}

class SecondDirective extends CustomDirective {
  public onInit(): undefined {
    return;
  }
}

class ThirdDirective extends StructuralDirective {
  public shouldRender(): boolean {
    return true;
  }
}

describe('directive registry', () => {
  it('returns the directive registered for a selector', () => {
    _defineDirective('registered', FirstDirective);

    expect(_getDirective('registered')).toBe(FirstDirective);
  });

  it('replaces the directive registered under its selector with a class of the same file, as its module evaluated again defines it', () => {
    const First = class FirstDirective extends CustomDirective {
      public static readonly [DEV_SOURCE] = '/src/first.directive.ts';
    };
    const Reevaluated = class FirstDirective extends CustomDirective {
      public static readonly [DEV_SOURCE] = '/src/first.directive.ts';
    };
    _defineDirective('re-registered', First);

    _defineDirective('re-registered', Reevaluated);

    expect(_getDirective('re-registered')).toBe(Reevaluated);
  });

  it('replaces it on the server whatever the mode, and never in the browser in production, whose classes have no file', async () => {
    const register = async (server: boolean): Promise<boolean> => {
      vi.stubGlobal('__XAENDAR_DEV__', false);
      vi.stubGlobal('__XAENDAR_SERVER__', server);
      vi.resetModules();
      const registry = await import('./directive-registry.util');
      const First = class extends CustomDirective {
        public static readonly [DEV_SOURCE] = '/src/first.directive.ts';
      };
      const Reevaluated = class extends CustomDirective {
        public static readonly [DEV_SOURCE] = '/src/first.directive.ts';
      };
      registry._defineDirective('re-registered', First);
      registry._defineDirective('re-registered', Reevaluated);
      return registry._getDirective('re-registered') === Reevaluated;
    };

    expect(await register(true)).toBe(true);
    expect(await register(false)).toBe(false);
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('registers the same class again', () => {
    _defineDirective('same', FirstDirective);

    _defineDirective('same', FirstDirective);

    expect(_getDirective('same')).toBe(FirstDirective);
  });

  it('leaves the selector to the directive registered when another one declares it, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    _defineDirective('duplicated', FirstDirective);

    _defineDirective('duplicated', SecondDirective);

    expect(_getDirective('duplicated')).toBe(FirstDirective);
    expect(warn).toHaveBeenCalledWith('Selector "duplicated" of directive SecondDirective is already used by directive FirstDirective: SecondDirective is not registered globally, apply it through a scope (createScope)');
    warn.mockRestore();
  });

  it('leaves the selector to a class of another file named alike, as another version of a library declares it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const Version1 = class Tooltip extends CustomDirective { };
    const Version2 = class Tooltip extends CustomDirective { };
    _defineDirective('versioned', Version1);

    _defineDirective('versioned', Version2);

    expect(_getDirective('versioned')).toBe(Version1);
    warn.mockRestore();
  });

  it('returns undefined when no directive is registered for the selector', () => {
    expect(_getDirective('missing')).toBeUndefined();
  });

  it('returns the structural directive registered for a selector', () => {
    _defineDirective('structural', ThirdDirective);

    expect(_getDirective('structural')).toBe(ThirdDirective);
  });

  it('leaves the selector to the directive registered when a structural directive declares it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    _defineDirective('shared', FirstDirective);

    _defineDirective('shared', ThirdDirective);

    expect(_getDirective('shared')).toBe(FirstDirective);
    warn.mockRestore();
  });

  it('leaves the selector to the directive registered without a warning in production', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.resetModules();
    const { _defineDirective: define, _getDirective: get } = await import('./directive-registry.util');
    define('production', FirstDirective);

    define('production', SecondDirective);

    expect(get('production')).toBe(FirstDirective);
    expect(warn).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    warn.mockRestore();
  });
});
