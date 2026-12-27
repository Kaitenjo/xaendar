import type { NoArgsVoidFunction } from '@xaendar/types';
import type { ChildConnection } from '../../types/child-connection.type';
import type { _Context } from '../../types/context.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { enterTryScope } from '../../utils/try-scope/try-scope.util';

/**
 * Tells that {@link constructorError} holds no error, since a constructor may throw `undefined`.
 */
const NO_ERROR = Symbol('no error');

/**
 * The error the constructor of a component of a scope threw while `createElement` created its element in the content
 * of a `@try`, which the browser reports on `window` instead of throwing it (see {@link createScopedElement}):
 * `NO_ERROR` while there is none.
 */
let constructorError: unknown = NO_ERROR;

/**
 * A `@try` rendering its content for the first time, along with the code of the components the content creates, from its
 * creation until {@link close}: the contexts created meanwhile are collected, by it and by the `@try`s holding it, so
 * that the ones a throw leaves behind, not registered in their parent yet, can be disposed, and the components the
 * template creates throw their errors where they are created.
 *
 * N.B. Deliberate, to keep the bundles small: what the runtime does differently in a `@try` is in the methods of this
 * object, which only a `@try` creates, and the code every application bundles reaches them through the one open (see
 * `utils/try-scope`). Do not import this class there but for its type.
 */
export class TryScope {
  /**
   * The contexts created so far, in creation order.
   */
  public readonly contexts = new Array<_Context>();
  /**
   * The `@try` holding this one, `undefined` for the outermost.
   */
  private readonly _outer: TryScope | undefined;
  /**
   * The connection of the element the template is mounting, until the component it is takes it (see {@link connect}).
   */
  private _pending: ChildConnection | undefined;

  /**
   * Starts the first render of the content: what runs next is in this `@try`.
   */
  constructor() {
    this._outer = enterTryScope(this);
  }

  /**
   * Ends the first render of the content: what runs next, the `@catch` included, is in the `@try` holding this one, if
   * any.
   */
  public close(): void {
    enterTryScope(this._outer);
  }

  /**
   * Collects a context created in the content, for the `@try`s holding this one too.
   *
   * @param context - The context.
   */
  public collect(context: _Context): void {
    this.contexts.push(context);
    this._outer?.collect(context);
  }

  /**
   * Creates the element of a custom element already defined through its class, so that the error of its constructor is
   * thrown here, as the template calls it: `document.createElement` reports it and creates an element that is not the
   * component.
   *
   * @param tagName - The tag name of the element.
   * @param is - The selector of the customized built-in element the element is, `undefined` for any other element.
   * @param registry - The registry of the scope the element is created in, `undefined` for the global one.
   * @returns The element, `undefined` when no class is defined for it.
   * @throws The error of the constructor of the custom element.
   */
  public createElement(tagName: string, is: string | undefined, registry: CustomElementRegistry | undefined): HTMLElement | undefined {
    const Component = (registry ?? customElements).get(is ?? tagName);
    if (!Component) {
      return undefined;
    }

    return registry ? createScopedElement(tagName, registry) : new Component();
  }

  /**
   * Mounts the element of a template and throws, once it is inserted, the error of the component it is, connected by
   * the insertion: the browser reports it instead of throwing it, since it is the one calling the component.
   *
   * @param nodeStrategy - The strategy the element was got with, which mounts it.
   * @param element - The element.
   * @param parentNode - The node the element is inserted into.
   * @param anchor - The node the element is inserted before, `null` to append it.
   * @throws The error of the connection of the component.
   */
  public mount(nodeStrategy: NodeStrategy, element: Element, parentNode: Element, anchor: Comment | null): void {
    const outer = this._pending;
    const connection: ChildConnection = { failure: undefined };
    this._pending = connection;
    try {
      nodeStrategy.mount(element, parentNode, anchor);
    } finally {
      this._pending = outer;
    }

    if (connection.failure) {
      throw connection.failure.error;
    }
  }

  /**
   * Runs the connection of a component. Mounted by the template (see {@link mount}), its error is handed to the
   * template, which throws it. Inserted by any other code, it is out of the `@try` running that code, as in the browser,
   * which reports its error: its error is thrown, and its own templates render outside of any `@try`.
   *
   * @param run - Connects the component.
   * @throws The error of the connection of a component the template does not mount.
   */
  public connect(run: NoArgsVoidFunction): void {
    const connection = this._pending;
    this._pending = undefined;
    enterTryScope(connection && this);
    try {
      run();
    } catch (error) {
      if (!connection) {
        throw error;
      }

      connection.failure = { error };
    } finally {
      enterTryScope(this);
    }
  }
}

/**
 * Creates the element of a component of a scope (see `createScope`), throwing the error of its constructor: `new` throws
 * `Illegal constructor` for a class defined only in a scope, since the constructor of `HTMLElement` reads the global
 * registry, while `createElement` reports the error on `window`, synchronously, and creates an element that is not the
 * component. The error is taken from the event, which is prevented, and thrown.
 *
 * @param tagName - The tag name of the component in the scope.
 * @param registry - The registry of the scope.
 * @returns The element.
 * @throws The error of the constructor of the component.
 */
function createScopedElement(tagName: string, registry: CustomElementRegistry): HTMLElement {
  constructorError = NO_ERROR;
  window.addEventListener('error', takeConstructorError);
  let element: HTMLElement;
  try {
    element = document.createElement(tagName, { customElementRegistry: registry });
  } finally {
    window.removeEventListener('error', takeConstructorError);
  }

  const error = constructorError;
  constructorError = NO_ERROR;
  if (error !== NO_ERROR) {
    throw error;
  }

  return element;
}

/**
 * Takes the error a constructor threw while {@link createScopedElement} created its element, preventing the report of
 * the browser: the `@try` handles it.
 *
 * @param event - The error event of `window`.
 */
function takeConstructorError(event: ErrorEvent): void {
  constructorError = event.error;
  event.preventDefault();
}
