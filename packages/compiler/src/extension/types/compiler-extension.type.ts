import type { Dictionary } from '@xaendar/types';
import type { ExtensionClientGeneratorFunction } from './extension-client-generator-function.type';
import type { ExtensionDirective } from './extension-directive.type';
import type { ExtensionEditor } from './extension-editor.type';
import type { ExtensionElement } from './extension-element.type';
import type { ExtensionLexer } from './extension-lexer.type';
import type { ExtensionModuleCheckFunction } from './extension-module-check-function.type';
import type { ExtensionModuleTransformFunction } from './extension-module-transform-function.type';
import type { ExtensionParserFunction } from './extension-parser-function.type';
import type { ExtensionRuntimeImports } from './extension-runtime-imports.type';
import type { ExtensionServerGeneratorFunction } from './extension-server-generator-function.type';
import type { ExtensionSignalModule } from './extension-signal-module.type';
import type { ExtensionTransformFunction } from './extension-transform-function.type';
import type { ExtensionTypeCheckFunction } from './extension-type-check-function.type';
import type { ExtensionUsage } from './extension-usage.type';
import type { ExtensionWalkFunction } from './extension-walk-function.type';

/**
 * An extension of the compiler, which a project gets from a package (see `defineExtension`): the syntax it adds to
 * templates, and the code of every stage handling it. Each stage keys its functions by the kind of the nodes (or of the
 * tokens, for the parser) it handles; the nodes of an extension are strings (`type: 'extension'`, `extension`, `kind`),
 * so that the closed enums of the compiler stay as they are.
 *
 * Keeping the client and the server generator of a node consistent is up to the extension: the compiler checks only that
 * every node it registers has every stage (see `createRegistry`).
 *
 * The language server loads the module of an extension from the project, with a dynamic `import()` in its own process, and
 * bundles its own copy of TypeScript: an extension must not import `typescript` (the nodes it handles carry the
 * expressions already parsed).
 */
export type CompilerExtension = {
  /**
   * The name of the extension, unique among the ones of a project: the name of its package.
   */
  name: string;
  /**
   * The version of the API of the compiler the extension is written against (`EXTENSION_API_VERSION`).
   */
  apiVersion: number;
  /**
   * The blocks it adds to the syntax of a template, and the lexer states of its own.
   */
  lexer?: ExtensionLexer;
  /**
   * The parser functions of the tokens it emits, by kind: a block declared by the lexer without one is read by the
   * generic parser.
   */
  parser?: Dictionary<string, ExtensionParserFunction>;
  /**
   * The attributes it reserves on the elements, and what it checks of their content.
   */
  element?: ExtensionElement;
  /**
   * Transforms the nodes of a template before both generators write its code, when the options of the compilation have an
   * entry for the extension (`CompileOptions.extensionOptions`): the type-check and the editor never run it.
   */
  transform?: ExtensionTransformFunction;
  /**
   * Transforms the TypeScript and JavaScript modules of the project (never the templates) when the options of the build have
   * an entry for the extension: the tool gives it the code and TypeScript, and takes back the new code with its source map.
   * `@xaendar/i18n` replaces `msg` with it.
   */
  transformModule?: ExtensionModuleTransformFunction;
  /**
   * Checks the TypeScript and JavaScript modules of the project (never the templates nor the ones of a package) without
   * changing them, in a build and in the dev server, once for each version of a module: the build needs no options for the
   * extension, unlike `transformModule`. The editor runs it on the component files.
   */
  checkModule?: ExtensionModuleCheckFunction;
  /**
   * The modules `checkModule` cares about (`['@acme/links']`): only the files writing the name of one between quotes, as an
   * import does, are checked. Every file of the project is without it.
   */
  checkModuleImports?: readonly string[];
  /**
   * What it knows of the directives of its package, which their types cannot say: the values an argument takes, what the
   * editor proposes and shows for them.
   */
  directives?: readonly ExtensionDirective[];
  /**
   * What type-checks each kind of node, by kind.
   */
  typeCheck?: Dictionary<string, ExtensionTypeCheckFunction>;
  /**
   * What generates the code of each kind of node for the browser, by kind.
   */
  clientGenerator?: Dictionary<string, ExtensionClientGeneratorFunction>;
  /**
   * What generates the code of each kind of node for the server, by kind.
   */
  serverGenerator?: Dictionary<string, ExtensionServerGeneratorFunction>;
  /**
   * What each kind of node holds, by kind, for the nodes the generic parser does not give the shape of.
   */
  walk?: Dictionary<string, ExtensionWalkFunction>;
  /**
   * Whether each kind of node needs the browser, by kind.
   */
  usage?: Dictionary<string, ExtensionUsage>;
  /**
   * The helpers its generated code names.
   */
  runtimeImports?: ExtensionRuntimeImports;
  /**
   * The modules whose exports make a class member a signal, besides `@xaendar/reactivity` and `@xaendar/core`: a member initialised with one of
   * their functions, or typed as one of their types, is a signal for the templates. A package that declares nothing else
   * writes them in its `package.json` (`"xaendar": { "signals": { "functions": ["httpResource"] } }`), and ships no extension.
   */
  signalModules?: readonly ExtensionSignalModule[];
  /**
   * What it gives the editor tooling.
   */
  editor?: ExtensionEditor;
};
