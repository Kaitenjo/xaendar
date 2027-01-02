import type { ExtensionRegistry } from '../extension/registry/extension-registry.model';
import type { ExtensionTransformEntry } from '../extension/types/extension-transform-entry.type';
import { Generator } from '../generator/generator/generator';
import { Lexer } from '../lexer/lexer/lexer';
import { Parser } from '../parser/parser/parser';
import type { ASTNode } from '../parser/types/ast.type';
import { ASTNodeType } from '../parser/types/node.enum';
import { ImportNode } from '../parser/types/nodes/import-node.type';
import { TypeChecker } from '../type-checker/type-checker/type-checker';
import type { TypeCheckResult } from '../type-checker/types/type-checker-result.type';
import type { TypeCheckTolerantResult } from '../type-checker/types/type-checker-tolerant-result.type';
import type { CompileOptions } from '../types/compile-options.type';
import type { ComponentOrDirectiveMetadata } from '../types/component-or-directive-metadata.type';
import type { ContextCache } from '../types/context-cache.type';
import type { ScopeDeclaration } from '../types/scope-declaration.type';
import type { SymbolImport } from '../types/symbol-import.type';
import { formatErrorWithPrefix } from '../utils/catch-error-generation/catch-error-generation.utils';

/**
 * How many templates {@link parseTemplate} keeps the nodes of, the ones parsed last.
 */
const PARSED_TEMPLATES_SIZE = 16;

/**
 * The nodes of the templates parsed last, by their source, the one parsed or read last at the end (see
 * {@link parseTemplate}).
 *
 * N.B. Deliberate, for speed: a build parses each template several times, one step after the other (the modules it
 * imports, the render code, the type-check, the server code and its dependencies): the steps share the nodes of the last
 * templates parsed instead of parsing them again. The nodes are shared: never change them. Do not drop this cache, nor
 * let it grow without bound (the editor parses a new source at every change).
 */
const PARSED_TEMPLATES = new Map<string, ASTNode[]>();

/**
 * What separates the key of the extensions of a compilation from the source of the template in the key of
 * {@link PARSED_TEMPLATES}: a character no key of an extension holds, which a source may.
 */
const KEY_SEPARATOR = '\0';

/**
 * Compiles a template string into a Javascript render function body.
 *
 * Runs the three-stage pipeline:
 * 1. **Lexer** — tokenises the raw template text.
 * 2. **Parser** — transforms the token stream into an AST.
 * 3. **Render generator** — emits Javascript source lines from the AST.
 *
 * @param input - The raw HTML-like template source to compile.
 * @param options - The compilation options, selecting which outputs are produced.
 * @returns The compiled Javascript render functions, the type-check result, or both.
 */
export async function compile(input: string, options: Pick<CompileOptions, 'baseDir' | 'shadowingMembers' | 'reactiveMembers' | 'customElements' | 'ssr' | 'strictEvents' | 'security' | 'extensions' | 'cache'> & { tolerant: true }): Promise<TypeCheckTolerantResult>
export async function compile(input: string, options: Pick<CompileOptions, 'baseDir' | 'shadowingMembers' | 'reactiveMembers' | 'customElements' | 'ssr' | 'strictEvents' | 'security' | 'extensions' | 'cache'>): Promise<TypeCheckResult>
export async function compile(input: string, options: Omit<CompileOptions, 'baseDir'>): Promise<string>
export async function compile(input: string, options: CompileOptions): Promise<{ javascript: string; typescript: TypeCheckResult }>
export async function compile(input: string, options: CompileOptions): Promise<string | TypeCheckResult | { javascript: string; typescript: TypeCheckResult }> {
  const { baseDir, tolerant, templateDir, signals, shadowingMembers = [], reactiveMembers = signals, customElements = [], ssr, strictEvents, security, extensions, cache } = options;
  const nodes = parseTemplate(input, extensions);
  const importNodes = nodes.filter((node): node is ImportNode => node.type === ASTNodeType.Import);
  if (baseDir && signals) {
    const { metadatas, symbols } = await resolveTemplateImports(importNodes, baseDir, cache);
    const [javascript, typescript] = await Promise.all([
      generateJavascriptCode(input, transformTemplate(input, nodes, options), signals, shadowingMembers, customElements, withScopedMetadatas(cache, metadatas), symbols, extensions),
      typeCheckTemplate(input, nodes, metadatas, shadowingMembers, customElements, symbols, reactiveMembers, ssr, strictEvents, security?.rejectUnsafeBindings, extensions)
    ]);

    return {
      javascript,
      typescript
    }
  } else if (baseDir) {
    const { metadatas, symbols } = await resolveTemplateImports(importNodes, baseDir, cache);
    return await (tolerant ? typeCheckTemplateTolerant : typeCheckTemplate)(input, nodes, metadatas, shadowingMembers, customElements, symbols, reactiveMembers, ssr, strictEvents, security?.rejectUnsafeBindings, extensions);
  } else {
    const imports = templateDir ? await resolveTemplateImports(importNodes, templateDir, cache) : undefined;
    // Safe assertion! Overloads permit baseDir and signals not to be nullable simultaneously
    return await generateJavascriptCode(input, transformTemplate(input, nodes, options), signals!, shadowingMembers, customElements, imports ? withScopedMetadatas(cache, imports.metadatas) : cache, imports?.symbols, extensions);
  }
}
/**
 * Gives the cache of the generator the metadata the scopes the template imports hold (see `resolveTemplateImports`),
 * found by their qualified selector (`legacy:acme-button`, `@@legacy:tooltip`), which the cache of the project does not
 * know.
 *
 * @param cache - The cache of the project.
 * @param metadatas - The metadata the template imports.
 * @returns The cache, the one given when the template imports no scope.
 */
export function withScopedMetadatas(cache: ContextCache, metadatas: readonly ComponentOrDirectiveMetadata[]): ContextCache {
  const scoped = new Map<string, ComponentOrDirectiveMetadata>();
  for (let i = 0; i < metadatas.length; i++) {
    const metadata = metadatas[i];
    if (metadata.scope) {
      scoped.set(metadata.type === 'directive' ? `@@${metadata.selector}` : metadata.selector, metadata);
    }
  }

  if (!scoped.size) {
    return cache;
  }

  return {
    ...cache,
    getOrInsert: (key, path) => {
      const metadata = scoped.get(key);
      return metadata ? Promise.resolve(metadata) : cache.getOrInsert(key, path);
    }
  };
}

/**
 * Tokenises and parses a template into its AST, the first two stages of {@link compile}. The nodes of the last
 * templates parsed are kept: parsing one of them again gives the same nodes, which no caller may change.
 *
 * @param input - The raw HTML-like template source.
 * @param registry - The extensions, whose syntax the template may use. The nodes are kept by the extensions too: a template
 *   parsed with other ones is parsed again.
 * @returns The top-level AST nodes of the template.
 * @throws A `TemplateError` if the template cannot be tokenised or parsed.
 */
export function parseTemplate(input: string, registry?: ExtensionRegistry): ASTNode[] {
  // Without extensions the key is the source itself
  const key = registry && !registry.isEmpty ? `${registry.key}${KEY_SEPARATOR}${input}` : input;
  let nodes = PARSED_TEMPLATES.get(key);
  if (nodes) {
    // Moved to the end, as the template read last
    PARSED_TEMPLATES.delete(key);
  } else {
    nodes = parseTemplateAnew(input, registry);
    if (PARSED_TEMPLATES.size === PARSED_TEMPLATES_SIZE) {
      PARSED_TEMPLATES.delete(PARSED_TEMPLATES.keys().next().value!);
    }
  }

  PARSED_TEMPLATES.set(key, nodes);
  return nodes;
}

/**
 * Tokenises and parses a template, without the cache of {@link parseTemplate}: nodes of its own, which the caller may change.
 *
 * @param input - The raw HTML-like template source.
 * @param registry - The extensions, whose syntax the template may use.
 * @returns The top-level AST nodes of the template.
 * @throws A `TemplateError` if the template cannot be tokenised or parsed.
 */
function parseTemplateAnew(input: string, registry?: ExtensionRegistry): ASTNode[] {
  return new Parser(input, new Lexer(input, registry).tokenize(), registry).parse();
}

/**
 * Runs the transforms of the extensions (`CompilerExtension.transform`) over the nodes of a template, which the code of
 * both generators is then written from: `compile` and `compileServer` call it after the parsing, and the type-check and the
 * editor never do, so that they read the template as it is written.
 *
 * The transforms may change the nodes they are given, which the caches of {@link parseTemplate} share: they run on a
 * parse of their own. They run in the order of the registry, each over what the one before returned, and an error of one
 * is a `TemplateError` of the stage `Transform` when it carries the span it is about. Without an extension having one the
 * nodes given are returned as they are, nothing parsed again.
 *
 * @param input - The raw HTML-like template source.
 * @param nodes - The nodes {@link parseTemplate} gave for it.
 * @param options - The extensions, the options of the ones a tool configures, and where their warnings go.
 * @returns The nodes to generate the code of.
 * @throws A `TemplateError` if a transform throws.
 */
export function transformTemplate(input: string, nodes: ASTNode[], options: Pick<CompileOptions, 'extensions' | 'extensionOptions' | 'onWarning'>): ASTNode[] {
  const { extensions, extensionOptions, onWarning } = options;
  const entries: readonly ExtensionTransformEntry[] | undefined = extensions?.transforms;
  if (!entries?.length) {
    return nodes;
  }

  let transformed = parseTemplateAnew(input, extensions);
  for (let i = 0; i < entries.length; i++) {
    const { extension, transform } = entries[i];
    try {
      transformed = transform(transformed, { options: extensionOptions?.[extension], source: input, registry: extensions!, report: warning => onWarning?.(warning) });
    } catch (err) {
      throw formatErrorWithPrefix('Transform', input, err);
    }
  }

  return transformed;
}

/**
 * Generates the Javascript render functions from the parsed AST nodes.
 * @param input - The raw HTML-like template source to compile.
 * @param nodes - The parsed AST nodes from the template.
 * @param signals - Array of signal names to be used in the generated render function.
 * @param shadowingMembers - Class members named like a global identifier, which they shadow in the template.
 * @param customElements - Patterns of the tag names of the custom elements of other libraries.
 * @param cache - The cache of the metadata of the components and directives.
 * @param symbols - The symbols the template imports from modules, if they are resolved.
 * @param registry - The extensions of the compilation.
 * @returns A string containing the compiled Javascript render functions.
 */
async function generateJavascriptCode(input: string, nodes: ASTNode[], signals: string[], shadowingMembers: readonly string[], customElements: readonly string[], cache: ContextCache, symbols?: readonly SymbolImport[], registry?: ExtensionRegistry): Promise<string> {
  return await new Generator(input, nodes, cache, registry).generate(signals, shadowingMembers, customElements, symbols);
}

/**
 * Generates the type-checking result for the parsed AST nodes using the TypeChecker: the type-check stage of
 * {@link compile}, for callers resolving the metadata of the imported components and directives on their own.
 * @param input - The raw HTML-like template source to compile.
 * @param nodes - The parsed AST nodes from the template (see {@link parseTemplate}).
 * @param metadatas - Array of component and directive metadata extracted from the template.
 * @param shadowingMembers - Class members named like a global identifier, which they shadow in the template.
 * @param customElements - Patterns of the tag names of the custom elements of other libraries.
 * @param symbols - The symbols the template imports from modules, which are neither components nor directives.
 * @param reactiveMembers - Class members that can read a signal, which the conditions of an `@if` narrow (see `narrowSignals`).
 * @param ssr - Whether the server renders the template: `true` rejects the HTML the browser moves (see `checkNesting`), `false` the `@hydrate` and `@client` blocks; `undefined` when it is not known, or the component of the template renders only in the browser, and both pass.
 * @param strictEvents - Whether the names of the events the elements do not declare are checked, warning about them (see `findEventCheck`).
 * @param rejectUnsafeBindings - Whether binding a value to an attribute the browser runs, or lifting a restriction (`on*`, `srcdoc`, `sandbox`…) is an error (see `SecurityOptions`).
 * @param registry - The extensions, whose nodes their own functions type-check.
 * @returns A promise that resolves to the type-checking result.
 * @throws A `TemplateError` if the template fails type-checking with an error pointing to a part of it.
 */
export async function typeCheckTemplate(input: string, nodes: ASTNode[], metadatas: ComponentOrDirectiveMetadata[], shadowingMembers: readonly string[] = [], customElements: readonly string[] = [], symbols: readonly SymbolImport[] = [], reactiveMembers: readonly string[] = [], ssr?: boolean, strictEvents = true, rejectUnsafeBindings = true, registry?: ExtensionRegistry): Promise<TypeCheckResult> {
  return await new TypeChecker(input, nodes, registry).generate(metadatas, shadowingMembers, customElements, symbols, reactiveMembers, ssr, strictEvents, rejectUnsafeBindings);
}

/**
 * Generates the type-checking result like {@link typeCheckTemplate}, but a node failing type-checking does not
 * stop it: its error is collected and the other nodes are checked too, e.g. to report every use of a selector
 * that is not imported, for the callers reporting the problems of a template, like the editor tooling.
 * @param input - The raw HTML-like template source to compile.
 * @param nodes - The parsed AST nodes from the template (see {@link parseTemplate}).
 * @param metadatas - Array of component and directive metadata extracted from the template.
 * @param shadowingMembers - Class members named like a global identifier, which they shadow in the template.
 * @param customElements - Patterns of the tag names of the custom elements of other libraries.
 * @param symbols - The symbols the template imports from modules, which are neither components nor directives.
 * @param reactiveMembers - Class members that can read a signal, which the conditions of an `@if` narrow (see `narrowSignals`).
 * @param ssr - Whether the server renders the template: `true` rejects the HTML the browser moves (see `checkNesting`), `false` the `@hydrate` and `@client` blocks; `undefined` when it is not known, or the component of the template renders only in the browser, and both pass.
 * @param strictEvents - Whether the names of the events the elements do not declare are checked, warning about them (see `findEventCheck`).
 * @param rejectUnsafeBindings - Whether binding a value to an attribute the browser runs, or lifting a restriction (`on*`, `srcdoc`, `sandbox`…) is an error (see `SecurityOptions`).
 * @param registry - The extensions, whose nodes their own functions type-check.
 * @returns A promise that resolves to the type-checking result, with the errors of the nodes that failed.
 */
export async function typeCheckTemplateTolerant(input: string, nodes: ASTNode[], metadatas: ComponentOrDirectiveMetadata[], shadowingMembers: readonly string[] = [], customElements: readonly string[] = [], symbols: readonly SymbolImport[] = [], reactiveMembers: readonly string[] = [], ssr?: boolean, strictEvents = true, rejectUnsafeBindings = true, registry?: ExtensionRegistry): Promise<TypeCheckTolerantResult> {
  return await new TypeChecker(input, nodes, registry).generateTolerant(metadatas, shadowingMembers, customElements, symbols, reactiveMembers, ssr, strictEvents, rejectUnsafeBindings);
}

/**
 * Resolves what the `@import` statements of a template import: the metadata of the components and of the directives,
 * and the other symbols (functions, constants, enums, classes, types, namespaces). Exported for the generators of
 * other packages, which read the symbols the same way.
 *
 * A symbol that is a scope (`createScope`) gives, besides itself, a copy of the metadata of each component and
 * directive it holds, found by the selector qualified by the name of the scope (`legacy:acme-button`,
 * `legacy:tooltip`), which the template writes (see {@link resolveScopeMetadatas}).
 *
 * @param importNodes - The `@import` nodes of the template.
 * @param baseDir - Absolute path used to resolve relative import paths for `@import` nodes.
 * @param cache - The cache resolving the imports.
 * @returns The metadata of the components and directives, and the symbols, in the order they are imported.
 * @throws If a module can't be resolved, or a scope is not one the template can use.
 */
export async function resolveTemplateImports(importNodes: ImportNode[], baseDir: string, cache: Pick<ContextCache, 'getImport'>): Promise<{ metadatas: ComponentOrDirectiveMetadata[], symbols: SymbolImport[] }> {
  const resolutions = new Array<Promise<SymbolImport | ComponentOrDirectiveMetadata>>();

  for (let i = 0; i < importNodes.length; i++) {
    const { specifiers, path } = importNodes[i];
    for (let j = 0; j < specifiers.length; j++) {
      const specifier = specifiers[j];
      resolutions.push(cache.getImport(specifier.imported, specifier.local, baseDir, path).then(imported => (imported.type === 'symbol' ? { ...specifier, ...imported } : imported)));
    }
  }

  const metadatas = new Array<ComponentOrDirectiveMetadata>();
  const symbols = new Array<SymbolImport>();
  const resolved = await Promise.all(resolutions);
  let scopes: Map<string, string> | undefined;
  for (let i = 0; i < resolved.length; i++) {
    const imported = resolved[i];
    if (imported.type !== 'symbol') {
      metadatas.push(imported);
      continue;
    }

    symbols.push(imported);
    const { scope } = imported;
    if (scope) {
      const { name } = scope;
      const other = (scopes ??= new Map()).get(name);
      if (other !== undefined) {
        throw new Error(`${other} and ${imported.local} are both the scope "${name}": a template names each scope once, before its tags and its selectors`);
      }

      scopes.set(name, imported.local);
      metadatas.push(...await resolveScopeMetadatas(imported.local, scope, cache));
    }
  }

  return { metadatas, symbols };
}

/**
 * Resolves the components and the directives of a scope a template imports, as copies of their metadata found by the
 * selector qualified by the name of the scope, holding the scope (see `MetadataScope`).
 *
 * @param local - The name the template imports the scope with.
 * @param scope - What the module of the scope declares.
 * @param cache - The cache resolving the imports of the module of the scope.
 * @returns The copies, the components first.
 * @throws When an element of the scope is not a component, or a directive not a directive.
 */
export async function resolveScopeMetadatas(local: string, scope: ScopeDeclaration, cache: Pick<ContextCache, 'getImport'>): Promise<ComponentOrDirectiveMetadata[]> {
  const { name, elements, directives } = scope;
  const entries = elements.concat(directives);
  const resolved = await Promise.all(entries.map(({ imported, local, baseDir, path }) => cache.getImport(imported, local, baseDir, path)));
  const copies = new Array<ComponentOrDirectiveMetadata>(entries.length);
  for (let i = 0; i < entries.length; i++) {
    const { key, local: className, path } = entries[i];
    const metadata = resolved[i];
    const kind = i < elements.length ? 'component' : 'directive';
    if (metadata.type !== kind) {
      throw new Error(`${kind === 'component' ? 'Element' : 'Directive'} "${key}" of the scope "${name}" is ${className}, which is not a ${kind}`);
    }

    copies[i] = { ...metadata, selector: `${name}:${key}`, scope: { name, local, key, path } };
  }

  return copies;
}
