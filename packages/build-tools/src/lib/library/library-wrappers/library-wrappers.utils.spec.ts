import type { ComponentMetadata } from '@xaendar/compiler';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import type { CustomElementsManifestDeclaration } from '../../types/custom-elements-manifest/custom-elements-manifest-declaration.type';
import type { ElementWrapper } from '../../types/element-wrapper.type';
import type { FormAttribute } from '../../types/form-attribute.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { addWrappersToPackageJson, collectElementWrappers, writeLibraryWrappers } from './library-wrappers.utils';

/**
 * What a case declares of an element: its inputs, `required` or not, its models and its events by the name of the
 * metadata, its description in the Custom Elements Manifest, the attributes it takes as a field of a form and the inputs
 * taking `null` or a boolean.
 */
type Fixture = {
  readonly selector: string;
  readonly inputs?: Readonly<Record<string, boolean>>;
  readonly events?: readonly string[];
  readonly declaration?: Partial<CustomElementsManifestDeclaration>;
  readonly formField?: readonly FormAttribute[];
  readonly nullInputs?: readonly string[];
  readonly booleans?: readonly string[];
};

/**
 * Collects the wrappers of elements, each one the class `Card` of a module of its own.
 *
 * @param fixtures - The elements.
 * @returns The wrappers.
 */
function collect(...fixtures: readonly Fixture[]): ElementWrapper[] {
  const elements = fixtures.map(({ selector }, index): LibraryElement => ({ selector, local: index ? `Card${index + 1}` : 'Card', className: 'Card', exportName: 'Card', module: `card-${index}`, type: index ? `Card${index + 1}<any>` : 'Card' }));
  const analysis = {
    declarations: new Map(fixtures.map(({ inputs = {}, events = [] }, index) => [`card-${index}#Card`, {
      properties: new Map(Object.entries(inputs).map(([name, required]) => [name, { name, required }])),
      events: new Map(events.map(name => [name, { type: 'string' }]))
    } as unknown as ComponentMetadata]))
  } as unknown as LibraryAnalysis;
  const modules = fixtures.map(({ selector, declaration }, index) => ({
    kind: 'javascript-module' as const,
    path: `card-${index}.js`,
    declarations: [{ kind: 'class' as const, customElement: true as const, tagName: selector, name: 'Card', ...declaration }],
    exports: []
  }));
  return collectElementWrappers(analysis, elements, { schemaVersion: '2.1.0', modules }, new Map(fixtures.flatMap(({ selector, formField }) => formField ? [[selector, { attributes: formField, members: formField }]] : [])), {
    booleans: new Set(fixtures.flatMap(({ selector, booleans = [] }) => booleans.map(name => `${selector}.${name}`))),
    nulls: new Set(fixtures.flatMap(({ selector, nullInputs = [] }) => nullInputs.map(name => `${selector}.${name}`)))
  });
}

describe('collectElementWrappers()', () => {
  it('describes the inputs and the events of an element, the events of its models with their input', () => {
    const [card] = collect({
      selector: 'ui-card',
      inputs: { heading: true, closable: false, open: false },
      events: ['openChange', 'closed'],
      booleans: ['closable'],
      declaration: {
        description: 'A card.',
        members: [
          { kind: 'field', name: 'heading', type: { text: 'string' }, description: 'The title.' },
          { kind: 'field', name: 'closable', type: { text: 'boolean | undefined' } },
          { kind: 'field', name: 'opened' },
          { kind: 'method', name: 'close', return: { type: { text: 'void' } } }
        ],
        events: [{ name: 'openChange', type: { text: 'CustomEvent<boolean>' } }, { name: 'closed', type: { text: 'CustomEvent<string>' }, deprecated: true }]
      }
    });

    expect(card).toEqual({
      name: 'UiCard',
      selector: 'ui-card',
      module: 'card-0',
      exportName: 'Card',
      type: '_Element',
      doc: 'A card.',
      inputs: [
        { name: 'heading', doc: 'The title.', required: true, boolean: false },
        { name: 'closable', doc: '', required: false, boolean: true },
        { name: 'opened', doc: '', required: false, boolean: false, change: 'openChange' }
      ],
      events: [{ name: 'closed', doc: '@deprecated' }]
    });
  });

  it('gives a field of a form the attributes the browser reads on it, unless they are its inputs', () => {
    const members = [{ kind: 'field' as const, name: 'name' }];
    const [rating, field, card] = collect({ selector: 'ui-rating', formField: ['disabled', 'name', 'form'] }, { selector: 'ui-field', formField: ['disabled', 'form'], inputs: { name: false }, declaration: { members } }, { selector: 'ui-card' });

    expect(rating.formAttributes).toEqual(['disabled', 'name', 'form']);
    expect(field.formAttributes).toEqual(['disabled', 'form']);
    expect(card).not.toHaveProperty('formAttributes');
  });

  it('names each wrapper once, with an identifier', () => {
    expect(collect({ selector: 'x-a1' }, { selector: 'x-a-1' }, { selector: 'x-😀b' }).map(({ name, type }) => [name, type])).toEqual([['XA1', '_Element'], ['XA12', '_Element<any>'], ['Xb', '_Element<any>']]);
  });

  it.each([
    ['value', {}, 'value', true],
    ['checked', {}, 'checked', true],
    ['value', { nullInputs: ['value'] }, 'value', undefined],
    ['value', { nullInputs: ['checked'] }, 'value', true],
    ['value', { required: true }, 'value', undefined],
    ['open', {}, undefined, undefined]
  ])('finds the model "%s" %o a form binds, telling whether its initial value replaces null', (name, { required = false, nullInputs }: { required?: boolean, nullInputs?: string[] }, form, formInitial) => {
    const [field] = collect({
      selector: 'ui-field',
      inputs: { [name]: required },
      events: [`${name}Change`],
      declaration: { members: [{ kind: 'field', name }] },
      nullInputs
    });

    expect([field.form?.name, field.formInitial]).toEqual([form, formInitial]);
  });

  it('takes the model value before checked, and never an input that is not a model', () => {
    const members = [{ kind: 'field' as const, name: 'checked' }, { kind: 'field' as const, name: 'value' }];

    expect(collect({ selector: 'ui-field', inputs: { checked: false, value: false }, events: ['checkedChange', 'valueChange'], declaration: { members } })[0].form?.name).toBe('value');
    expect(collect({ selector: 'ui-field', inputs: { checked: false, value: false }, events: ['checkedChange'], declaration: { members } })[0].form?.name).toBe('checked');
  });
});

describe('writeLibraryWrappers()', () => {
  let outDir: string;

  afterEach(() => rmSync(outDir, { recursive: true, force: true }));

  /**
   * Reads a file of the wrappers.
   *
   * @param path - Its path in their folder.
   * @returns Its content.
   */
  const read = (path: string) => readFileSync(`${outDir}/xaendar-wrappers/${path}`, 'utf-8');

  it('writes the modules defining the elements and, for each framework, a module per element and their index', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-wrappers-`));
    await writeLibraryWrappers(outDir, collect({ selector: 'ui-card' }, { selector: 'ui-tile' }), ['angular', 'vue']);

    expect(readdirSync(`${outDir}/xaendar-wrappers`, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => toPosixPath(`${entry.parentPath}/${entry.name}`).slice(`${outDir}/xaendar-wrappers/`.length)).sort()).toEqual([
      'angular/index.d.ts', 'angular/index.js', 'angular/runtime.d.ts', 'angular/runtime.js', 'angular/ui-card.d.ts', 'angular/ui-card.js', 'angular/ui-tile.d.ts', 'angular/ui-tile.js',
      'elements/server/ui-card.js', 'elements/server/ui-tile.js', 'elements/ui-card.js', 'elements/ui-tile.js',
      'lifecycle.js', 'signals.js', 'types.d.ts',
      'vue/index.d.ts', 'vue/index.js', 'vue/runtime.d.ts', 'vue/runtime.js', 'vue/ui-card.d.ts', 'vue/ui-card.js', 'vue/ui-tile.d.ts', 'vue/ui-tile.js'
    ]);
    expect(read('elements/ui-card.js')).toBe('import \'../signals.js\';\nimport \'../../card-0.js\';\n');
    // Not `globalThis.Signal`, which an element with that id is too
    expect(read('signals.js')).toContain('Object.hasOwn(globalThis, \'Signal\') || loadSignals();');
    expect(read('types.d.ts')).toContain('Name extends keyof ElementEventMap<Element> ? ElementEventMap<Element>[Name] : CustomEvent;');
    expect(read('elements/server/ui-card.js')).toContain('if (typeof customElements !== \'undefined\') {\n  import(\'../../../card-0.js\');\n}');
    expect(read('angular/index.js')).toBe('export { UiCard } from \'./ui-card.js\';\nexport { UiTile } from \'./ui-tile.js\';\n');
    // With the types of the tags: the ones of the DOM for the references of Angular, the ones of Vue under the same path
    expect(read('angular/index.d.ts')).toBe(`import type {} from '../../xaendar-elements.js';\n${read('angular/index.js')}`);
    expect(read('vue/index.d.ts')).toBe(`import type {} from '../../xaendar-vue.js';\n${read('vue/index.js')}`);
  });

  it('writes the wrappers of the frameworks asked only', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-wrappers-`));
    await writeLibraryWrappers(outDir, collect({ selector: 'ui-card' }), ['vue']);

    expect(readdirSync(`${outDir}/xaendar-wrappers`).sort()).toEqual(['elements', 'lifecycle.js', 'signals.js', 'types.d.ts', 'vue']);
  });
});

describe('addWrappersToPackageJson()', () => {
  it('exports the wrappers, whose elements are side effects, with their frameworks among the optional peers', () => {
    const packageJson = { name: '@acme/ui', exports: { '.': './public-api.js', './vue': { types: './xaendar-vue.d.ts' } }, sideEffects: ['./card-0.js'], imports: { '#own': './own.js' }, peerDependencies: { '@xaendar/core': '^1.2.0', vue: '^3.5.0' } } as unknown as LibraryPackageJson;
    addWrappersToPackageJson(packageJson, collect({ selector: 'ui-card' }), ['angular', 'vue']);

    expect(packageJson).toEqual({
      name: '@acme/ui',
      exports: {
        '.': './public-api.js',
        './vue': { types: './xaendar-wrappers/vue/index.d.ts', default: './xaendar-wrappers/vue/index.js' },
        './angular': { types: './xaendar-wrappers/angular/index.d.ts', default: './xaendar-wrappers/angular/index.js' }
      },
      sideEffects: ['./card-0.js', './xaendar-wrappers/signals.js', './xaendar-wrappers/elements/*.js', './xaendar-wrappers/elements/server/*.js'],
      imports: { '#own': './own.js', '#xaendar-elements/*': { browser: './xaendar-wrappers/elements/*.js', default: './xaendar-wrappers/elements/server/*.js' } },
      peerDependencies: { '@angular/core': '>=18.0.0', vue: '^3.5.0', '@xaendar/core': '^1.2.0' },
      peerDependenciesMeta: { '@angular/core': { optional: true }, vue: { optional: true } }
    });
  });

  it('adds the forms of Angular only when an element has a model they bind', () => {
    const packageJson = { name: '@acme/ui', exports: {}, sideEffects: [] } as unknown as LibraryPackageJson;
    addWrappersToPackageJson(packageJson, collect({ selector: 'ui-field', inputs: { value: false }, events: ['valueChange'], declaration: { members: [{ kind: 'field', name: 'value' }] } }), ['angular']);

    expect(packageJson.peerDependencies).toEqual({ '@angular/core': '>=18.0.0', '@angular/forms': '>=18.0.0' });
  });
});
