import type { ApiPackage } from '../api.data';
import { LANGUAGE_SWITCH, MESSAGES, ORDER_SUMMARY, PLURAL } from './i18n.snippets';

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
      signature: 'function setLocale(tag: string | undefined): void',
      members: [
        { name: 'tag', group: 'parameters', signature: 'tag: string | undefined' }
      ],
      usage: [{ key: 'switching', snippets: [LANGUAGE_SWITCH] }],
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
    }
  ]
};
