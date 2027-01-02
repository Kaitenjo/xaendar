import type { ApiPackage } from '../api.data';
import { CODE_PLURAL, LANGUAGE_SWITCH, MESSAGES, ORDER_SUMMARY, PLURAL, POST_DATE, START_I18N } from './i18n.snippets';

/**
 * The symbols of `@xaendar/i18n`.
 */
export const I18N_API: ApiPackage = {
  name: '@xaendar/i18n',
  symbols: [
    {
      name: 'locale',
      kind: 'constant',
      signature: 'const locale: ReadonlySignal<string>',
      usage: [{ key: 'switching', snippets: [LANGUAGE_SWITCH] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'setLocale',
      kind: 'function',
      signature: 'function setLocale(tag: string | undefined): Promise<void>',
      members: [
        { name: 'tag', group: 'parameters', signature: 'tag: string | undefined' }
      ],
      usage: [{ key: 'switching', snippets: [LANGUAGE_SWITCH] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'startI18n',
      kind: 'function',
      signature: 'function startI18n(catalogs: I18nCatalogs, options?: StartI18nOptions): Promise<void>',
      members: [
        { name: 'catalogs', group: 'parameters', signature: 'catalogs: I18nCatalogs' },
        { name: 'options', group: 'parameters', signature: 'options?: StartI18nOptions' }
      ],
      usage: [{ key: 'bootstrap', snippets: [START_I18N] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatNumber',
      kind: 'function',
      signature: 'function formatNumber(value: number | bigint | null | undefined, options?: FormatOptions<Intl.NumberFormatOptions>): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: number | bigint | null | undefined' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.NumberFormatOptions>' }
      ],
      usage: [{ key: 'template', snippets: [ORDER_SUMMARY] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatCurrency',
      kind: 'function',
      signature: 'function formatCurrency(value: number | bigint | null | undefined, currency: string, options?: FormatOptions<Intl.NumberFormatOptions>): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: number | bigint | null | undefined' },
        { name: 'currency', group: 'parameters', signature: 'currency: string' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.NumberFormatOptions>' }
      ],
      usage: [{ key: 'template', snippets: [ORDER_SUMMARY] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatPercent',
      kind: 'function',
      signature: 'function formatPercent(value: number | bigint | null | undefined, options?: FormatOptions<Intl.NumberFormatOptions>): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: number | bigint | null | undefined' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.NumberFormatOptions>' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatDate',
      kind: 'function',
      signature: 'function formatDate(value: Date | number | null | undefined, options?: FormatOptions<Intl.DateTimeFormatOptions>): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: Date | number | null | undefined' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.DateTimeFormatOptions>' }
      ],
      usage: [{ key: 'template', snippets: [ORDER_SUMMARY] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatRelativeTime',
      kind: 'function',
      signature: 'function formatRelativeTime(value: number | null | undefined, unit: Intl.RelativeTimeFormatUnit, options?: FormatOptions<Intl.RelativeTimeFormatOptions>): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: number | null | undefined' },
        { name: 'unit', group: 'parameters', signature: 'unit: Intl.RelativeTimeFormatUnit' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.RelativeTimeFormatOptions>' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatRelativeDate',
      kind: 'function',
      signature: 'function formatRelativeDate(value: Date | number | null | undefined, now: Date | number, options?: FormatOptions<Intl.RelativeTimeFormatOptions>): string',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: Date | number | null | undefined' },
        { name: 'now', group: 'parameters', signature: 'now: Date | number' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.RelativeTimeFormatOptions>' }
      ],
      usage: [{ key: 'template', snippets: [POST_DATE] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'formatList',
      kind: 'function',
      signature: 'function formatList(items: Iterable<string> | null | undefined, options?: FormatOptions<Intl.ListFormatOptions>): string',
      members: [
        { name: 'items', group: 'parameters', signature: 'items: Iterable<string> | null | undefined' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.ListFormatOptions>' }
      ],
      usage: [{ key: 'template', snippets: [ORDER_SUMMARY] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'pluralCategory',
      kind: 'function',
      signature: 'function pluralCategory(value: number, options?: FormatOptions<Intl.PluralRulesOptions>): Intl.LDMLPluralRule',
      members: [
        { name: 'value', group: 'parameters', signature: 'value: number' },
        { name: 'options', group: 'parameters', signature: 'options?: FormatOptions<Intl.PluralRulesOptions>' }
      ],
      usage: [{ key: 'forms', snippets: [PLURAL] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'msg',
      kind: 'function',
      signature: `function msg(strings: TemplateStringsArray, ...values: unknown[]): string;
function msg(options: MsgOptions): (strings: TemplateStringsArray, ...values: unknown[]) => string;`,
      members: [
        { name: 'strings', group: 'parameters', signature: 'strings: TemplateStringsArray' },
        { name: 'values', group: 'parameters', signature: '...values: unknown[]' },
        { name: 'options', group: 'parameters', signature: 'options: MsgOptions' }
      ],
      usage: [{ key: 'messages', snippets: [MESSAGES] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'msgPlural',
      kind: 'function',
      signature: 'function msgPlural(count: number | null | undefined, forms: PluralForms, options?: MsgOptions): string',
      members: [
        { name: 'count', group: 'parameters', signature: 'count: number | null | undefined' },
        { name: 'forms', group: 'parameters', signature: 'forms: PluralForms' },
        { name: 'options', group: 'parameters', signature: 'options?: MsgOptions' }
      ],
      usage: [{ key: 'plural', snippets: [CODE_PLURAL] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'MsgOptions',
      kind: 'type',
      signature: `type MsgOptions = {
  id?: string;
  meaning?: string;
  description?: string;
};`,
      members: [
        { name: 'id', group: 'options', signature: 'id?: string' },
        { name: 'meaning', group: 'options', signature: 'meaning?: string' },
        { name: 'description', group: 'options', signature: 'description?: string' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'PluralForms',
      kind: 'type',
      signature: `type PluralForms =
  & { readonly [Exact in number]: string }
  & { readonly [Category in Exclude<Intl.LDMLPluralRule, 'other'>]?: string }
  & { readonly other: string };`,
      guides: ['tools/internationalization']
    },
    {
      name: 'FormatOptions',
      kind: 'type',
      signature: `type FormatOptions<Options> = Options & {
  readonly locale?: string;
};`,
      members: [
        { name: 'Options', group: 'parameters', signature: 'Options' },
        { name: 'locale', group: 'options', signature: 'readonly locale?: string' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nCatalogs',
      kind: 'type',
      signature: `type I18nCatalogs = {
  readonly sourceLocale: string;
  readonly locales: Readonly<Record<string, () => Promise<{ readonly default: CompiledCatalog }>>>;
  readonly bases?: Readonly<Record<string, string>>;
};`,
      members: [
        { name: 'sourceLocale', group: 'properties', signature: 'readonly sourceLocale: string' },
        { name: 'locales', group: 'properties', signature: 'readonly locales: Readonly<Record<string, () => Promise<{ readonly default: CompiledCatalog }>>>' },
        { name: 'bases', group: 'properties', signature: 'readonly bases?: Readonly<Record<string, string>>' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'StartI18nOptions',
      kind: 'type',
      signature: `type StartI18nOptions = {
  readonly locale?: string | readonly (string | null | undefined)[];
};`,
      members: [
        { name: 'locale', group: 'properties', signature: 'readonly locale?: string | readonly (string | null | undefined)[]' }
      ],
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
      name: 'MessagePart',
      kind: 'type',
      signature: `type MessagePart = {
  readonly key: number | string;
  readonly content: CompiledMessage;
};`,
      guides: ['tools/internationalization']
    },
    {
      name: 'MessageValues',
      kind: 'type',
      signature: 'type MessageValues = Readonly<Record<string, () => unknown>>',
      guides: ['tools/internationalization']
    }
  ]
};
