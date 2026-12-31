import type { CoreRuntime } from '../../types/runtime.type';
import { classNameOf } from '../class-name/class-name.util';

/**
 * The names of the signals of the application and the owners of its effects, which neither knows of itself: found
 * through the members of the components, of the directives and of the values given by the injectors, and through the
 * names of the variables of a module, which the dev server tells.
 */
export class SignalNames {
  /**
   * The names, by the node of the signal.
   */
  private readonly _names = new WeakMap<object, string>();

  /**
   * @param _core - The runtime of the application.
   */
  constructor(private readonly _core: CoreRuntime) { }

  /**
   * Names the signals among the values given, the ones named before left as they are.
   *
   * @param owner - What declares them: the name of a class, or of a module.
   * @param values - The values, by name.
   */
  public add(owner: string, values: Iterable<readonly [string, unknown]>): void {
    for (const [name, value] of values) {
      const node = this._core.getSignalNode(value);
      if (node && !this._names.has(node)) {
        this._names.set(node, `${owner}.${name}`);
      }
    }
  }

  /**
   * Names the signals among the fields of an object, without calling its getters.
   *
   * @param value - The object, or anything else, which holds none: an array neither, typed or not, whose elements may be millions
   *   and have no name but their index.
   */
  public addFieldsOf(value: unknown): void {
    if (typeof value !== 'object' || !value) {
      return;
    }

    try {
      if (!Array.isArray(value) && !ArrayBuffer.isView(value)) {
        const fields = Object.entries(Object.getOwnPropertyDescriptors(value)).map(([name, field]) => [name, field.value as unknown] as const);
        this.add(classNameOf(value) ?? 'Object', fields);
      }
    } catch {
      // A proxy refusing to be read names nothing
    }
  }

  /**
   * Gives the name of a signal.
   *
   * @param node - Its node.
   * @returns The name, `undefined` when nothing told it.
   */
  public get(node: object): string | undefined {
    return this._names.get(node);
  }
}
