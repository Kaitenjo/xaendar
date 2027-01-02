import type { ApiPackage } from '../api.data';
import { CHECK, COMPILE_CATALOG, EXTRACT, NAME_MESSAGES, XLIFF } from './i18n-compiler.snippets';

/**
 * The symbols of `@xaendar/i18n/compiler`.
 */
export const I18N_COMPILER_API: ApiPackage = {
  name: '@xaendar/i18n/compiler',
  symbols: [
    {
      name: 'i18nExtension',
      kind: 'constant',
      signature: 'const i18nExtension: CompilerExtension',
      guides: ['tools/internationalization', 'tools/compiler-extensions']
    },
    {
      name: 'I18N_EXTENSION_NAME',
      kind: 'constant',
      signature: 'const I18N_EXTENSION_NAME: \'@xaendar/i18n\'',
      guides: ['tools/internationalization']
    },
    {
      name: 'extractMessages',
      kind: 'function',
      signature: 'function extractMessages(ast: readonly ASTNode[], registry?: ExtensionRegistry): I18nMessage[]',
      members: [
        { name: 'ast', group: 'parameters', signature: 'ast: readonly ASTNode[]' },
        { name: 'registry', group: 'parameters', signature: 'registry?: ExtensionRegistry' }
      ],
      usage: [{ key: 'extract', snippets: [EXTRACT] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'extractCodeMessages',
      kind: 'function',
      signature: 'function extractCodeMessages(code: string, fileName: string, typescript: ExtensionTypescript): I18nMessage[]',
      members: [
        { name: 'code', group: 'parameters', signature: 'code: string' },
        { name: 'fileName', group: 'parameters', signature: 'fileName: string' },
        { name: 'typescript', group: 'parameters', signature: 'typescript: ExtensionTypescript' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'findConflictingMessages',
      kind: 'function',
      signature: 'function findConflictingMessages(messages: readonly I18nMessage[]): string[]',
      members: [
        { name: 'messages', group: 'parameters', signature: 'messages: readonly I18nMessage[]' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'getI18nData',
      kind: 'function',
      signature: 'function getI18nData(element: Pick<ElementNode, \'extensions\'>): I18nElementData | undefined',
      members: [
        { name: 'element', group: 'parameters', signature: 'element: Pick<ElementNode, \'extensions\'>' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'parseMessage',
      kind: 'function',
      signature: 'function parseMessage(text: string, id?: string): readonly MessageNode[]',
      members: [
        { name: 'text', group: 'parameters', signature: 'text: string' },
        { name: 'id', group: 'parameters', signature: 'id?: string' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'checkTranslation',
      kind: 'function',
      signature: 'function checkTranslation(sourceMessage: string, translation: string): readonly TranslationProblem[]',
      members: [
        { name: 'sourceMessage', group: 'parameters', signature: 'sourceMessage: string' },
        { name: 'translation', group: 'parameters', signature: 'translation: string' }
      ],
      usage: [{ key: 'check', snippets: [CHECK] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'compileCatalog',
      kind: 'function',
      signature: 'function compileCatalog(catalog: Readonly<Record<string, string>>, names?: Readonly<Record<string, string>>): CompiledCatalog',
      members: [
        { name: 'catalog', group: 'parameters', signature: 'catalog: Readonly<Record<string, string>>' },
        { name: 'names', group: 'parameters', signature: 'names?: Readonly<Record<string, string>>' }
      ],
      usage: [{ key: 'compile', snippets: [COMPILE_CATALOG] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'nameMessages',
      kind: 'function',
      signature: 'function nameMessages(catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>): Readonly<Record<string, string>>',
      members: [
        { name: 'catalogs', group: 'parameters', signature: 'catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>' }
      ],
      usage: [{ key: 'name', snippets: [NAME_MESSAGES] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'toXliff',
      kind: 'function',
      signature: 'function toXliff(units: readonly XliffUnit[], options: XliffOptions): string',
      members: [
        { name: 'units', group: 'parameters', signature: 'units: readonly XliffUnit[]' },
        { name: 'options', group: 'parameters', signature: 'options: XliffOptions' }
      ],
      usage: [{ key: 'xliff', snippets: [XLIFF] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'fromXliff',
      kind: 'function',
      signature: 'function fromXliff(xml: string): XliffDocument',
      members: [
        { name: 'xml', group: 'parameters', signature: 'xml: string' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'MessageSyntaxError',
      kind: 'class',
      signature: `class MessageSyntaxError extends Error {
  readonly id: string | undefined;
  readonly column: number;
  readonly detail: string;
}`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nMessage',
      kind: 'type',
      signature: `type I18nMessage = {
  readonly id: string;
  readonly kind: 'text' | 'attribute' | 'plural' | 'select' | 'code';
  readonly attribute?: string;
  readonly text: string;
  readonly meaning?: string;
  readonly description?: string;
  readonly explicitId: boolean;
  readonly placeholders: readonly I18nPlaceholder[];
  readonly span: Span;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nPlaceholder',
      kind: 'type',
      signature: `type I18nPlaceholder =
  | { readonly name: string; readonly kind: 'interpolation'; readonly expression: string }
  | { readonly name: string; readonly kind: 'element'; readonly tag: string; readonly empty: boolean };`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nMarker',
      kind: 'type',
      signature: `type I18nMarker = {
  readonly meaning?: string;
  readonly description?: string;
  readonly id?: string;
  readonly span: Span;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nAttributeMarker',
      kind: 'type',
      signature: `type I18nAttributeMarker = I18nMarker & {
  readonly attribute: string;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nElementData',
      kind: 'type',
      signature: `type I18nElementData = {
  readonly i18n?: I18nMarker;
  readonly i18nAttributes?: readonly I18nAttributeMarker[];
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nCatalogOptions',
      kind: 'type',
      signature: 'type I18nCatalogOptions = I18nBuildModeOptions | I18nRuntimeModeOptions',
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nBuildModeOptions',
      kind: 'type',
      signature: `type I18nBuildModeOptions = {
  readonly mode?: undefined;
  readonly locale: string;
  readonly catalog?: Readonly<Record<string, string>>;
  readonly missing?: MissingTranslation;
  readonly pseudo?: boolean;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nRuntimeModeOptions',
      kind: 'type',
      signature: `type I18nRuntimeModeOptions = {
  readonly mode: 'runtime';
  readonly sourceLocale: string;
  readonly catalogs?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly names?: Readonly<Record<string, string>>;
  readonly missing?: MissingTranslation;
  readonly pseudo?: boolean;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'MissingTranslation',
      kind: 'type',
      signature: 'type MissingTranslation = \'error\' | \'warning\' | \'ignore\'',
      guides: ['tools/internationalization']
    },
    {
      name: 'CompiledCatalog',
      kind: 'type',
      signature: 'type CompiledCatalog = Readonly<Record<string, CompiledMessage>>',
      guides: ['tools/internationalization']
    },
    {
      name: 'CompiledMessage',
      kind: 'type',
      signature: 'type CompiledMessage = string | readonly CompiledPart[]',
      guides: ['tools/internationalization']
    },
    {
      name: 'CompiledPart',
      kind: 'type',
      signature: `type CompiledPart =
  | string
  | readonly [name: string]
  | readonly [element: number, content?: CompiledMessage]
  | readonly [selector: string, kind: 0 | 1, branches: Readonly<Record<string, CompiledMessage>>];`,
      guides: ['tools/internationalization']
    },
    {
      name: 'MessageNode',
      kind: 'type',
      signature: `type MessageNode =
  | { readonly kind: 'text'; readonly value: string; readonly column: number }
  | { readonly kind: 'argument'; readonly name: string; readonly column: number }
  | { readonly kind: 'element'; readonly name: string; readonly empty: boolean; readonly children: readonly MessageNode[]; readonly column: number }
  | MessageChoice;`,
      guides: ['tools/internationalization']
    },
    {
      name: 'MessageChoice',
      kind: 'type',
      signature: `type MessageChoice = {
  readonly kind: 'plural' | 'select';
  readonly selector: string;
  readonly branches: readonly MessageBranch[];
  readonly column: number;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'MessageBranch',
      kind: 'type',
      signature: `type MessageBranch = {
  readonly selector: string;
  readonly nodes: readonly MessageNode[];
  readonly column: number;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'TranslationProblem',
      kind: 'type',
      signature: `type TranslationProblem = {
  readonly kind: 'syntax' | 'source' | 'structure' | 'selector' | 'missing-other' | 'unknown-branch' | 'duplicate-branch' | 'unknown-placeholder' | 'missing-placeholder' | 'doubled-apostrophe' | 'unknown-element' | 'missing-element' | 'repeated-element' | 'element-form';
  readonly message: string;
  readonly column?: number;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'XliffUnit',
      kind: 'type',
      signature: `type XliffUnit = {
  readonly id: string;
  readonly source: string;
  readonly target?: string;
  readonly meaning?: string;
  readonly description?: string;
  readonly locations?: readonly string[];
  readonly placeholders?: readonly I18nPlaceholder[];
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'XliffOptions',
      kind: 'type',
      signature: `type XliffOptions = {
  readonly sourceLocale: string;
  readonly targetLocale: string;
  readonly original?: string;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'XliffDocument',
      kind: 'type',
      signature: `type XliffDocument = {
  readonly sourceLocale: string;
  readonly targetLocale?: string;
  readonly units: readonly XliffUnit[];
  readonly problems: readonly string[];
};`,
      guides: ['tools/internationalization']
    }
  ]
};
