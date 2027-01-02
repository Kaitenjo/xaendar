import type { ExtensionRegistry } from '../extension/registry/extension-registry.model';
import type { ExtensionWarning } from '../extension/types/extension-warning.type';
import { ContextCache } from './context-cache.type';
import type { SecurityOptions } from './security-options.type';

/**
 * Configuration options for the compile function.
 *
 * Allows customizing the compilation behavior of Xaendar DSL templates
 * through optional caching and signal extraction.
 *
 * @example
 * // Compile with type-checking only
 * const typeCheckResult = await compile(templateSource, {
 *   baseDir: '/path/to/templates'
 * });
 *
 * @example
 * // Compile with JavaScript generation and signals
 * const javascript = await compile(templateSource, {
 *   signals: ['count', 'isActive']
 * });
 *
 * @example
 * // Compile with caching
 * const metadataCache = new Map();
 * const result = await compile(templateSource, {
 *   baseDir: '/path/to/templates',
 *   signals: ['count'],
 *   cache: {
 *     get: (key) => metadataCache.get(key),
 *     set: (key, value) => metadataCache.set(key, value)
 *   }
 * });
 */
export type CompileOptions = {
  /**
   * Base directory for resolving component imports and template paths.
   *
   * Required when performing type-checking compilation. Used to resolve
   * relative import paths to absolute file paths.
   */
  baseDir?: string;
  /**
   * Whether the type-check goes on after an error, returning every error of the template in `errors` instead of throwing
   * the first (see `typeCheckTemplateTolerant`). A template that cannot be parsed, or an import that cannot be resolved,
   * throws all the same. Read only when the template is type-checked alone (`baseDir` without `signals`). Defaults to `false`.
   */
  tolerant?: boolean;
  /**
   * Directory of the template, the paths of its `@import` statements are relative to, when only the JavaScript code is
   * generated (`baseDir` is used otherwise): the symbols the template imports are then imported by the render code.
   * Without it, the imports are not resolved, and the expressions read every name from the component.
   */
  templateDir?: string;
  /**
   * Array of signal member names extracted from the component class.
   *
   * Used during code generation to properly inject reactive signal bindings
   * and updates into the generated render function.
   *
   * Required when generating JavaScript output. Ignored if undefined.
   */
  signals?: string[];
  /**
   * Names of the component class members (inherited ones included) named like a global
   * identifier, as listed by `extractComponentMembers`: the template reads them from the
   * component, not from the global scope. Defaults to none.
   */
  shadowingMembers?: readonly string[];
  /**
   * Names of the component class members (inherited ones included) that can read a signal, as listed by
   * `extractComponentMembers`: the type-check narrows by them the signals the conditions of an `@if` call (see
   * `narrowSignals`). Defaults to `signals`, or to none.
   */
  reactiveMembers?: readonly string[];
  /**
   * Patterns of the tag names of the custom elements of other libraries (e.g. `sl-*`), where `*` stands
   * for any sequence of characters. The template uses them like native elements: their attributes and
   * listeners are not checked against a component, and an event missing from `HTMLElementEventMap`
   * types `$event` as `any`. Any other tag with a dash must be a component imported in the template.
   * Defaults to none.
   */
  customElements?: readonly string[];
  /**
   * Whether the server renders the template. `true` makes the type-check reject the HTML the browser moves while it reads
   * the page (see `checkNesting`), `false`, for a project without `ssr`, the `@hydrate` and `@client` blocks, which only
   * mean something for the HTML of the server. Defaults to `undefined`, and both pass: when it is not known, or the
   * component of the template renders only in the browser (`ssr: { render: false }`).
   */
  ssr?: boolean;
  /**
   * Whether the type-check checks the names of the events an element does not declare in its event map, nor as an
   * `@Event` of its component or of its directives (`(bubbling)` on a `<div>`): their `$event` is an `Event`, and the
   * binding hears them only when they are dispatched on the element or bubble up to it, so TypeScript rejecting the
   * name is a warning (see `findEventCheck`). `false` leaves them unchecked. Defaults to `true`.
   */
  strictEvents?: boolean;
  /**
   * What the compiler checks in the bindings that could run code from the values of the application (see
   * `SecurityOptions`): the type-check reads `rejectUnsafeBindings`. The generated code reads none: it flags the
   * attributes holding URLs, which the runtime checks as the project asks. Defaults to none of them set.
   */
  security?: SecurityOptions;
  /**
   * The extensions of the compilation (see `createRegistry`): the syntax they add is parsed, type-checked and generated
   * by the functions they give. Without them the template is compiled as it always was.
   */
  extensions?: ExtensionRegistry;
  /**
   * The options of each extension for this compilation, by its name: `{ '@xaendar/i18n': { locale: 'it', catalog } }`. They
   * are how the tool calling the compiler configures an extension it knows, whose transform (`CompilerExtension.transform`)
   * gets them, and checks them (`unknown`); the transform of any other one gets `undefined`. The type-check never reads them.
   */
  extensionOptions?: Readonly<Record<string, unknown>>;
  /**
   * Receives the problems the transforms of the extensions report without stopping the compilation (a message with no
   * translation): the build shows them as the warnings of the templates. Without it they are dropped.
   */
  onWarning?: (warning: ExtensionWarning) => void;
  /**
   * Optional caching layer for component and directive metadata.
   *
   * Improves compilation performance by caching extracted metadata,
   * avoiding redundant parsing and extraction of imported components.
   */
  cache: ContextCache
}
