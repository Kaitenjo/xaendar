import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `entries.ts`, shown by the API reference of common.
 */
export const ENTRIES: SourceFile = {
  name: 'entries.ts',
  lang: 'ts',
  code: `import { entries } from '@xaendar/common';

/**
 * The custom properties of a theme.
 */
const theme = { accent: '#4f46e5', radius: '8px' };

entries(theme);                  // [['accent', '#4f46e5'], ['radius', '8px']], typed ['accent' | 'radius', string][]
entries({ id: 1, name: 'Ada' }); // typed ['id' | 'name', string | number][]: a key is not tied to its value
entries(undefined);              // undefined

/**
 * The properties to set on the page.
 */
const properties = entries(theme);
for (const [name, value] of properties) {
  document.documentElement.style.setProperty(\`--\${name}\`, value);
}`
};

/**
 * The snippet `indent.ts`, shown by the API reference of common.
 */
export const INDENT: SourceFile = {
  name: 'indent.ts',
  lang: 'ts',
  code: `import { indent } from '@xaendar/common';

indent('return value;');                   // '  return value;'
indent(['if (ready) {', '  run();', '}']); // ['  if (ready) {', '    run();', '  }']
indent(indent(['run();']));                // ['    run();']: one level per call

/**
 * A block of three lines, in one string.
 */
const block = 'if (ready) {\\n  run();\\n}';

indent(block);                             // ✗ '  if (ready) {\\n  run();\\n}': only the first line is indented
indent(block.split('\\n')).join('\\n');      // ✓ '  if (ready) {\\n    run();\\n  }'`
};

/**
 * The snippet `is-empty.ts`, shown by the API reference of common.
 */
export const IS_EMPTY: SourceFile = {
  name: 'is-empty.ts',
  lang: 'ts',
  code: `import { isEmpty } from '@xaendar/common';

isEmpty({});                     // true
isEmpty({ page: 1 });            // false
isEmpty({ page: undefined });    // false: the key counts, whatever its value
isEmpty([]);                     // true: an array is an object, its indexes are its keys
isEmpty(new Map([['page', 1]])); // true: the entries of a Map are not properties, check its size
isEmpty({ [Symbol('id')]: 1 });  // true: symbol keys are not counted`
};

/**
 * The snippet `is-non-empty.ts`, shown by the API reference of common.
 */
export const IS_NON_EMPTY: SourceFile = {
  name: 'is-non-empty.ts',
  lang: 'ts',
  code: `import { isNonEmpty } from '@xaendar/common';
import type { RequireOne } from '@xaendar/types';

/**
 * The filters of a search, each one optional.
 */
type Filters = {
  /**
   * A text the name contains.
   */
  name?: string;
  /**
   * A tag of the item.
   */
  tag?: string;
};

/**
 * Runs a search. Without filters it would return every item, so it needs at least one.
 *
 * @param filters - The filters, at least one of them.
 */
function search(filters: RequireOne<Filters>): void {
  console.log('Searching', filters);
}

/**
 * Searches with the filters typed in a form, if any.
 *
 * @param filters - The filters typed in the form.
 */
function submit(filters: Filters): void {
  search(filters);   // ✗ Argument of type 'Filters' is not assignable to parameter of type 'RequireOne<Filters>'.
  if (isNonEmpty(filters)) {
    search(filters); // ✓ here filters has at least one key
  }
}

isNonEmpty({ name: undefined }); // true: a key counts, whatever its value`
};

/**
 * The snippet `keys.ts`, shown by the API reference of common.
 */
export const KEYS: SourceFile = {
  name: 'keys.ts',
  lang: 'ts',
  code: `import { keys } from '@xaendar/common';

/**
 * The height of each panel, in pixels.
 */
const heights = { header: 64, content: 480, footer: 48 };

Object.keys(heights); // ['header', 'content', 'footer'], typed string[]
keys(heights);        // ['header', 'content', 'footer'], typed ('header' | 'content' | 'footer')[]
keys({ 1: 'one' });   // ['1'], typed '1'[]: Object.keys always returns strings
keys(undefined);      // undefined

/**
 * The names of the panels.
 */
const panels = keys(heights);
/**
 * The height of the page.
 */
let total = 0;
for (const panel of panels) {
  total += heights[panel]; // a key of heights: no cast needed
}`
};

/**
 * The snippet `remove-item.ts`, shown by the API reference of common.
 */
export const REMOVE_ITEM: SourceFile = {
  name: 'remove-item.ts',
  lang: 'ts',
  code: `import { removeItem } from '@xaendar/common';

/**
 * The ids of the selected rows.
 */
const selected = [3, 7, 9, 7];

removeItem(selected, 7); // true: selected is now [3, 9, 7], only the first 7 is removed
removeItem(selected, 4); // false: selected is left as it is`
};

/**
 * The snippet `get-or-insert-computed.ts`, shown by the API reference of common.
 */
export const GET_OR_INSERT_COMPUTED: SourceFile = {
  name: 'get-or-insert-computed.ts',
  lang: 'ts',
  code: `import { getOrInsertComputed } from '@xaendar/common';

/**
 * The names of the products of each category.
 */
const categories = new Map<string, string[]>();

getOrInsertComputed(categories, 'fruit', () => []).push('apple'); // no array yet: it is created and stored
getOrInsertComputed(categories, 'fruit', () => []).push('pear');  // the array of the map: ['apple', 'pear']`
};

/**
 * The snippet `slice.ts`, shown by the API reference of common.
 */
export const SLICE: SourceFile = {
  name: 'slice.ts',
  lang: 'ts',
  code: `import { slice } from '@xaendar/common';

slice('Hello world', 0, 5);  // 'Hello'
slice('Hello world', 6);     // 'world'
slice('Hello world', -5);    // 'world'
slice('Hello world', 0, -6); // 'Hello'

/**
 * The source of a template, possibly long.
 */
const source = '<user-card name="Ada" />';
/**
 * The name of its first tag: a copy, which does not keep the source in memory.
 */
const tagName = slice(source, 1, source.indexOf(' ')); // 'user-card'`
};

/**
 * The snippet `small-set.ts`, shown by the API reference of common.
 */
export const SMALL_SET: SourceFile = {
  name: 'small-set.ts',
  lang: 'ts',
  code: `import { addToSmallSet, deleteFromSmallSet, emptySmallSet, forEachInSmallSet, type SmallSet, smallSetHas, smallSetSize } from '@xaendar/common';

/**
 * A view reading a value.
 */
type View = { readonly name: string };

/**
 * Logs the name of a view.
 *
 * @param view - The view.
 * @param prefix - What the name follows.
 */
function logView(view: View, prefix: string): void {
  console.log(\`\${prefix}\${view.name}\`);
}

const cart: View = { name: 'cart' };
const summary: View = { name: 'summary' };

/**
 * The views reading the price: one, most of the times.
 */
let readers: SmallSet<View> = emptySmallSet();

readers = addToSmallSet(readers, cart);    // cart itself: no array for a single item
readers = addToSmallSet(readers, cart);    // the second cart is ignored
readers = addToSmallSet(readers, summary); // [cart, summary], an array of exactly two items
smallSetSize(readers);                     // 2
smallSetHas(readers, summary);             // true
readers = deleteFromSmallSet(readers, cart); // summary itself again

forEachInSmallSet(readers, logView, 'read by '); // 'read by summary', in insertion order`
};

/**
 * The snippet `stack.ts`, shown by the API reference of common.
 */
export const STACK: SourceFile = {
  name: 'stack.ts',
  lang: 'ts',
  code: `import { Stack } from '@xaendar/common';

/**
 * The tags opened and not closed yet, the innermost on top.
 */
const openTags = new Stack<string>();

openTags.push('ul');         // 1, the new length
openTags.push('li');         // 2
openTags.at(0);              // 'ul': indexes count from the bottom
openTags.at(-1);             // 'li': the top
openTags.values.join(' > '); // 'ul > li': a copy, from the bottom
openTags.pop();              // 'li'
openTags.pop();              // 'ul'
openTags.pop();              // undefined: the stack is empty`
};

/**
 * The snippet `to-kebab-case.ts`, shown by the API reference of common.
 */
export const TO_KEBAB_CASE: SourceFile = {
  name: 'to-kebab-case.ts',
  lang: 'ts',
  code: `import { toKebabCase } from '@xaendar/common';

toKebabCase('UserCard');  // 'user-card'
toKebabCase('userCard');  // 'user-card'
toKebabCase('user_card'); // 'user-card'
toKebabCase('parseXML');  // 'parse-xml'
toKebabCase('XMLParser'); // 'xmlparser': a run of capitals is not split`
};

/**
 * The snippet `to-pascal-case.ts`, shown by the API reference of common.
 */
export const TO_PASCAL_CASE: SourceFile = {
  name: 'to-pascal-case.ts',
  lang: 'ts',
  code: `import { toPascalCase } from '@xaendar/common';

toPascalCase('user-card');   // 'UserCard'
toPascalCase('user_card');   // 'UserCard'
toPascalCase('userCard');    // 'UserCard'
toPascalCase('user.card');   // 'UserCard'
toPascalCase('x-ui-button'); // 'XUiButton'
toPascalCase('USER-CARD');   // 'USERCARD': the other letters keep their case`
};

/**
 * The snippet `values.ts`, shown by the API reference of common.
 */
export const VALUES: SourceFile = {
  name: 'values.ts',
  lang: 'ts',
  code: `import { values } from '@xaendar/common';

/**
 * The unread messages, by folder.
 */
const unread = { inbox: 3, archive: 0, spam: 12 };

values(unread);                                        // [3, 0, 12], typed number[]
values(unread).reduce((sum, count) => sum + count, 0); // 15
values(undefined);                                     // undefined`
};

/**
 * The snippet `server.ts` reading the path of a request, shown by the API reference of common.
 */
export const TO_SAME_ORIGIN_PATH: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { toSameOriginPath } from '@xaendar/common';
import { createServer } from 'node:http';

createServer(async (request, response) => {
  // GET /products/42?ref=mail#reviews gives '/products/42?ref=mail', GET //evil.com/x gives '/evil.com/x'
  const url = toSameOriginPath(request.url ?? '/');
  // Resolved against any base, url stays on the origin of the base
  const { pathname } = new URL(url, 'https://api.example.com');
  response.end(await renderPage(pathname));
}).listen(3000);`
};

/**
 * The snippet `server.ts` answering the page of `render`, shown by the API reference of common.
 */
export const FILL_PAGE_TEMPLATE: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { fillPageTemplate, isRedirectPage, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { render } from './dist/server/entry-server.js';

const template = await readFile('dist/server/index.html', 'utf8');

createServer(async (request, response) => {
  try {
    // render(url) gives the page, or its HTML alone
    const page = toRenderedPage(await render(toSameOriginPath(request.url ?? '/')));
    if (isRedirectPage(page)) {
      response.writeHead(page.status ?? 302, { ...page.headers, Location: page.location }).end();
      return;
    }

    // The title of the page in place of the one of the template, the page in place of the outlet
    const document = fillPageTemplate(template, '<!--xd-ssr-->', page);
    response.writeHead(page.status ?? 200, { ...page.headers, 'Content-Type': 'text/html; charset=utf-8' }).end(document);
  } catch (error) {
    // Unhandled, the error of one page would end the server for every visitor
    console.error(error);
    response.writeHead(500).end();
  }
}).listen(3000);`
};

/**
 * The snippet `server.ts` redirecting `/` to a language, shown by the API reference of common.
 */
export const NEGOTIATE_LOCALE: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { negotiateLocale } from '@xaendar/common';
import { createServer } from 'node:http';

const LOCALES = ['en', 'it', 'pt-BR'];

createServer((request, response) => {
  // Accept-Language: pt-PT, it;q=0.8, en;q=0.5 gives 'pt-BR': the language of a region falls back to one of the same language
  const locale = negotiateLocale(request.headers['accept-language'], LOCALES, 'en');
  response.writeHead(302, { Location: \`/\${locale}/\`, Vary: 'Accept-Language' }).end();
}).listen(3000);`
};

/**
 * The snippet `locales.ts`, shown by the API reference of common.
 */
export const MATCH_LOCALE: SourceFile = {
  name: 'locales.ts',
  lang: 'ts',
  code: `import { getTextDirection, matchLocale } from '@xaendar/common';

matchLocale('it-IT', ['en', 'it']); // 'it'
matchLocale('fr', ['en', 'it']); // undefined

getTextDirection('ar-EG'); // 'rtl'
getTextDirection('pt-BR'); // 'ltr'`
};

/**
 * The snippet `onboarding.guard.ts`, shown by the API reference of common.
 */
export const READ_COOKIE: SourceFile = {
  name: 'onboarding.guard.ts',
  lang: 'ts',
  code: `import { readCookie } from '@xaendar/common';
import type { CanActivate } from '@xaendar/router';

/**
 * Shows the tour to who has not seen it. The page ending it writes the cookie:
 * document.cookie = 'tour=seen; path=/; max-age=31536000; samesite=lax';
 */
export const afterTour: CanActivate = ({ request }) => readCookie('tour', request) === 'seen' || '/tour';`
};
