import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Values known only at run time, and the ones the code writes.
 */
const DECLARED = 'declare const user: { site: string }, region: \'eu\' | \'us\', id: number, kind: \'a\' | \'b\', place: string; const MAPS = \'https://maps.example.com\', config = { maps: \'https://maps.example.com\', empty: \'\', nested: [{ url: \'https://a.example.com/\' }] satisfies object[] }; ';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-unsafe-url', DECLARED + code).messages.map(([text]) => text);

describe('no-unsafe-url', () => {
  it.each<[code: string, reported: string]>([
    ['trustUrl(user.site);', 'user.site'],
    ['trustUrl(`javascript:go(${place})`);', '`javascript:go(${place})`'],
    ['trustUrl(` javascript:go(${place})`);', '` javascript:go(${place})`'],
    ['trustUrl(\'java\' + place);', '\'java\' + place'],
    ['trustUrl(`data:text/html,${place}`);', '`data:text/html,${place}`'],
    ['trustUrl(`data:image/svg+xml,${place}`);', '`data:image/svg+xml,${place}`'],
    ['const open = (url: `https:${string}` | `javascript:${string}`) => trustUrl(url);', 'url'],
    ['trustUrl(`data:${place}`);', '`data:${place}`'],
    ['trustUrl(place + \'/x\');', 'place + \'/x\''],
    ['trustUrl(new URL(place, MAPS).href);', 'new URL(place, MAPS).href']
  ])('reports a trusted URL that may run code: %s', (code, reported) => {
    expect(lint('no-unsafe-url', DECLARED + code).messages).toEqual([[reported, expect.stringContaining('trustUrl() turns off the check of the URL')]]);
  });

  it.each<[code: string, reported: string]>([
    ['trustResourceUrl(user.site);', 'user.site'],
    ['trustResourceUrl(`https://${place}/embed`);', '`https://${place}/embed`'],
    ['trustResourceUrl(`${MAPS}${place}`);', '`${MAPS}${place}`'],
    ['trustResourceUrl(import.meta.env.VITE_MAPS + place);', 'import.meta.env.VITE_MAPS + place'],
    ['trustResourceUrl(\'/\' + place);', '\'/\' + place'],
    ['trustResourceUrl(`/\\t/${place}`);', '`/\\t/${place}`'],
    ['trustResourceUrl(String(user.site));', 'String(user.site)'],
    ['trustResourceUrl(String());', 'String()'],
    ['trustResourceUrl(\' /\' + place);', '\' /\' + place'],
    ['trustResourceUrl(`data:text/javascript,${place}`);', '`data:text/javascript,${place}`'],
    ['const url = user.site; trustResourceUrl(id ? MAPS : url);', 'id ? MAPS : url'],
    ['trustResourceUrl(user.site || MAPS);', 'user.site || MAPS'],
    ['trustResourceUrl(new URL(place, MAPS).href);', 'new URL(place, MAPS).href'],
    ['trustResourceUrl(new URL(`//${place}/x`, MAPS).href);', 'new URL(`//${place}/x`, MAPS).href'],
    ['trustResourceUrl(new URL(\'/embed\', user.site).href);', 'new URL(\'/embed\', user.site).href'],
    ['trustResourceUrl(new URL().href);', 'new URL().href'],
    ['trustResourceUrl(new Map().toString());', 'new Map().toString()'],
    ['const url: string = url; trustResourceUrl(url);', 'url'],
    ['const url: string = `${url}/x`; trustResourceUrl(url);', 'url'],
    ['const get = () => MAPS as string; trustResourceUrl(get());', 'get()'],
    ['trustResourceUrl(user.site.trim());', 'user.site.trim()'],
    ['trustResourceUrl((MAPS > place) as unknown as string);', '(MAPS > place) as unknown as string'],
    ['trustResourceUrl(config.empty);', 'config.empty'],
    ['const video = signal({ url: \'https://a.example.com/\' }); trustResourceUrl(video().url);', 'video().url'],
    ['import * as core from \'@xaendar/core\'; core.trustResourceUrl(place);', 'place']
  ])('reports a trusted resource that may come from any origin: %s', (code, reported) => {
    expect(lint('no-unsafe-url', DECLARED + code).messages).toEqual([[reported, expect.stringContaining('trustResourceUrl() loads the URL into the page, whatever its origin')]]);
  });

  it.each([
    'trustUrl(\'javascript:void(window.print())\');',
    'trustUrl(`myapp://open/${id}`);',
    'trustUrl(`https://${place}/x`);',
    'trustUrl(`search?q=${place}`);',
    'trustUrl(`data:text/csv;charset=utf-8,${encodeURIComponent(place)}`);',
    'trustUrl(`data:,${place}`);',
    'trustUrl(`data:;charset=utf-8,${place}`);',
    'trustUrl();',
    'const trust = (url: string) => url; trust(place);'
  ])('leaves out a URL that runs no code, and one written in the code: %s', code => {
    expect(report(code)).toEqual([]);
  });

  it.each([
    'trustResourceUrl(`https://maps.example.com/embed?q=${encodeURIComponent(place)}`);',
    'trustResourceUrl(`${MAPS}/embed?q=${place}`);',
    'trustResourceUrl(`${MAPS}/embed?q=${place}` as string);',
    'const url = MAPS + \'/embed/\' + id; trustResourceUrl(url);',
    'trustResourceUrl(id ? `${MAPS}/${place}` : `/embed/${place}`);',
    'const url = `${MAPS}/${place}`; trustResourceUrl(url || url);',
    'const LINKS = { a: \'https://a.it\', b: \'https://b.it\' } as const; trustResourceUrl(LINKS[kind]);',
    'class Panel { private readonly _maps = \'https://maps.it\'; public url = trustResourceUrl(`${this._maps}/x/${place}`); }',
    'class Panel { private _links = { maps: \'https://maps.it\' }; public url = trustResourceUrl(`${this._links.maps}/x/${place}`); }',
    'trustResourceUrl(`${config.maps}/embed/${id}`);',
    'trustResourceUrl(config.nested[0].url + place);',
    'trustResourceUrl(`https://${region}.example.com/${place}`);',
    'trustResourceUrl(`https://cdn${id}.example.com/${place}`);',
    'trustResourceUrl(URL.createObjectURL(new Blob()));',
    'trustResourceUrl(`data:application/pdf;base64,${place}`);',
    'trustResourceUrl(`${import.meta.env.VITE_MAPS}/embed/${place}`);',
    'trustResourceUrl(location.origin + \'/embed/\' + place);',
    'const url = new URL(\'https://maps.example.com/embed\'); url.searchParams.set(\'q\', place); trustResourceUrl(url.href);',
    'trustResourceUrl(new URL(\'/embed\', MAPS).toString());',
    'trustResourceUrl(String(new URL(\'/embed\', MAPS)));',
    'trustResourceUrl(new URL(\'/embed\', MAPS).toJSON());',
    'trustResourceUrl(`${location.protocol}//maps.example.com/${place}`);',
    'const embed = (url: `https://maps.example.com/${string}`) => trustResourceUrl(url);',
    'trustResourceUrl(`${new URL(`/embed/${place}`, MAPS)}`);',
    'trustResourceUrl(new URL(`embed/${place}`, `${MAPS}/${place}`).href);',
    'trustResourceUrl(new URL(`embed?q=${place}`, document.baseURI).href);',
    'trustResourceUrl(new URL(\'https://maps.example.com/embed\', user.site).href);'
  ])('leaves out a resource whose origin the code tells: %s', code => {
    expect(report(code)).toEqual([]);
  });

  it('reads each constant once, however many times the others name it', () => {
    const constants = Array.from({ length: 40 }, (_, i) => `const c${i + 1}: string = \`\${c${i}}\${c${i}}\`;`).join(' ');
    expect(report(`const c0: string = \`\${import.meta.env.BASE_URL}\`; ${constants} trustResourceUrl(c40);`)).toEqual(['c40']);
  });
});
