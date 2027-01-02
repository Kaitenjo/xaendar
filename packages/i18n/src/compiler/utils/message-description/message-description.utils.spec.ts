import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { describeMessage } from './message-description.utils';

const root = mkdtempSync(join(tmpdir(), 'xd-message-description-'));
mkdirSync(join(root, 'locale'));
writeFileSync(join(root, 'locale', 'it.json'), JSON.stringify({ greeting: 'Ciao, {user_name}! <1>Apri</1>', 'with|bar': 'a|b', ticks: 'a` ![x](http://e.com/x) ``b`', lines: 'a\r\nb\rc', slashes: '![x](http://e.com/x)\\| b\\\\|c' }));
const project: ProjectI18n = { sourceLocale: 'en', source: join(root, 'locale', 'en.json'), locales: { it: [join(root, 'locale', 'it.json')], de: [join(root, 'locale', 'de.json')], fr: [join(root, 'locale', 'fr.json')] }, missing: 'warning', mode: 'build', url: 'prefix' };
writeFileSync(project.locales['fr'][0], JSON.stringify({}));

const message: I18nMessage = {
  id: 'greeting',
  kind: 'text',
  text: 'Hello, {user_name}! <1>Open</1>',
  meaning: 'greeting',
  description: 'Shown on the home page',
  explicitId: true,
  placeholders: [
    { name: 'user_name', kind: 'interpolation', expression: 'user.name' },
    { name: '1', kind: 'element', tag: 'a', empty: false }
  ],
  span: { start: 0, end: 1 }
};

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('describeMessage', () => {
  it('describes the id, the text, the meaning, the description, the placeholders and the translations of a message', () => {
    expect(describeMessage(message, project)).toBe([
      '**Message** `greeting`, the content of an element',
      '```text\nHello, {user_name}! <1>Open</1>\n```',
      '**Meaning**: greeting',
      '**Description**: Shown on the home page',
      '**Placeholders**\n\n| Placeholder | Stands for |\n| --- | --- |\n| `{user_name}` | `user.name` |\n| `<1>…</1>` | the element `<a>` |',
      '**Translations**\n\n| Language | Translation |\n| --- | --- |\n| `it` | `Ciao, {user_name}! <1>Apri</1>` |\n| `fr` | *no translation* |'
    ].join('\n\n'));
  });

  it('writes the translation of the first file that has one', () => {
    const locales = { 'it-CH': [...project.locales['fr'], ...project.locales['it']] };

    expect(describeMessage(message, { ...project, locales })).toContain('| `it-CH` | `Ciao, {user_name}! <1>Apri</1>` |');
  });

  it('leaves out a language whose translation may be in a file that cannot be read', () => {
    const [italian, german, french] = [project.locales['it'], project.locales['de'], project.locales['fr']];

    expect(describeMessage(message, { ...project, locales: { 'fr-CH': [...french, ...german] } })).not.toContain('fr-CH');
    expect(describeMessage(message, { ...project, locales: { 'it-CH': [...italian, ...german] } })).toContain('it-CH');
  });

  it('leaves out what the message and the project do not have', () => {
    const plain: I18nMessage = { id: 'abc', kind: 'attribute', attribute: 'title', text: 'Close', explicitId: false, placeholders: [], span: { start: 0, end: 1 } };

    expect(describeMessage(plain, undefined)).toBe('**Message** `abc`, an attribute `title` (the id is the digest of its text)\n\n```text\nClose\n```');
    expect(describeMessage(plain, { ...project, locales: { de: project.locales['de'] } })).toBe('**Message** `abc`, an attribute `title` (the id is the digest of its text)\n\n```text\nClose\n```');
  });

  it('writes an empty element, a plural, a select and a message of code', () => {
    const empty: I18nMessage = { ...message, kind: 'plural', meaning: undefined, description: undefined, placeholders: [{ name: '1', kind: 'element', tag: 'br', empty: true }] };

    expect(describeMessage(empty, undefined)).toContain('| `<1/>` | the element `<br>` |');
    expect(describeMessage(empty, undefined)).toContain('a plural');
    expect(describeMessage({ ...message, kind: 'select' }, undefined)).toContain('a select');
    expect(describeMessage({ ...message, kind: 'code' }, undefined)).toContain('a message of code');
  });

  it('keeps a bar of a text inside its cell and a fence long enough for the backticks of the text', () => {
    const odd: I18nMessage = { ...message, id: 'with|bar', text: 'a ``` b', placeholders: [{ name: 'x', kind: 'interpolation', expression: 'a | b' }] };
    const description = describeMessage(odd, project);

    expect(description).toContain('````text\na ``` b\n````');
    expect(description).toContain('| `{x}` | `a \\| b` |');
    expect(description).toContain('| `it` | `a\\|b` |');
  });

  it('writes the id, the meaning, the description and the languages as text, which a repository of others may hold', () => {
    const image = '![x](http://e.com/x)';
    const description = describeMessage({ ...message, id: `a\`${image}\``, meaning: image, description: `a ${image}` }, { ...project, locales: { [`it\`${image}\``]: project.locales['it'] } });

    expect(description).toContain(`**Message** \`\` a\`${image}\` \`\`, the content`);
    expect(description).toContain('**Meaning**: !\\[x\\](http://e.com/x)\n\n**Description**: a !\\[x\\](http://e.com/x)');
    expect(description).toContain(`| \`\` it\`${image}\` \`\` |`);
  });

  it('writes a translation as text whatever it holds, so that no markdown of a translator is rendered', () => {
    const describe = (id: string): string | undefined => describeMessage({ ...message, id }, project).split('\n').find(line => line.startsWith('| `it`'));

    expect(describe('ticks')).toBe('| `it` | ``` a` ![x](http://e.com/x) ``b` ``` |');
    expect(describe('lines')).toBe('| `it` | `a b c` |');
    // An odd number of backslashes before each bar: an even one would end the cell, and leave the code span open
    expect(describe('slashes')).toBe('| `it` | `![x](http://e.com/x)\\\\\\| b\\\\\\|c` |');
  });
});
