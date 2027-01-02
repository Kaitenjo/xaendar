import { createRegistry } from '@xaendar/compiler';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTemplateAttributeValueCompletions, getTemplateBindingCompletions, getTemplateKeywordCompletions } from '../template-completions/template-completions';
import { getTemplateDefinition } from '../template-definition/template-definition';
import { getTemplateSemanticTokens } from '../template-semantic-tokens/template-semantic-tokens';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import { toPosixPath } from '../utils/path/path.utils';
import { getTemplateHover } from './template-hover';

const registry = createRegistry([i18nExtension]);
const source = '<h1 i18n="greeting|On the home@@home.title" title="Close" i18n.title="d">Hello, { title }!</h1>\n@plural (items.length, \'@@cart\') { @one { One } @other { { items.length } items } }';
let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
  project.write('xaendar.json', JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/it.json' } } }));
  project.write('locale/messages.en.json', '{\n  "cart": "x",\n  "home.title": "Hello, {title}!"\n}\n');
  project.write('locale/it.json', '{\n  "home.title": "Ciao, {title}!"\n}\n');
});

afterAll(() => {
  project.dispose();
});

describe('the completions of the i18n extension', () => {
  it('proposes the markers on an element, i18n.<attribute> for each attribute it writes', () => {
    const template = '<img alt="x" title="y" ';

    expect(getTemplateBindingCompletions([], template, template.length, registry)?.map(({ name }) => name)).toEqual(['i18n', 'i18n.alt', 'i18n.title']);
    expect(getTemplateBindingCompletions([], '<img i18n i18n.alt="d" alt="x" ', 31, registry)?.map(({ name }) => name)).toEqual([]);
  });

  it('proposes the syntax of the value of a marker as snippets', () => {
    const template = '<h1 i18n="">Hello</h1>';
    const completions = getTemplateAttributeValueCompletions(project.path('src/app.html'), template, 10, registry);

    expect(completions?.map(({ name }) => name)).toEqual(['meaning|description@@id', 'meaning|description', 'description', '@@id']);
    expect(completions?.[0]).toEqual(expect.objectContaining({ snippet: '${1:meaning}|${2:description}@@${3:id}', replacementSpan: { start: 10, end: 10 } }));
    expect(getTemplateAttributeValueCompletions(project.path('src/app.html'), '<h1 title="">Hello</h1>', 11, registry)).toBeUndefined();
  });

  it('proposes the blocks, and in a @plural the branches it does not write yet, not twice', () => {
    const complete = (template: string) => getTemplateKeywordCompletions(project.path('src/app.html'), template, template.length, registry)?.map(({ name }) => name);

    expect(complete('@')).toEqual(expect.arrayContaining(['@plural', '@select']));
    expect(complete('@plural (n) { @one { a } @')).toEqual(['@case', '@zero', '@two', '@few', '@many', '@other']);
    expect(complete('@plural (n) { @one { a } @other { b } @')).toEqual(['@case', '@zero', '@two', '@few', '@many']);
    expect(complete('@select (s) { @case (\'a\') { a } @')).toEqual(['@case', '@other']);
    expect(complete('@select (s) { @case (\'a\') { a } @other { b } @')).toEqual(['@case']);
  });
});

describe('the editor of the messages of a template', () => {
  it('shows a message on its marker, with its translations from the catalogs of the project', async () => {
    const { analysis } = await project.analyze(source, registry);
    const hover = getTemplateHover(analysis!, source.indexOf('home.title'));

    expect(hover?.span).toEqual({ start: 4, end: source.indexOf(' title="Close"') });
    expect(hover?.contents).toContain('**Message** `home.title`');
    expect(hover?.contents).toContain('| `it` | `Ciao, {title}!` |');
    expect(getTemplateHover(analysis!, source.indexOf('@plural') + 2)?.contents).toContain('**Message** `cart`, a plural');
    expect(getTemplateHover(analysis!, source.indexOf('Hello'))).toBeUndefined();
  });

  it('shows the message of an attribute inside another message, its values placeholders', async () => {
    const nested = '<label i18n="@@home.title">Hello <input i18n.placeholder="@@hint" placeholder="{ `At ${ title }` }" /></label>';
    const { analysis } = await project.analyze(nested, registry);
    const marker = nested.indexOf('i18n.placeholder');

    expect(getTemplateHover(analysis!, marker)).toEqual({ contents: expect.stringContaining('At {title}') as string, span: { start: marker, end: marker + 'i18n.placeholder="@@hint"'.length } });
    expect(getTemplateHover(analysis!, nested.indexOf('@@home'))?.contents).toContain('Hello <1/>');
    expect(getTemplateSemanticTokens(analysis!).map(({ span }) => nested.slice(span.start, span.end))).toEqual(expect.arrayContaining(['i18n.placeholder']));
  });

  it('leads from a message to its key in the catalogs', async () => {
    const { analysis } = await project.analyze(source, registry);

    expect(getTemplateDefinition(analysis!, source.indexOf('home.title')).map(({ fileName }) => toPosixPath(fileName))).toEqual([project.path('locale/messages.en.json'), project.path('locale/it.json')]);
    expect(getTemplateDefinition(analysis!, source.indexOf('@plural') + 2).map(({ fileName }) => toPosixPath(fileName))).toEqual([project.path('locale/messages.en.json')]);
    expect(getTemplateDefinition(analysis!, source.indexOf('Hello'))).toEqual([]);
  });

  it('colors the markers and the keywords of the blocks', async () => {
    const { analysis } = await project.analyze(source, registry);
    const tokens = getTemplateSemanticTokens(analysis!).map(({ span, type }) => `${source.slice(span.start, span.end)}:${type}`);

    expect(tokens).toEqual(expect.arrayContaining(['i18n:decorator', 'i18n.title:decorator', '@plural:decorator', '@one:decorator', '@other:decorator']));
  });
});
