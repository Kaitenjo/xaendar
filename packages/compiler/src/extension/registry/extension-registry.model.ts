import type { Dictionary } from '@xaendar/types';
import { BUILTIN_ATTRIBUTE_NAMES } from '../../costants/builtin-attribute-names.constant';
import { BUILTIN_KEYWORDS } from '../../costants/builtin-keywords.constant';
import { BUILTIN_SIGNAL_MODULES } from '../../costants/builtin-signal-modules.constant';
import { EXTENSION_API_VERSION } from '../../costants/extension-api-version.constant';
import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { CompilerExtension } from '../types/compiler-extension.type';
import type { ExtensionBlock } from '../types/extension-block.type';
import type { ExtensionClientGeneratorFunction } from '../types/extension-client-generator-function.type';
import type { ExtensionDirectiveEntry } from '../types/extension-directive-entry.type';
import type { ExtensionDirective } from '../types/extension-directive.type';
import type { ExtensionEditor } from '../types/extension-editor.type';
import type { ExtensionElementEntry } from '../types/extension-element-entry.type';
import type { ExtensionKeywordProposal } from '../types/extension-keyword-proposal.type';
import type { ExtensionKeyword } from '../types/extension-keyword.type';
import type { ExtensionLayoutRule } from '../types/extension-layout-rule.type';
import type { ExtensionLexerStateFunction } from '../types/extension-lexer-state-function.type';
import type { ExtensionModuleCheckEntry } from '../types/extension-module-check-entry.type';
import type { ExtensionModuleTransformEntry } from '../types/extension-module-transform-entry.type';
import type { ExtensionParserFunction } from '../types/extension-parser-function.type';
import type { ExtensionRuntimeImport } from '../types/extension-runtime-import.type';
import type { ExtensionServerGeneratorFunction } from '../types/extension-server-generator-function.type';
import type { ExtensionTransformEntry } from '../types/extension-transform-entry.type';
import type { ExtensionTypeCheckFunction } from '../types/extension-type-check-function.type';
import type { ExtensionWalkFunction } from '../types/extension-walk-function.type';
import { assertSignalExports } from '../utils/signal-exports/signal-exports.utils';
import { getExtensionStateName } from '../utils/state-name/state-name.utils';

/**
 * The identifier of each extension object, so that two registries holding the same ones share the key of the caches of
 * parsed templates (see {@link ExtensionRegistry.key}), and two extensions of the same name and version do not.
 */
const EXTENSION_IDS = new WeakMap<CompilerExtension, number>();

/**
 * The identifier given to the next extension object.
 */
let nextExtensionId = 0;

/**
 * The extensions of a compilation, with the tables of every stage built from them: the lexer, the parser, the
 * type-check, both generators and the walker ask it for what an extension gives for a keyword, a token or a node. It is
 * built once (see `createRegistry`) and passed explicitly to every stage, never kept globally.
 *
 * Without extensions it changes nothing: every stage behaves as it does without a registry.
 */
export class ExtensionRegistry {
  /**
   * The extensions, in the order they are given.
   */
  public readonly extensions: readonly CompilerExtension[];
  /**
   * What identifies the set of extensions, for the caches keyed by what a compilation reads: empty without extensions, so
   * that their keys are the ones of a compilation without a registry.
   */
  public readonly key: string;
  /**
   * The keywords the extensions declare, by keyword.
   */
  private readonly _keywords = new Map<string, ExtensionKeyword>();
  /**
   * The blocks the extensions declare, by extension and kind.
   */
  private readonly _blocks = new Map<string, ExtensionBlock>();
  /**
   * The lexer states of the extensions, by qualified name.
   */
  private readonly _states = new Map<string, ExtensionLexerStateFunction>();
  /**
   * The extensions, by name.
   */
  private readonly _byName = new Map<string, CompilerExtension>();
  /**
   * The kinds of the nodes the extensions register, by extension.
   */
  private readonly _kinds = new Array<{ extension: CompilerExtension, kind: string }>();
  /**
   * The attribute names the extensions reserve, with the name of the extension reserving each.
   */
  private readonly _attributeNames = new Map<string, string>();
  /**
   * The extensions giving a function to the elements.
   */
  private readonly _elementExtensions = new Array<ExtensionElementEntry>();
  /**
   * The extensions giving a transform of the template.
   */
  private readonly _transforms = new Array<ExtensionTransformEntry>();
  /**
   * The extensions giving a transform of the modules of the project.
   */
  private readonly _moduleTransforms = new Array<ExtensionModuleTransformEntry>();
  /**
   * The extensions giving a check of the modules of the project.
   */
  private readonly _moduleChecks = new Array<ExtensionModuleCheckEntry>();
  /**
   * What the extensions know of the directives, by the name of their class.
   */
  private readonly _directives = new Map<string, ExtensionDirectiveEntry[]>();
  /**
   * The names of the exports that make a class member a signal, by module: the ones of core alone while no extension declares
   * any.
   */
  private _signalModules = BUILTIN_SIGNAL_MODULES;
  /**
   * What reads the start of a name reserved by an extension, `undefined` while none is.
   */
  private _attributeNamePattern: RegExp | undefined;

  /**
   * Whether the registry holds no extension.
   *
   * @returns `true` when it holds none.
   */
  public get isEmpty(): boolean {
    return !this.extensions.length;
  }

  /**
   * The extensions giving a function to the elements, in the order they are given.
   *
   * @returns The functions of each, with the name of the extension.
   */
  public get elementExtensions(): readonly ExtensionElementEntry[] {
    return this._elementExtensions;
  }

  /**
   * The extensions giving a transform of the template (`CompilerExtension.transform`), in the order they are given.
   *
   * @returns The transform of each, with the name of the extension.
   */
  public get transforms(): readonly ExtensionTransformEntry[] {
    return this._transforms;
  }

  /**
   * The extensions giving a transform of the modules of the project (`CompilerExtension.transformModule`), in the order they
   * are given.
   *
   * @returns The module transform of each, with the name of the extension.
   */
  public get moduleTransforms(): readonly ExtensionModuleTransformEntry[] {
    return this._moduleTransforms;
  }

  /**
   * The extensions giving a check of the modules of the project (`CompilerExtension.checkModule`), in the order they are given.
   *
   * @returns The check of each, with the name of the extension.
   */
  public get moduleChecks(): readonly ExtensionModuleCheckEntry[] {
    return this._moduleChecks;
  }

  /**
   * What the extensions know of the directives (`CompilerExtension.directives`), by the name of their class, in the order the
   * extensions are given: `findDirectiveEntries` tells the ones of a directive a template uses by its module too.
   *
   * @returns The directives, by class name.
   */
  public get directives(): ReadonlyMap<string, readonly ExtensionDirectiveEntry[]> {
    return this._directives;
  }

  /**
   * The names of the exports that make a class member a signal, by the module exporting them: the ones of
   * `@xaendar/reactivity`, of `@xaendar/core` and the ones the extensions declare (`CompilerExtension.signalModules`).
   *
   * @returns The names, by module.
   */
  public get signalModules(): ReadonlyMap<string, ReadonlySet<string>> {
    return this._signalModules;
  }

  /**
   * The lexer states of the extensions, by qualified name (see `getExtensionStateName`).
   *
   * @returns The states.
   */
  public get lexerStates(): ReadonlyMap<string, ExtensionLexerStateFunction> {
    return this._states;
  }

  /**
   * Builds the registry of a list of extensions.
   *
   * @param extensions - The extensions.
   * @throws When an extension is not valid: see `createRegistry`.
   */
  constructor(extensions: readonly CompilerExtension[]) {
    this.extensions = extensions;
    this.key = extensions.map(getExtensionKey).join('|');
    for (let i = 0; i < extensions.length; i++) {
      this._register(extensions[i]);
    }
  }

  /**
   * Finds the name an extension reserves at the start of the name of an attribute, whatever its case: the name alone, or
   * followed by a `.` (`tip`, `tip.title`).
   *
   * @param name - The name of the attribute, as written.
   * @returns The start of the name that is the reserved one, as written, `undefined` when no extension reserves it.
   */
  public findReservedAttributeName(name: string): string | undefined {
    return this._attributeNamePattern?.exec(name)?.[0];
  }

  /**
   * Finds what a keyword written after a `@` is, for the lexer.
   *
   * @param keyword - The keyword, without the `@`.
   * @returns What the extensions declare for it, `undefined` when none does.
   */
  public getKeyword(keyword: string): ExtensionKeyword | undefined {
    return this._keywords.get(keyword);
  }

  /**
   * Finds a block an extension declares.
   *
   * @param extension - The name of the extension.
   * @param kind - The kind of the node of the block.
   * @returns The block, `undefined` when the extension declares none of this kind.
   */
  public getBlock(extension: string, kind: string): ExtensionBlock | undefined {
    return this._blocks.get(`${extension}:${kind}`);
  }

  /**
   * Finds the parser function of a token of an extension.
   *
   * @param extension - The name of the extension.
   * @param kind - The kind of the token.
   * @returns The function, `undefined` when the extension gives none.
   */
  public getParser(extension: string, kind: string): ExtensionParserFunction | undefined {
    return this._byName.get(extension)?.parser?.[kind];
  }

  /**
   * Finds the type-check function of a node.
   *
   * @param node - The node.
   * @returns The function, `undefined` when its extension gives none.
   */
  public getTypeChecker({ extension, kind }: Pick<ExtensionNode, 'extension' | 'kind'>): ExtensionTypeCheckFunction | undefined {
    return this._byName.get(extension)?.typeCheck?.[kind];
  }

  /**
   * Finds the function generating the code of a node for the browser.
   *
   * @param node - The node.
   * @returns The function, `undefined` when its extension gives none.
   */
  public getClientGenerator({ extension, kind }: Pick<ExtensionNode, 'extension' | 'kind'>): ExtensionClientGeneratorFunction | undefined {
    return this._byName.get(extension)?.clientGenerator?.[kind];
  }

  /**
   * Finds the function generating the code of a node for the server.
   *
   * @param node - The node.
   * @returns The function, `undefined` when its extension gives none.
   */
  public getServerGenerator({ extension, kind }: Pick<ExtensionNode, 'extension' | 'kind'>): ExtensionServerGeneratorFunction | undefined {
    return this._byName.get(extension)?.serverGenerator?.[kind];
  }

  /**
   * Finds the function telling what a node holds.
   *
   * @param node - The node.
   * @returns The function, `undefined` when its extension gives none: the node is read as the generic parser writes it.
   */
  public getWalker({ extension, kind }: Pick<ExtensionNode, 'extension' | 'kind'>): ExtensionWalkFunction | undefined {
    return this._byName.get(extension)?.walk?.[kind];
  }

  /**
   * Tells whether a node needs the browser: an extension saying nothing of it, or one the registry does not know,
   * counts as interactive.
   *
   * @param node - The node.
   * @returns `true` when it needs the browser.
   */
  public isInteractive(node: ExtensionNode): boolean {
    const usage = this._byName.get(node.extension)?.usage?.[node.kind];
    return (typeof usage === 'function' ? usage(node) : usage) !== 'static';
  }

  /**
   * Lists the helpers the generated code of the extensions names.
   *
   * @param target - Whether the code is the one of the browser or of the server.
   * @param used - The kinds of the nodes the template holds, by the name of their extension: the helpers of the
   *   extensions it holds none of are left out, and the ones of an import naming kinds (`ExtensionRuntimeImport.kinds`)
   *   when it holds none of them. Every extension when omitted.
   * @returns The imports, in the order of the extensions.
   */
  public getRuntimeImports(target: 'client' | 'server', used?: ReadonlyMap<string, ReadonlySet<string>>): ExtensionRuntimeImport[] {
    const imports = new Array<ExtensionRuntimeImport>();
    for (let i = 0; i < this.extensions.length; i++) {
      const { name, runtimeImports } = this.extensions[i];
      const kinds = used?.get(name);
      if (used && !kinds) {
        continue;
      }

      imports.push(...(runtimeImports?.[target] ?? []).filter(entry => !kinds || !entry.kinds || entry.kinds.some(kind => kinds.has(kind))));
    }

    return imports;
  }

  /**
   * Lists the keywords the editor proposes: the ones the extensions describe, and the ones of their blocks and branches
   * they leave out.
   *
   * @returns The keywords, with the name of the extension.
   */
  public getEditorKeywords(): ExtensionKeywordProposal[] {
    const keywords = new Array<ExtensionKeywordProposal>();
    for (const { extension, keyword, role, parents } of this._keywords.values()) {
      const described = this._byName.get(extension)?.editor?.keywords?.find(entry => entry.keyword === keyword);
      const inside = role === 'branch' && this._blocks.get(`${extension}:${parents![0]}`)!.body === 'branches';
      keywords.push({ extension, context: role === 'block' ? 'content' : inside ? { inside: parents! } : { after: parents! }, ...described, keyword });
    }

    return keywords;
  }

  /**
   * Finds what an extension gives the editor: the functions the language server asks for the hover, the definition and
   * the semantic tokens of its nodes.
   *
   * @param extension - The name of the extension.
   * @returns What the extension describes for the editor, `undefined` when the registry holds no such extension or it
   *   gives the editor nothing.
   */
  public getEditor(extension: string): ExtensionEditor | undefined {
    return this._byName.get(extension)?.editor;
  }

  /**
   * Finds the kinds of the blocks a branch belongs to: the ones that declare it, which follow their content or hold it
   * between their braces.
   *
   * @param extension - The name of the extension.
   * @param kind - The kind of the token of the branch.
   * @returns The kinds of the blocks, none when the extension declares no branch of this kind.
   */
  public getBranchParents(extension: string, kind: string): readonly string[] {
    for (const entry of this._keywords.values()) {
      if (entry.role === 'branch' && entry.extension === extension && entry.kind === kind) {
        return entry.parents!;
      }
    }

    return [];
  }

  /**
   * Finds how the formatter lays out a block an extension declares: the one the extension describes for a block reading
   * its own lexer states, else the one of the block the generic lexer reads.
   *
   * @param keyword - The keyword of the block.
   * @returns The rule, `undefined` for a block the formatter cannot read.
   */
  public getLayoutRule(keyword: string): ExtensionLayoutRule | undefined {
    const entry = this._keywords.get(keyword);
    if (entry?.role !== 'block') {
      return undefined;
    }

    const described = this._byName.get(entry.extension)?.editor?.layout?.[keyword];
    if (described || entry.state) {
      return described;
    }

    const { branches, body } = this._blocks.get(`${entry.extension}:${entry.kind}`)!;
    return { parameters: entry.parameters, branches, body };
  }

  /**
   * Checks that every node the extensions register has its function for the server, which only the registry of a server
   * generator needs (see `createRegistry`).
   *
   * @throws When an extension registers a node it gives no function for the server for.
   */
  public assertServerStages(): void {
    for (let i = 0; i < this._kinds.length; i++) {
      const { extension, kind } = this._kinds[i];
      if (!extension.serverGenerator?.[kind]) {
        throw new Error(`Extension "${extension.name}" registers the node "${kind}" without a generator for the server: add serverGenerator.${kind}, or the template cannot be rendered on the server`);
      }
    }
  }

  /**
   * Registers an extension: checks it and fills the tables with what it declares.
   *
   * @param extension - The extension.
   * @throws When it is not valid.
   */
  private _register(extension: CompilerExtension): void {
    const { name, apiVersion, lexer } = extension;
    if (typeof name !== 'string' || !name || name.includes(':')) {
      throw new Error(`An extension needs a name, with no colon: the name of its package, e.g. name: '@acme/fake'`);
    }

    if (apiVersion !== EXTENSION_API_VERSION) {
      throw new Error(`Extension "${name}" is written for the API ${apiVersion} of the compiler, which provides the API ${EXTENSION_API_VERSION}: update the extension, or the compiler`);
    }

    if (this._byName.has(name)) {
      throw new Error(`Two extensions are named "${name}": a project lists each extension once`);
    }

    this._byName.set(name, extension);
    const states = Object.keys(lexer?.states ?? {});
    for (let i = 0; i < states.length; i++) {
      this._registerState(extension, states[i]);
    }

    const blocks = lexer?.blocks ?? [];
    for (let i = 0; i < blocks.length; i++) {
      this._registerBlock(extension, blocks[i]);
    }

    this._registerKinds(extension);
    this._registerElement(extension);
    this._registerSignalModules(extension);
    this._registerDirectives(extension);
    this._registerModuleCheck(extension);
    if (extension.transform !== undefined) {
      if (typeof extension.transform !== 'function') {
        throw new Error(`Extension "${name}" gives a transform that is not a function: write transform(ast, context) { return ast; }`);
      }

      this._transforms.push({ extension: name, transform: extension.transform });
    }

    if (extension.transformModule !== undefined) {
      if (typeof extension.transformModule !== 'function') {
        throw new Error(`Extension "${name}" gives a module transform that is not a function: write transformModule(module, context) { return undefined; }`);
      }

      this._moduleTransforms.push({ extension: name, transformModule: extension.transformModule });
    }

    for (const imports of [extension.runtimeImports?.client, extension.runtimeImports?.server]) {
      for (let i = 0; i < (imports?.length ?? 0); i++) {
        if (!imports![i].module) {
          throw new Error(`Extension "${name}" imports helpers from no module: runtimeImports takes entries as { module: '@acme/fake/runtime', names: ['_shout'] }`);
        }
      }
    }
  }

  /**
   * Registers what an extension adds to the elements: the attribute names it reserves, and its functions.
   *
   * @param extension - The extension.
   * @throws When a name is not valid, or the compiler or an extension reserves it already.
   */
  private _registerElement(extension: CompilerExtension): void {
    const { name, element } = extension;
    if (!element) {
      return;
    }

    const names = element.names ?? [];
    for (let i = 0; i < names.length; i++) {
      const attribute = names[i];
      if (!/^[a-z][a-z0-9-]*$/.test(attribute)) {
        throw new Error(`Extension "${name}" reserves the attribute "${attribute}": a name is written with lower case letters, digits and -, starting with a letter, e.g. element: { names: ['tip'] }, which reserves tip and tip.title`);
      }

      if (BUILTIN_ATTRIBUTE_NAMES.includes(attribute)) {
        throw new Error(`Extension "${name}" reserves the attribute "${attribute}", which the compiler uses already: name it another way, e.g. my${attribute}`);
      }

      const other = this._attributeNames.get(attribute);
      if (other !== undefined) {
        throw new Error(`Extension "${name}" reserves the attribute "${attribute}", which the extension "${other}" reserves already: an attribute belongs to one extension`);
      }

      this._attributeNames.set(attribute, name);
    }

    if (names.length) {
      this._attributeNamePattern = new RegExp(`^(?:${[...this._attributeNames.keys()].join('|')})(?=\\.|$)`, 'i');
    }

    if (element.attributes || element.content) {
      this._elementExtensions.push({ extension: name, attributes: element.attributes, content: element.content });
    }
  }

  /**
   * Registers what an extension knows of the directives.
   *
   * @param extension - The extension.
   * @throws When a directive names no module or no class, gives nothing, or is declared twice.
   */
  private _registerDirectives({ name, directives }: CompilerExtension): void {
    if (directives === undefined) {
      return;
    }

    const example = `write directives: [{ module: '@acme/links', name: 'LinkDirective', check(argument, context) { … } }]`;
    if (!Array.isArray(directives)) {
      throw new Error(`Extension "${name}" gives directives that is not a list: ${example}`);
    }

    for (let i = 0; i < directives.length; i++) {
      const directive: ExtensionDirective = directives[i];
      const { module, name: className, check, editor } = directive;
      if (typeof module !== 'string' || !module || typeof className !== 'string' || !className) {
        throw new Error(`Extension "${name}" describes a directive without the module and the name of its class, which tell it from another one with the same selector: ${example}`);
      }

      if (check === undefined ? !editor : typeof check !== 'function') {
        throw new Error(`Extension "${name}" describes the directive ${className} of ${module} with ${check === undefined ? 'nothing' : 'a check that is not a function'}: ${example}, or give it an editor`);
      }

      let entries = this._directives.get(className);
      if (!entries) {
        entries = [];
        this._directives.set(className, entries);
      }

      if (entries.some(entry => entry.extension === name && entry.directive.module === module)) {
        throw new Error(`Extension "${name}" describes the directive ${className} of ${module} twice: gather what it knows of it in one entry`);
      }

      entries.push({ extension: name, directive });
    }
  }

  /**
   * Registers the check of the modules of an extension.
   *
   * @param extension - The extension.
   * @throws When the check is not a function, or the modules it cares about are not a list of names, or come without a check.
   */
  private _registerModuleCheck({ name, checkModule, checkModuleImports: imports }: CompilerExtension): void {
    if (checkModule === undefined && imports === undefined) {
      return;
    }

    if (typeof checkModule !== 'function') {
      throw new Error(`Extension "${name}" gives a module check that is not a function: write checkModule(module, context) { context.report({ message, span, severity: 'error' }); }`);
    }

    if (imports !== undefined && (!Array.isArray(imports) || !imports.length || !imports.every(module => typeof module === 'string' && module))) {
      throw new Error(`Extension "${name}" gives checkModuleImports that is not a list of modules: write checkModuleImports: ['@acme/links'], or leave it out to check every module`);
    }

    this._moduleChecks.push({ extension: name, checkModule, imports });
  }

  /**
   * Registers the exports of the modules an extension declares as signals: the ones of a module several extensions declare
   * are read together.
   *
   * @param extension - The extension.
   * @throws When a declaration names no module, or its lists cannot be read.
   */
  private _registerSignalModules({ name, signalModules }: CompilerExtension): void {
    if (signalModules === undefined) {
      return;
    }

    if (!Array.isArray(signalModules)) {
      throw new Error(`Extension "${name}" gives signalModules that is not a list: write signalModules: [{ module: '@acme/store', functions: ['store'] }]`);
    }

    const modules = new Map(this._signalModules);
    for (let i = 0; i < signalModules.length; i++) {
      const declaration = signalModules[i];
      const { module, functions = [], types = [] } = declaration;
      if (typeof module !== 'string' || !module) {
        throw new Error(`Extension "${name}" declares signals of no module: signalModules takes entries as { module: '@acme/store', functions: ['store'] }`);
      }

      assertSignalExports(declaration, `The signals extension "${name}" declares of ${module}`);
      modules.set(module, new Set([...modules.get(module) ?? [], ...functions, ...types]));
    }

    this._signalModules = modules;
  }

  /**
   * Registers a lexer state of an extension.
   *
   * @param extension - The extension.
   * @param state - The name of the state.
   * @throws When the name holds a colon, which qualified names separate the extension with.
   */
  private _registerState(extension: CompilerExtension, state: string): void {
    if (!state || state.includes(':')) {
      throw new Error(`Extension "${extension.name}" names a lexer state "${state}": a state is named with no colon, e.g. states: { count }, which the lexer reaches as ${getExtensionStateName(extension.name, 'count')}`);
    }

    this._states.set(getExtensionStateName(extension.name, state), extension.lexer!.states![state]!);
  }

  /**
   * Registers the keyword of a block of an extension, and the ones of its branches.
   *
   * @param extension - The extension.
   * @param block - The block.
   * @throws When a keyword is not valid or is already declared, or the lexer state the block names is not declared.
   */
  private _registerBlock(extension: CompilerExtension, block: ExtensionBlock): void {
    const { name } = extension;
    const kind = block.kind ?? block.keyword;
    let state: string | undefined;
    if (block.state !== undefined) {
      state = getExtensionStateName(name, block.state);
      if (!this._states.has(state)) {
        throw new Error(`Extension "${name}" reads @${block.keyword} with the lexer state "${block.state}", which it does not declare: add it to lexer.states`);
      }
    }

    if (block.body === 'branches' && (block.parameters ?? 'required') !== 'required') {
      throw new Error(`Extension "${name}" declares @${block.keyword} with its branches between its braces and ${block.parameters === 'none' ? 'no' : 'optional'} parameters: a block of branches takes its parameters, e.g. { keyword: '${block.keyword}', body: 'branches' }`);
    }

    if (block.body === 'branches' && !block.branches?.length) {
      throw new Error(`Extension "${name}" declares @${block.keyword} with its branches between its braces and no branch: declare them, e.g. { keyword: '${block.keyword}', body: 'branches', branches: [{ keyword: 'other', required: true }] }`);
    }

    this._registerKeyword({ extension: name, keyword: block.keyword, kind, role: 'block', parameters: block.parameters ?? 'required', state });
    this._blocks.set(`${name}:${kind}`, block);
    const branches = block.branches ?? [];
    for (let i = 0; i < branches.length; i++) {
      const { keyword, kind: branchKind = keyword, parameters = 'none' } = branches[i];
      // The `@case` is the keyword of the compiler, which its lexer reads: a block of branches declares it, no keyword is added
      if (keyword === 'case' && block.body === 'branches') {
        continue;
      }

      this._registerKeyword({ extension: name, keyword, kind: branchKind, role: 'branch', parameters, parents: [kind] });
    }
  }

  /**
   * Registers a keyword.
   *
   * @param entry - The keyword.
   * @throws When it is not a word of lower case letters, or the compiler or an extension declares it already.
   */
  private _registerKeyword(entry: ExtensionKeyword): void {
    const { extension, keyword } = entry;
    if (!/^[a-z]+$/.test(keyword)) {
      throw new Error(`Extension "${extension}" declares the keyword "${keyword}": a keyword is a word of lower case letters, e.g. { keyword: 'plural' }, written @plural`);
    }

    if (BUILTIN_KEYWORDS.includes(keyword)) {
      throw new Error(`Extension "${extension}" declares the keyword @${keyword}, which the compiler uses already: name it another way, e.g. @my${keyword}`);
    }

    const other = this._keywords.get(keyword);
    if (other) {
      // A branch two blocks of the extension declare alike (the `@other` of a `@plural` and of a `@select`) belongs to both
      if (other.extension === extension && other.role === 'branch' && entry.role === 'branch' && other.kind === entry.kind && other.parameters === entry.parameters && !other.parents!.includes(entry.parents![0])) {
        other.parents!.push(entry.parents![0]);
        return;
      }

      throw new Error(`Extension "${extension}" declares the keyword @${keyword}, which the extension "${other.extension}" declares already: a keyword belongs to one extension`);
    }

    this._keywords.set(keyword, entry);
  }

  /**
   * Registers the kinds of the nodes of an extension, and checks that each one can be parsed, type-checked and generated for
   * the browser.
   *
   * @param extension - The extension.
   * @throws When a node lacks one of these stages.
   */
  private _registerKinds(extension: CompilerExtension): void {
    const { name, parser, typeCheck, clientGenerator, serverGenerator } = extension;
    const kinds = new Set<string>();
    for (const block of extension.lexer?.blocks ?? []) {
      kinds.add(block.kind ?? block.keyword);
    }

    for (const stage of [typeCheck, clientGenerator, serverGenerator] as Array<Dictionary<string, unknown> | undefined>) {
      for (const kind of Object.keys(stage ?? {})) {
        kinds.add(kind);
      }
    }

    for (const kind of kinds) {
      const block = this._blocks.get(`${name}:${kind}`);
      if (!parser?.[kind] && (!block || block.state !== undefined)) {
        throw new Error(`Extension "${name}" registers the node "${kind}" without a parser: declare a block of this kind in lexer.blocks, or add parser.${kind}`);
      }

      if (!typeCheck?.[kind]) {
        throw new Error(`Extension "${name}" registers the node "${kind}" without a type-check: add typeCheck.${kind}`);
      }

      if (!clientGenerator?.[kind]) {
        throw new Error(`Extension "${name}" registers the node "${kind}" without a generator for the browser: add clientGenerator.${kind}`);
      }

      this._kinds.push({ extension, kind });
    }
  }
}

/**
 * Gives the key of an extension, which tells two extensions of the same name and version apart by identity.
 *
 * @param extension - The extension.
 * @returns The key.
 */
function getExtensionKey(extension: CompilerExtension): string {
  let id = EXTENSION_IDS.get(extension);
  if (id === undefined) {
    id = nextExtensionId++;
    EXTENSION_IDS.set(extension, id);
  }

  return `${extension.name}@${extension.apiVersion}#${id}`;
}
