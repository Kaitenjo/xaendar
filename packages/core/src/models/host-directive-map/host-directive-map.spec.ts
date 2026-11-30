import type { Constructor } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import type { ResolvedHostDirective } from '../../types/web-component/resolved-host-directive.type';
import type { CustomDirective } from '../custom-directive/custom-directive';
import { HostDirectiveMap } from './host-directive-map';

class Tooltip { }
class Ripple { }
class Other { }

/**
 * The host directives of a class declaring the given ones, with no exposed event.
 */
function declare(...classes: Array<new () => object>): ResolvedHostDirective[] {
  return classes.map(directive => ({ directive: directive as unknown as Constructor<CustomDirective>, events: new Map() }));
}

const key = (klass: new () => object) => klass as unknown as Constructor<CustomDirective>;
const instance = (value: object) => value as unknown as CustomDirective;

describe('HostDirectiveMap', () => {
  it('holds a lone host directive without an array', () => {
    const tooltip = instance(new Tooltip());
    const map = new HostDirectiveMap(declare(Tooltip), tooltip);

    expect(map.size).toBe(1);
    expect(map.get(key(Tooltip))).toBe(tooltip);
    expect(map.has(key(Tooltip))).toBe(true);
    expect(map.get(key(Other))).toBeUndefined();
    expect(map.has(key(Other))).toBe(false);
    expect(Array.from(map.values())).toEqual([tooltip]);
  });

  it('finds each host directive by its class, in the order they are applied', () => {
    const [tooltip, ripple] = [instance(new Tooltip()), instance(new Ripple())];
    const map = new HostDirectiveMap(declare(Tooltip, Ripple), [tooltip, ripple]);

    expect(map.size).toBe(2);
    expect(map.get(key(Tooltip))).toBe(tooltip);
    expect(map.get(key(Ripple))).toBe(ripple);
    expect(map.get(key(Other))).toBeUndefined();
    expect(Array.from(map.keys())).toEqual([Tooltip, Ripple]);
    expect(Array.from(map.values())).toEqual([tooltip, ripple]);
    expect(Array.from(map.entries())).toEqual([[Tooltip, tooltip], [Ripple, ripple]]);
    expect(Array.from(map)).toEqual([[Tooltip, tooltip], [Ripple, ripple]]);
    expect(new Map(map).get(key(Ripple))).toBe(ripple);
  });

  it('calls a function with each host directive, its class and the map, on what it is given', () => {
    const [tooltip, ripple] = [instance(new Tooltip()), instance(new Ripple())];
    const map = new HostDirectiveMap(declare(Tooltip, Ripple), [tooltip, ripple]);
    const receiver = {};
    const callback = vi.fn(function (this: unknown) {
      return this;
    });

    map.forEach(callback, receiver);

    expect(callback.mock.calls).toEqual([[tooltip, Tooltip, map], [ripple, Ripple, map]]);
    expect(callback.mock.results.map(result => result.value)).toEqual([receiver, receiver]);
  });
});
