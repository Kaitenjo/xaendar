import { CLOUDFLARE_WORKER, EARLY_HINTS } from '../../../tools/ssr/deployment/deployment.snippets';
import { STREAM_FETCH, STREAM_SERVER } from '../../../tools/ssr/streaming/streaming.snippets';
import type { ApiPackage } from '../api.data';
import { ENTRIES, GET_OR_INSERT_COMPUTED, INDENT, IS_EMPTY, IS_NON_EMPTY, KEYS, MATCH_LOCALE, NEGOTIATE_LOCALE, READ_COOKIE, REMOVE_ITEM, SLICE, SMALL_SET, STACK, TO_KEBAB_CASE, TO_PASCAL_CASE, TO_SAME_ORIGIN_PATH, VALUES, FILL_PAGE_TEMPLATE } from './common.snippets';

/**
 * The symbols of `@xaendar/common`.
 */
export const COMMON_API: ApiPackage = {
  name: '@xaendar/common',
  symbols: [
    {
      name: 'Stack',
      kind: 'class',
      signature: `class Stack<T = unknown> {
  get length(): number;
  get values(): T[];
  at(index: number): T | undefined;
  pop(): T | undefined;
  push(element: T): number;
}`,
      members: [
        { name: 'length', group: 'properties', signature: 'get length(): number' },
        { name: 'values', group: 'properties', signature: 'get values(): T[]' },
        { name: 'push', group: 'methods', signature: 'push(element: T): number' },
        { name: 'pop', group: 'methods', signature: 'pop(): T | undefined' },
        { name: 'at', group: 'methods', signature: 'at(index: number): T | undefined' }
      ],
      usage: [{ key: 'pushingAndPopping', snippets: [STACK] }]
    },
    {
      name: 'SmallSet',
      kind: 'type',
      signature: 'type SmallSet<T extends SmallSetItem> = T | T[] | Set<T>',
      usage: [{ key: 'tracking', snippets: [SMALL_SET] }]
    },
    {
      name: 'SmallSetItem',
      kind: 'type',
      signature: 'type SmallSetItem = object & { readonly [Symbol.iterator]?: never }'
    },
    {
      name: 'emptySmallSet',
      kind: 'function',
      signature: 'function emptySmallSet<T extends SmallSetItem>(expectedSize?: number): SmallSet<T>'
    },
    {
      name: 'addToSmallSet',
      kind: 'function',
      signature: 'function addToSmallSet<T extends SmallSetItem>(set: SmallSet<T>, item: T): SmallSet<T>'
    },
    {
      name: 'deleteFromSmallSet',
      kind: 'function',
      signature: 'function deleteFromSmallSet<T extends SmallSetItem>(set: SmallSet<T>, item: T): SmallSet<T>'
    },
    {
      name: 'smallSetHas',
      kind: 'function',
      signature: 'function smallSetHas<T extends SmallSetItem>(set: SmallSet<T>, item: T): boolean'
    },
    {
      name: 'smallSetSize',
      kind: 'function',
      signature: 'function smallSetSize<T extends SmallSetItem>(set: SmallSet<T>): number'
    },
    {
      name: 'forEachInSmallSet',
      kind: 'function',
      signature: 'function forEachInSmallSet<T extends SmallSetItem, Argument>(set: SmallSet<T>, visit: (item: T, argument: Argument) => void, argument: Argument): void'
    },
    {
      name: 'findInSmallSet',
      kind: 'function',
      signature: 'function findInSmallSet<T extends SmallSetItem, Argument>(set: SmallSet<T>, predicate: (item: T, argument: Argument) => boolean, argument: Argument): T | undefined'
    },
    {
      name: 'smallSetToArray',
      kind: 'function',
      signature: 'function smallSetToArray<T extends SmallSetItem>(set: SmallSet<T>): T[]'
    },
    {
      name: 'toPascalCase',
      kind: 'function',
      signature: 'function toPascalCase(str: string): string',
      usage: [{ key: 'converting', snippets: [TO_PASCAL_CASE] }]
    },
    {
      name: 'toKebabCase',
      kind: 'function',
      signature: 'function toKebabCase(str: string): string',
      usage: [{ key: 'converting', snippets: [TO_KEBAB_CASE] }]
    },
    {
      name: 'indent',
      kind: 'function',
      signature: `function indent(lines: string): string;
function indent(lines: string[]): string[];`,
      usage: [{ key: 'indenting', snippets: [INDENT] }]
    },
    {
      name: 'isNonEmpty',
      kind: 'function',
      signature: 'function isNonEmpty<Obj extends object>(object: Obj): object is NonEmptyObject<Obj>',
      usage: [{ key: 'narrowing', snippets: [IS_NON_EMPTY] }]
    },
    {
      name: 'isEmpty',
      kind: 'function',
      signature: 'function isEmpty<Obj extends object>(object: Obj): boolean',
      usage: [{ key: 'whatCounts', snippets: [IS_EMPTY] }]
    },
    {
      name: 'keys',
      kind: 'function',
      signature: `function keys<Obj extends object, Key extends \`\${Exclude<keyof Obj, symbol>}\`>(object: Obj): Key[];
function keys(object: undefined): undefined;
function keys<Obj extends object, Key extends \`\${Exclude<keyof Obj, symbol>}\`>(object: Obj | undefined): Key[] | undefined;`,
      usage: [{ key: 'typedKeys', snippets: [KEYS] }]
    },
    {
      name: 'entries',
      kind: 'function',
      signature: `function entries<Obj extends object, Key extends \`\${Exclude<keyof Obj, symbol>}\`, Value extends Obj[keyof Obj] = Obj[keyof Obj]>(object: Obj): [Key, Value][];
function entries(object: undefined): undefined;
function entries<Obj extends object, Key extends \`\${Exclude<keyof Obj, symbol>}\`, Value extends Obj[keyof Obj] = Obj[keyof Obj]>(object: Obj | undefined): [Key, Value][] | undefined;`,
      usage: [{ key: 'typedPairs', snippets: [ENTRIES] }]
    },
    {
      name: 'values',
      kind: 'function',
      signature: `function values<Obj extends object, Key extends keyof Obj, Value extends Obj[Key] = Obj[Key]>(object: Obj): Value[];
function values(object: undefined): undefined;
function values<Obj extends object, Key extends keyof Obj, Value extends Obj[Key] = Obj[Key]>(object: Obj | undefined): Value[] | undefined;`,
      usage: [{ key: 'typedValues', snippets: [VALUES] }]
    },
    {
      name: 'removeItem',
      kind: 'function',
      signature: 'function removeItem<T>(array: T[], item: T): boolean',
      usage: [{ key: 'removing', snippets: [REMOVE_ITEM] }]
    },
    {
      name: 'getOrInsertComputed',
      kind: 'function',
      signature: 'function getOrInsertComputed<Key, Value>(map: Map<Key, Value>, key: Key, compute: (key: Key) => NoInfer<Value>): Value',
      usage: [{ key: 'grouping', snippets: [GET_OR_INSERT_COMPUTED] }]
    },
    {
      name: 'slice',
      kind: 'function',
      signature: 'function slice(value: string, start?: number, end?: number): string',
      usage: [{ key: 'keepingAPart', snippets: [SLICE] }]
    },
    {
      name: 'negotiateLocale',
      kind: 'function',
      signature: 'function negotiateLocale(header: string | undefined, locales: readonly string[], fallback: string): string',
      usage: [{ key: 'redirecting', snippets: [NEGOTIATE_LOCALE] }],
      guides: ['tools/cli']
    },
    {
      name: 'matchLocale',
      kind: 'function',
      signature: 'function matchLocale(tag: string, locales: readonly string[]): string | undefined',
      members: [
        { name: 'tag', group: 'parameters', signature: 'tag: string' },
        { name: 'locales', group: 'parameters', signature: 'locales: readonly string[]' }
      ],
      usage: [{ key: 'matching', snippets: [MATCH_LOCALE] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'getTextDirection',
      kind: 'function',
      signature: 'function getTextDirection(tag: string): \'ltr\' | \'rtl\'',
      members: [
        { name: 'tag', group: 'parameters', signature: 'tag: string' }
      ],
      usage: [{ key: 'matching', snippets: [MATCH_LOCALE] }],
      guides: ['tools/internationalization']
    },
    {
      name: 'readCookie',
      kind: 'function',
      signature: "function readCookie(name: string, source?: Pick<Request, 'headers'> | string | null): string | undefined",
      members: [
        { name: 'name', group: 'parameters', signature: 'name: string' },
        { name: 'source', group: 'parameters', signature: "source?: Pick<Request, 'headers'> | string | null" }
      ],
      usage: [{ key: 'guarding', snippets: [READ_COOKIE] }],
      guides: ['patterns/theming']
    },
    {
      name: 'toSameOriginPath',
      kind: 'function',
      signature: 'function toSameOriginPath(url: string): string',
      usage: [{ key: 'serving', snippets: [TO_SAME_ORIGIN_PATH] }],
      guides: ['tools/ssr/overview']
    },
    {
      name: 'RenderedPage',
      kind: 'type',
      signature: `type RenderedPage = {
  readonly html: string;
  readonly status?: number;
  readonly location?: string;
  readonly headers?: Readonly<Record<string, string | string[]>>;
  readonly title?: string;
  readonly lang?: string;
  readonly dir?: string;
  readonly htmlAttributes?: Readonly<Record<string, string | undefined>>;
  readonly links?: readonly PageLink[];
  readonly meta?: readonly PageMeta[];
  readonly jsonLd?: readonly unknown[];
  readonly stream?: ReadableStream<string>;
}`,
      guides: ['tools/ssr/deployment', 'tools/ssr/streaming', 'patterns/theming']
    },
    {
      name: 'PageLink',
      kind: 'type',
      signature: `type PageLink = {
  readonly rel: string;
  readonly href: string;
  readonly hreflang?: string;
  readonly as?: string;
  readonly type?: string;
  readonly media?: string;
  readonly sizes?: string;
  readonly crossorigin?: string;
  readonly fetchpriority?: string;
  readonly imagesrcset?: string;
  readonly imagesizes?: string;
  readonly integrity?: string;
  readonly referrerpolicy?: string;
  readonly title?: string;
}`,
      members: [
        { name: 'rel', group: 'properties', signature: 'readonly rel: string' },
        { name: 'href', group: 'properties', signature: 'readonly href: string' },
        { name: 'hreflang', group: 'properties', signature: 'readonly hreflang?: string' },
        { name: 'as', group: 'properties', signature: 'readonly as?: string' },
        { name: 'type', group: 'properties', signature: 'readonly type?: string' },
        { name: 'media', group: 'properties', signature: 'readonly media?: string' },
        { name: 'sizes', group: 'properties', signature: 'readonly sizes?: string' },
        { name: 'crossorigin', group: 'properties', signature: 'readonly crossorigin?: string' },
        { name: 'fetchpriority', group: 'properties', signature: 'readonly fetchpriority?: string' },
        { name: 'imagesrcset', group: 'properties', signature: 'readonly imagesrcset?: string' },
        { name: 'imagesizes', group: 'properties', signature: 'readonly imagesizes?: string' },
        { name: 'integrity', group: 'properties', signature: 'readonly integrity?: string' },
        { name: 'referrerpolicy', group: 'properties', signature: 'readonly referrerpolicy?: string' },
        { name: 'title', group: 'properties', signature: 'readonly title?: string' }
      ]
    },
    {
      name: 'PageMeta',
      kind: 'type',
      signature: `type PageMeta = {
  readonly name?: string;
  readonly property?: string;
  readonly content: string;
}`,
      members: [
        { name: 'name', group: 'properties', signature: 'readonly name?: string' },
        { name: 'property', group: 'properties', signature: 'readonly property?: string' },
        { name: 'content', group: 'properties', signature: 'readonly content: string' }
      ]
    },
    {
      name: 'toRenderedPage',
      kind: 'function',
      signature: 'function toRenderedPage(value: string | RenderedPage): RenderedPage'
    },
    {
      name: 'toPageRequest',
      kind: 'function',
      signature: 'function toPageRequest(url: string, headers: Readonly<Record<string, string | readonly string[] | undefined>>, secure?: boolean, signal?: AbortSignal): Request',
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'isRedirectPage',
      kind: 'function',
      signature: 'function isRedirectPage(page: RenderedPage): page is RenderedPage & { readonly location: string }'
    },
    {
      name: 'fillPageTemplate',
      kind: 'function',
      signature: 'function fillPageTemplate(template: string, outlet: string, page: RenderedPage): string',
      usage: [{ key: 'serving', snippets: [FILL_PAGE_TEMPLATE] }],
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'streamPageTemplate',
      kind: 'function',
      signature: 'function streamPageTemplate(template: string, outlet: string, page: RenderedPage): ReadableStream<Uint8Array<ArrayBuffer>>',
      usage: [{ key: 'serving', snippets: [STREAM_SERVER, STREAM_FETCH] }],
      guides: ['tools/ssr/streaming', 'tools/ssr/deployment']
    },
    {
      name: 'createCloudflareHandler',
      kind: 'function',
      signature: 'function createCloudflareHandler(options: CloudflareHandlerOptions): (request: Request) => Promise<Response>',
      usage: [{ key: 'worker', snippets: [CLOUDFLARE_WORKER] }],
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'CloudflareHandlerOptions',
      kind: 'type',
      signature: 'type CloudflareHandlerOptions = {\n  readonly render: (url: string, request: Request) => string | RenderedPage | Promise<string | RenderedPage>;\n  readonly template: string;\n  readonly fallback: string;\n};',
      members: [
        { name: 'render', group: 'properties', signature: 'readonly render: (url: string, request: Request) => string | RenderedPage | Promise<string | RenderedPage>' },
        { name: 'template', group: 'properties', signature: 'readonly template: string' },
        { name: 'fallback', group: 'properties', signature: 'readonly fallback: string' }
      ]
    },
    {
      name: 'getEarlyHints',
      kind: 'function',
      signature: 'function getEarlyHints(template: string): string[]',
      members: [
        { name: 'template', group: 'parameters', signature: 'template: string' }
      ],
      usage: [{ key: 'hints', snippets: [EARLY_HINTS] }],
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'writeRedirectPage',
      kind: 'function',
      signature: 'function writeRedirectPage(location: string): string'
    },
    {
      name: 'scanElements',
      kind: 'function',
      signature: 'function scanElements(html: string, options?: ScanOptions): ScannedElement[]',
      members: [
        { name: 'html', group: 'parameters', signature: 'html: string' },
        { name: 'options', group: 'parameters', signature: 'options?: ScanOptions' }
      ]
    },
    {
      name: 'ScanOptions',
      kind: 'type',
      signature: `type ScanOptions = {
  readonly scripting?: boolean;
}`,
      members: [
        { name: 'scripting', group: 'options', signature: 'readonly scripting?: boolean' }
      ]
    },
    {
      name: 'ScannedElement',
      kind: 'type',
      signature: `type ScannedElement = {
  readonly name: string;
  readonly attributes: ReadonlyMap<string, ScannedAttribute>;
  readonly start: number;
  readonly end: number;
  readonly close: number;
  readonly text?: string;
}`,
      members: [
        { name: 'name', group: 'properties', signature: 'readonly name: string' },
        { name: 'attributes', group: 'properties', signature: 'readonly attributes: ReadonlyMap<string, ScannedAttribute>' },
        { name: 'start', group: 'properties', signature: 'readonly start: number' },
        { name: 'end', group: 'properties', signature: 'readonly end: number' },
        { name: 'close', group: 'properties', signature: 'readonly close: number' },
        { name: 'text', group: 'properties', signature: 'readonly text?: string' }
      ]
    },
    {
      name: 'ScannedAttribute',
      kind: 'type',
      signature: `type ScannedAttribute = {
  readonly value: string;
  readonly start: number;
  readonly end: number;
}`,
      members: [
        { name: 'value', group: 'properties', signature: 'readonly value: string' },
        { name: 'start', group: 'properties', signature: 'readonly start: number' },
        { name: 'end', group: 'properties', signature: 'readonly end: number' }
      ]
    }
  ]
};
