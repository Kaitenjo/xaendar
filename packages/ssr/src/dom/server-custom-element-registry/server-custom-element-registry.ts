import { isSameSource, isValidCustomElementName } from '@xaendar/internals';

/**
 * The native tag each customized built-in element extends, by its class: the tag name of its element, as in a browser.
 */
const extendedTags = new WeakMap<CustomElementConstructor, string>();

/**
 * Gives the native tag a class of a customized built-in element extends.
 *
 * @param constructor - The class.
 * @returns The tag its definition extends, `undefined` for an autonomous custom element.
 */
export function extendedTagOf(constructor: CustomElementConstructor): string | undefined {
  return extendedTags.get(constructor);
}

/**
 * The `customElements` of the server DOM, and the `CustomElementRegistry` the scopes create (see `createScope`): the
 * tag names the classes of the components are defined with, as a browser holds them.
 *
 * A class of the file declaring the one defined with a tag name replaces it (see `isSameSource`): it is the same
 * component, defined again by its module evaluated again, as the server rendering of the development server does when
 * the module changes. Two classes of different files never do, even when they are named alike, as the ones of two
 * versions of a library are.
 */
export class ServerCustomElementRegistry {
  /**
   * The class defined with each tag name.
   */
  private readonly _classes = new Map<string, CustomElementConstructor>();
  /**
   * The tag name each class is defined with.
   */
  private readonly _names = new Map<CustomElementConstructor, string>();
  /**
   * The promises of `whenDefined` waiting for a tag name, with the functions resolving them.
   */
  private readonly _waiting = new Map<string, PromiseWithResolvers<CustomElementConstructor>>();

  /**
   * Defines a class with a tag name.
   *
   * @param name - The tag name.
   * @param constructor - The class.
   * @param options - The native tag a customized built-in element extends.
   * @throws A `SyntaxError` for an invalid custom element name, a `NotSupportedError` when the name is already defined
   *   with a class of another file, or the class with another name.
   */
  public define(name: string, constructor: CustomElementConstructor, options?: ElementDefinitionOptions): void {
    if (!isValidCustomElementName(name, false)) {
      throw new DOMException(`"${name}" is not a valid custom element name`, 'SyntaxError');
    }

    const defined = this._classes.get(name);
    if (defined && !isSameSource(defined, constructor)) {
      throw new DOMException(`The name "${name}" has already been used with this registry`, 'NotSupportedError');
    }

    if (this._names.has(constructor)) {
      throw new DOMException(`${constructor.name} has already been used with this registry`, 'NotSupportedError');
    }

    /*
      Reached by a class of the file of the defined one but not the same object, which is rejected above: the development
      server evaluates the module of a component again when it changes, creating a new class, which takes the tag name
    */
    if (defined) {
      this._names.delete(defined);
    }

    this._classes.set(name, constructor);
    this._names.set(constructor, name);
    if (options?.extends) {
      extendedTags.set(constructor, options.extends);
    }

    this._waiting.get(name)?.resolve(constructor);
    this._waiting.delete(name);
  }

  /**
   * Returns the class defined with a tag name.
   *
   * @param name - The tag name.
   * @returns The class, `undefined` when none is defined with the name.
   */
  public get(name: string): CustomElementConstructor | undefined {
    return this._classes.get(name);
  }

  /**
   * Returns the tag name a class is defined with.
   *
   * @param constructor - The class.
   * @returns The tag name, `null` when the class is not defined.
   */
  public getName(constructor: CustomElementConstructor): string | null {
    return this._names.get(constructor) ?? null;
  }

  /**
   * Waits until a class is defined with a tag name.
   *
   * @param name - The tag name.
   * @returns A promise resolving to the class.
   */
  public whenDefined(name: string): Promise<CustomElementConstructor> {
    const defined = this._classes.get(name);
    if (defined) {
      return Promise.resolve(defined);
    }

    let waiting = this._waiting.get(name);
    if (!waiting) {
      waiting = Promise.withResolvers<CustomElementConstructor>();
      this._waiting.set(name, waiting);
    }

    return waiting.promise;
  }

  /**
   * Gives its registry to a tree, as a browser does for the elements of a shadow root without one: the server builds
   * no tree, so there is nothing to do.
   *
   * @param _root - The root of the tree.
   */
  public initialize(_root: unknown): void {
    // The server writes strings: no element waits for its registry
  }
}
