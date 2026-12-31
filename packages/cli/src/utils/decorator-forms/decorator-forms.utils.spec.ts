// @vitest-environment happy-dom
import { transformAsync } from '@babel/core';
import { IMAGE_LIST_ATTRIBUTES, RESOURCE_URL_ATTRIBUTES, URL_ATTRIBUTES } from '@xaendar/internals';
import { describe, expect, it, vi } from 'vitest';
import { linkDecoratorForms } from './decorator-forms.utils';

/**
 * What `@xaendar/core` exports, by name: imported without its types, which need the globals the CLI does not have.
 */
const core = await vi.importActual<Record<string, unknown>>('@xaendar/core');

/**
 * The code of a TypeScript module once the plugin wrote the forms of its decorators, before the decorators are compiled.
 */
async function link(code: string): Promise<string> {
  const result = await transformAsync(code, { babelrc: false, configFile: false, filename: 'card.ts', parserOpts: { plugins: ['typescript', 'decorators', 'decoratorAutoAccessors'] }, plugins: [linkDecoratorForms] });
  return result!.code!;
}

describe('linkDecoratorForms()', () => {
  it('writes the export of each form of Query a module uses, which core exports, in place of Query', async () => {
    const Query = core.Query as Record<string, unknown>;
    const forms = Object.keys(Query);
    const code = await link(`import { Query } from '@xaendar/core';\nclass Card {\n  @Query('a') accessor plain;\n${forms.map(form => `  @Query.${form}('b') accessor ${form};\n`).join('')}}`);

    expect(forms.length).toBeGreaterThan(0);
    expect(core._Query).toBe(Query);
    expect(code).toContain('@_Query(\'a\')\n  accessor plain');
    for (const form of forms) {
      const name = `_Query${form[0].toUpperCase()}${form.slice(1)}`;
      expect(core[name]).toBe(Query[form]);
      expect(code).toContain(`@${name}('b')\n  accessor ${form};`);
    }

    expect(code).not.toMatch(/\bQuery[.(]/);
  });

  it('adds an export once to the import of the decorator, under a free name, following the name the module gives the decorator', async () => {
    const code = await link(`import './polyfill';
import { Query as Find, WebComponent } from '@xaendar/core';
const _QueryRef = 1;
class Card {
  @Find.ref<HTMLInputElement>('first') accessor first: unknown;
  @Find.ref('second', { read: Tooltip }) accessor second: unknown;
}`);

    expect(code).toBe(`import './polyfill';
import { Query as Find, WebComponent, _QueryRef as _QueryRef2 } from '@xaendar/core';
const _QueryRef = 1;
class Card {
  @_QueryRef2<HTMLInputElement>('first')
  accessor first: unknown;
  @_QueryRef2('second', {
    read: Tooltip
  })
  accessor second: unknown;
}`);
  });

  it('writes the export of HostAttribute the literal name needs, which core exports, checking every name that may hold URLs', async () => {
    const formOf = async (argument: string) => /@(\w+)\(/.exec(await link(`import { HostAttribute } from '@xaendar/core';\nclass Card {\n  @HostAttribute(${argument}) accessor a;\n}`))![1];
    const urls = [...URL_ATTRIBUTES, ...IMAGE_LIST_ATTRIBUTES, 'ping', 'HREF', ...[...RESOURCE_URL_ATTRIBUTES.values()].flat()];
    for (const name of urls) {
      expect(await formOf(`'${name}'`)).toBe('_HostUrlAttribute');
    }

    for (const name of ['role', 'aria-checked', 'data-src', 'title', 'classes', 'partial']) {
      expect(await formOf(`'${name}'`)).toBe('_HostAttribute');
    }

    for (const name of ['class', 'part', 'class.on', 'part.tab', 'style.width.px', 'style.--accent']) {
      expect(await formOf(`'${name}'`)).toBe('_HostStyling');
    }

    expect(await formOf('\'style\'')).toBe('_HostStyle');
    for (const argument of ['NAME', '`role`', '']) {
      expect(await formOf(argument)).toBe('HostAttribute');
    }

    expect(await link('import { HostAttribute } from \'@xaendar/core\';\nuse(HostAttribute);')).toContain('use(HostAttribute)');
    for (const form of ['_HostAttribute', '_HostStyle', '_HostStyling', '_HostUrlAttribute']) {
      expect(core[form]).toBeTypeOf('function');
    }
  });

  it('writes the export of HostListener for an event of the host element, which core exports, keeping the whole one for a target, a key and a name that is no literal', async () => {
    const formOf = async (argument: string) => /@(\w+)\(/.exec(await link(`import { HostListener } from '@xaendar/core';\nclass Card {\n  @HostListener(${argument}) handle() {}\n}`))![1];
    for (const argument of ['\'click\'', '\'keydown\', { once: true }', '\'value-change\'']) {
      expect(await formOf(argument)).toBe('_HostListener');
    }

    for (const argument of ['\'window:resize\'', '\'keydown.enter\'', '\'\'', 'NAME', '`click`', '']) {
      expect(await formOf(argument)).toBe('HostListener');
    }

    expect(await link(`import { HostListener } from '@xaendar/core';\nexport const listens = HostListener;`)).not.toContain('_HostListener');
    expect(core._HostListener).toBeTypeOf('function');
  });

  it('leaves the decorator whole when a module uses it in any other way, or takes it from elsewhere', async () => {
    const sources = [
      'import { Query } from \'@xaendar/core\';\nuse(Query);\nuse(Query.name);\nuse(Query[form]);\nuse(shared.Query);\ntype Form = typeof Query.ref;',
      'import * as core from \'@xaendar/core\';\ncore.Query.ref(\'a\');',
      'import { "Query" as Find } from \'@xaendar/core\';\nFind.ref(\'a\');',
      'import Query from \'@xaendar/core\';\nQuery.ref(\'a\');',
      'import { Query } from \'./query\';\nQuery.ref(\'a\');',
      'import { Property } from \'@xaendar/core\';\nfunction find(Query) {\n  Query.ref(\'a\');\n}',
      'Query.ref(\'a\');'
    ];

    for (const source of sources) {
      expect(await link(source)).toBe(source);
    }
  });

  it('is done before the decorators are compiled, in whatever order the module declares the class and the import', async () => {
    const result = await transformAsync('class Card { @Query.ref(\'a\') accessor a; }\nimport { Query } from \'@xaendar/core\';', { babelrc: false, configFile: false, plugins: [linkDecoratorForms, ['@babel/plugin-proposal-decorators', { version: '2023-11' }]] });

    expect(result!.code).toContain('_QueryRef(\'a\')');
    expect(result!.code).not.toMatch(/\bQuery\.ref/);
  });
});
