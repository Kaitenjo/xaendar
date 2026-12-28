import type { ASTNode, ComponentOrDirectiveMetadata, ExtensionRegistry, SymbolImport, TypeCheckResult } from '@xaendar/compiler';
import type { LanguageService } from 'typescript';
import type { TemplateImport } from './template-import.type';

/**
 * The result of the analysis of a template that could be parsed (see {@link analyzeTemplate}), whose `errors`
 * may not be empty.
 */
export type TemplateAnalysis = {
  /**
   * The path of the template.
   */
  readonly templatePath: string;
  /**
   * The source of the template analyzed.
   */
  readonly source: string;
  /**
   * The top-level nodes of the template.
   */
  readonly ast: readonly ASTNode[];
  /**
   * The components and directives imported by the template.
   */
  readonly imports: readonly TemplateImport[];
  /**
   * The metadata of the components and directives imported by the template.
   */
  readonly metadatas: readonly ComponentOrDirectiveMetadata[];
  /**
   * The other symbols imported by the template: functions, constants, enums, classes, types, namespaces.
   */
  readonly symbols: readonly SymbolImport[];
  /**
   * The compiler extensions the template was analyzed with, which every later reading of its nodes (hover, definition,
   * semantic tokens, diagnostics, imports) takes: `undefined` for a project without any.
   */
  readonly registry?: ExtensionRegistry;
  /**
   * The members of the component named like a global identifier, which they shadow in the template.
   */
  readonly shadowingMembers: readonly string[];
  /**
   * Whether the project renders on the server, as the nearest `xaendar.json` declares it, `undefined` without the file.
   */
  readonly ssr: boolean | undefined;
  /**
   * The errors of the template that don't prevent the analysis: the modules and symbols of the `@import` statements
   * that cannot be resolved, and the nodes failing type-checking, which the type-check body leaves out. A
   * `TemplateError` when the error points to a part of the template.
   */
  readonly errors: readonly Error[];
  /**
   * The type-check body generated from the template, with the table mapping it to the template.
   */
  readonly typeCheck: TypeCheckResult;
  /**
   * The path of the shim wrapping the type-check body.
   */
  readonly shimPath: string;
  /**
   * The line of the shim the type-check body starts at.
   */
  readonly bodyLineOffset: number;
  /**
   * The LanguageService of the project the template belongs to, which sees the shim.
   */
  readonly languageService: LanguageService;
  /**
   * The paths of the files whose change may change the analysis: the files of the components using the template,
   * of the components and directives it imports, and of their base classes, and the templates of the components of the
   * project it uses, whose parts its `exportparts` read.
   */
  readonly dependencies: ReadonlySet<string>;
};
