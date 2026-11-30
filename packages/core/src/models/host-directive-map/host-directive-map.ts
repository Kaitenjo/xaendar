import type { Constructor } from '@xaendar/types';
import type { ResolvedHostDirective } from '../../types/web-component/resolved-host-directive.type';
import type { CustomDirective } from '../custom-directive/custom-directive';

/**
 * The host directives of a component declaring some (see `HostDirectives`): a read-only map of the instances of its
 * directives by their class, in the order they are applied.
 *
 * N.B. Deliberate, to save memory: the instances are found by the position of their class among the host directives of
 * the class of the component, resolved once for all its instances, and kept as it is for a lone one, the usual case, in
 * an array of their exact number otherwise. A `Map` cost each component with host directives 92 bytes, against the 20
 * of this object with one directive. Do not create a `Map` per component, nor an array for one instance.
 */
export class HostDirectiveMap {
  /**
   * The number of host directives.
   */
  public get size(): number {
    return this._declared.length;
  }

  /**
   * Creates the map of the host directives of a component.
   *
   * @param _declared - The host directives of the class of the component, in the order they are applied: shared by every
   *   instance of the class.
   * @param _instances - Their instances, in the same order: the instance itself when there is one.
   */
  constructor(
    private readonly _declared: readonly ResolvedHostDirective[],
    private readonly _instances: CustomDirective | readonly CustomDirective[]
  ) { }

  /**
   * Gets the instance of a host directive.
   *
   * @template Directive - The type of the directive.
   * @param directive - The class of the directive.
   * @returns The instance, `undefined` when the class is not the one of a host directive of the component.
   */
  public get<Directive extends CustomDirective>(directive: Constructor<Directive>): Directive | undefined {
    for (let i = 0; i < this._declared.length; i++) {
      if (this._declared[i].directive === directive) {
        return this._at(i) as Directive;
      }
    }

    return undefined;
  }

  /**
   * Tells whether a class is the one of a host directive of the component.
   *
   * @param directive - The class.
   * @returns `true` when it is.
   */
  public has(directive: Constructor<CustomDirective>): boolean {
    return this.get(directive) !== undefined;
  }

  /**
   * Calls a function with each host directive, in the order they are applied.
   *
   * @param callback - The function, called with the instance, its class and the map.
   * @param thisArg - What the function is called on.
   */
  public forEach(callback: (value: CustomDirective, key: Constructor<CustomDirective>, map: this) => void, thisArg?: unknown): void {
    for (let i = 0; i < this._declared.length; i++) {
      callback.call(thisArg, this._at(i), this._declared[i].directive, this);
    }
  }

  /**
   * Iterates over the classes of the host directives, in the order they are applied.
   *
   * @returns The iterator.
   */
  public keys(): ArrayIterator<Constructor<CustomDirective>> {
    return this._declared.map(declared => declared.directive)[Symbol.iterator]();
  }

  /**
   * Iterates over the instances of the host directives, in the order they are applied.
   *
   * @returns The iterator.
   */
  public values(): ArrayIterator<CustomDirective> {
    return this._declared.map((_declared, index) => this._at(index))[Symbol.iterator]();
  }

  /**
   * Iterates over the classes of the host directives, each one with its instance, in the order they are applied.
   *
   * @returns The iterator.
   */
  public entries(): ArrayIterator<[Constructor<CustomDirective>, CustomDirective]> {
    return this._declared.map((declared, index): [Constructor<CustomDirective>, CustomDirective] => [declared.directive, this._at(index)])[Symbol.iterator]();
  }

  /**
   * Iterates as {@link entries} does.
   *
   * @returns The iterator.
   */
  public [Symbol.iterator](): ArrayIterator<[Constructor<CustomDirective>, CustomDirective]> {
    return this.entries();
  }

  /**
   * Gets the instance of the host directive at a position.
   *
   * @param index - The position, among the host directives of the class.
   * @returns The instance.
   */
  private _at(index: number): CustomDirective {
    return Array.isArray(this._instances) ? this._instances[index] : this._instances as CustomDirective;
  }
}
