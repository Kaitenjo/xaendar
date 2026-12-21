import type { Dictionary } from '@xaendar/types';
import { BUILTIN_KEYWORDS } from '../../costants/builtin-keywords.constant';
import { EXTENSION_API_VERSION } from '../../costants/extension-api-version.constant';
import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { CompilerExtension } from '../types/compiler-extension.type';
import type { ExtensionBlock } from '../types/extension-block.type';
import type { ExtensionClientGeneratorFunction } from '../types/extension-client-generator-function.type';
import type { ExtensionEditor } from '../types/extension-editor.type';
import type { ExtensionKeyword } from '../types/extension-keyword.type';
import type { ExtensionKeywordProposal } from '../types/extension-keyword-proposal.type';
import type { ExtensionLayoutRule } from '../types/extension-layout-rule.type';
import type { ExtensionLexerStateFunction } from '../types/extension-lexer-state-function.type';
import type { ExtensionParserFunction } from '../types/extension-parser-function.type';
import type { ExtensionRuntimeImport } from '../types/extension-runtime-import.type';
import type { ExtensionServerGeneratorFunction } from '../types/extension-server-generator-function.type';
import type { ExtensionTypeCheckFunction } from '../types/extension-type-check-function.type';
import type { ExtensionWalkFunction } from '../types/extension-walk-function.type';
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
   * Whether the registry holds no extension.
   *
   * @returns `true` when it holds none.
   */
  public get isEmpty(): boolean {
    return !this.extensions.length;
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
   * @param used - The names of the extensions the template holds a node of: the helpers of the others are left out.
   *   Every extension when omitted.
   * @returns The imports, in the order of the extensions.
   */
  public getRuntimeImports(target: 'client' | 'server', used?: ReadonlySet<string>): ExtensionRuntimeImport[] {
    const imports = new Array<ExtensionRuntimeImport>();
    for (let i = 0; i < this.extensions.length; i++) {
      const { name, runtimeImports } = this.extensions[i];
      if (!used || used.has(name)) {
        imports.push(...runtimeImports?.[target] ?? []);
      }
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
    for (const { extension, keyword, role, parent } of this._keywords.values()) {
      const described = this._byName.get(extension)?.editor?.keywords?.find(entry => entry.keyword === keyword);
      keywords.push({ extension, context: role === 'block' ? 'content' : { after: parent! }, ...described, keyword });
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
   * Finds the kind of the block a branch follows.
   *
   * @param extension - The name of the extension.
   * @param kind - The kind of the token of the branch.
   * @returns The kind of the block, `undefined` when the extension declares no branch of this kind.
   */
  public getBranchParent(extension: string, kind: string): string | undefined {
    for (const entry of this._keywords.values()) {
      if (entry.role === 'branch' && entry.extension === extension && entry.kind === kind) {
        return entry.parent;
      }
    }

    return undefined;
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

    const { branches } = this._blocks.get(`${entry.extension}:${entry.kind}`)!;
    return { parameters: entry.parameters, branches };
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
    for (const imports of [extension.runtimeImports?.client, extension.runtimeImports?.server]) {
      for (let i = 0; i < (imports?.length ?? 0); i++) {
        if (!imports![i].module) {
          throw new Error(`Extension "${name}" imports helpers from no module: runtimeImports takes entries as { module: '@acme/fake/runtime', names: ['_shout'] }`);
        }
      }
    }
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

    this._registerKeyword({ extension: name, keyword: block.keyword, kind, role: 'block', parameters: block.parameters ?? 'required', state });
    this._blocks.set(`${name}:${kind}`, block);
    const branches = block.branches ?? [];
    for (let i = 0; i < branches.length; i++) {
      const { keyword, kind: branchKind = keyword, parameters = 'none' } = branches[i];
      this._registerKeyword({ extension: name, keyword, kind: branchKind, role: 'branch', parameters, parent: kind });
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
