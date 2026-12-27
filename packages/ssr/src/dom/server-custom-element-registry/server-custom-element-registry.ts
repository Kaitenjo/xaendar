import { isSameSource, isValidCustomElementName } from '@xaendar/internals';
import type { NoArgsFunction } from '@xaendar/types';
import type { WaitingPage } from '../types/waiting-page.type';

/**
 * The native tag each customized built-in element extends, by its class: the tag name of its element, as in a browser.
 */
const extendedTags = new WeakMap<CustomElementConstructor, string>();

/**
 * Gives the page whose code is running, set by the renderer, which this module cannot import (see
 * {@link setWaitingPageReader}): `undefined` before the first page, when only the modules run.
 */
let readWaitingPage: NoArgsFunction<WaitingPage | undefined> | undefined;

/**
 * Tells the registries how to know the page whose code waits for an element (see `ServerCustomElementRegistry.whenDefined`).
 *
 * @param read - Gives the page whose code is running, `undefined` for code out of any page.
 */
export function setWaitingPageReader(read: NoArgsFunction<WaitingPage | undefined>): void {
  readWaitingPage = read;
}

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
   * The promises of `whenDefined` waiting for a tag name, with the functions resolving them, by the page whose code
   * waits: `undefined` for the code out of any page.
   */
  private readonly _waiting = new Map<string, Map<WaitingPage | undefined, PromiseWithResolvers<CustomElementConstructor>>>();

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

    const waiting = this._waiting.get(name);
    this._waiting.delete(name);
    waiting?.forEach(({ resolve }) => resolve(constructor));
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
   * Waits until a class is defined with a tag name, the same promise for each call of a page, as a browser gives.
   *
   * What a page waits for is forgotten once the page is over: an element of a library only the browser loads is never
   * defined on the server, and the registry, which lives as long as the process, would keep every page waiting for it,
   * with the data of its visitor.
   *
   * @param name - The tag name.
   * @returns A promise resolving to the class, never settling once the page waiting for it is over.
   */
  public whenDefined(name: string): Promise<CustomElementConstructor> {
    const defined = this._classes.get(name);
    if (defined) {
      return Promise.resolve(defined);
    }

    const page = readWaitingPage?.();
    const waiting = this._waiting.get(name) ?? new Map<WaitingPage | undefined, PromiseWithResolvers<CustomElementConstructor>>();
    const known = waiting.get(page);
    if (known) {
      return known.promise;
    }

    const created = Promise.withResolvers<CustomElementConstructor>();
    if (!page || page.definitionWaits) {
      waiting.set(page, created);
      this._waiting.set(name, waiting);
      page?.definitionWaits?.push(() => {
        waiting.delete(page);
        waiting.size || this._waiting.delete(name);
      });
    }

    return created.promise;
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
