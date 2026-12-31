import { LIBRARY_FORMAT, type LibraryManifest, type LibraryManifestDeclaration } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Program } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { analyzeLibrary, createLibraryProgram } from '../library-analysis/library-analysis.utils';
import { collectLibraryElements } from '../library-element-types/library-element-types.utils';
import { collectFormFields, collectInputTypes } from './library-form-fields.utils';

/**
 * Temporary directory holding the fixture libraries, a folder for each case.
 */
let root: string;

/**
 * Incrementing id giving each case a library of its own.
 */
let counter = 0;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-form-fields-'))));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Describes a component of the library `@acme/base` the components under test extend, as its manifest does.
 *
 * @param className - The name of its class.
 * @returns The description.
 */
function toBaseDeclaration(className: string): LibraryManifestDeclaration {
  return { type: 'component', className, selector: `base-${className.toLowerCase()}`, module: '.', types: './index.d.ts', inputs: [], events: [] };
}

/**
 * The files of a library whose elements are the given classes, the packages they import included.
 *
 * @param classes - The class of each element, `Element` in its text, by tag, with its decorator.
 * @returns The files, by path relative to the folder of the library.
 */
function toFiles(classes: Record<string, string>): Record<string, string> {
  return {
    'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true }, include: ['src/**/*.ts'] }),
    'node_modules/@xaendar/core/package.json': '{ "name": "@xaendar/core", "types": "index.d.ts" }',
    'node_modules/@xaendar/core/index.d.ts': 'export declare class CustomElement { onInit?(): void; }\nexport declare class CustomDirective { onInit?(): void; }\nexport declare const WebComponent: any;\nexport declare const Directive: any;\nexport declare const Model: any;\nexport declare const Property: any;\nexport type InputSignal<Value> = { (): Value };\nexport type ModelSignal<Value> = InputSignal<Value> & { set(value: Value): void };\n',
    'node_modules/@xaendar/forms/package.json': '{ "name": "@xaendar/forms", "types": "index.d.ts" }',
    'node_modules/@xaendar/forms/index.d.ts': 'import { CustomDirective } from \'@xaendar/core\';\nexport declare class FormAssociatedDirective extends CustomDirective { formDisabledCallback(disabled: boolean): void; }\nexport declare class OtherDirective extends CustomDirective {}\n',
    'node_modules/@acme/base/package.json': JSON.stringify({ name: '@acme/base', version: '1.0.0', types: 'index.d.ts', exports: { '.': { types: './index.d.ts' } }, xaendar: { manifest: './xaendar-manifest.json' } }),
    'node_modules/@acme/base/index.d.ts': 'import { CustomElement } from \'@xaendar/core\';\nexport declare class Field extends CustomElement {}\nexport declare class Card extends CustomElement {}\n',
    'node_modules/@acme/base/xaendar-manifest.json': JSON.stringify({ schemaVersion: LIBRARY_FORMAT, name: '@acme/base', version: '1.0.0', xaendar: '1.0.0', ssr: false, exports: { '.': { Field: 'index#Field', Card: 'index#Card' } }, declarations: { 'index#Field': { ...toBaseDeclaration('Field'), formAssociated: true }, 'index#Card': toBaseDeclaration('Card') }, selectors: ['base-field', 'base-card'] } satisfies LibraryManifest),
    'src/element.html': '<p></p>',
    'src/public-api.ts': Object.keys(classes).map(selector => `export * from './${selector}';`).join('\n'),
    'src/base.ts': 'import { CustomElement } from \'@xaendar/core\';\nexport class StaticBase extends CustomElement { static formAssociated = true; }\nexport const mixin = (Base: any): any => Base;\n',
    ...Object.fromEntries(Object.entries(classes).map(([selector, text], index) => [`src/${selector}.ts`, `import { CustomDirective, CustomElement, Directive, InputSignal, Model, ModelSignal, Property, WebComponent } from '@xaendar/core';\nimport { FormAssociatedDirective, OtherDirective } from '@xaendar/forms';\nimport { mixin, StaticBase } from './base';\n${text.replace('Element', `Element${index}`)}\n`]))
  };
}

/**
 * Reads a library whose elements are the given classes (see {@link toFiles}).
 *
 * @param classes - The class of each element.
 * @returns What the functions under test read of it.
 */
async function readLibrary(classes: Record<string, string>): Promise<[LibraryAnalysis, readonly LibraryElement[], Program]> {
  const folder = `${root}/${counter++}`;
  for (const [path, content] of Object.entries(toFiles(classes))) {
    mkdirSync(dirname(`${folder}/${path}`), { recursive: true });
    writeFileSync(`${folder}/${path}`, content);
  }

  const library = { name: '@acme/ui', root: folder, entry: `${folder}/src/public-api.ts`, ssr: false, customElements: [] };
  const program = createLibraryProgram(library, `${folder}/dist`);
  const analysis = await analyzeLibrary(library, program);
  return [analysis, collectLibraryElements(analysis)!, program];
}

describe('collectFormFields()', () => {
  it('finds the elements a host directive, a static field or an ancestor makes fields of a form', async () => {
    const library = await readLibrary({
      'ui-class': '@WebComponent({ selector: \'ui-class\', templateUrl: \'./element.html\', hostDirectives: [OtherDirective, FormAssociatedDirective] }) export class Element extends CustomElement {}',
      'ui-object': '@WebComponent({ selector: \'ui-object\', templateUrl: \'./element.html\', hostDirectives: ([{ directive: FormAssociatedDirective, events: [] }] as const) }) export class Element extends CustomElement {}',
      'ui-static': '@WebComponent({ selector: \'ui-static\', templateUrl: \'./element.html\' }) export class Element extends CustomElement { static formAssociated = true; }',
      'ui-getter': '@WebComponent({ selector: \'ui-getter\', templateUrl: \'./element.html\' }) export class Element extends CustomElement { static get formAssociated(): boolean { return true; } }',
      'ui-static-parent': '@WebComponent({ selector: \'ui-static-parent\', templateUrl: \'./element.html\' }) export class Element extends StaticBase {}',
      'ui-decorated-parent': '@WebComponent({ selector: \'ui-decorated-parent\', templateUrl: \'./element.html\' }) export class Element extends Decorated {}\n@WebComponent({ selector: \'ui-parent\', templateUrl: \'./element.html\', hostDirectives: [FormAssociatedDirective] }) class Decorated extends CustomElement {}',
      'ui-other': '@WebComponent({ selector: \'ui-other\', templateUrl: \'./element.html\', hostDirectives: [OtherDirective] }) export class Element extends CustomElement { static formAssociated = false; }',
      'ui-mixin': '@WebComponent({ selector: \'ui-mixin\', templateUrl: \'./element.html\' }) export class Element extends mixin(CustomElement) {}',
      'ui-plain': 'const sealed = (klass: unknown, context: unknown) => undefined;\nconst named = () => sealed;\n@sealed @named() @WebComponent({ selector: \'ui-plain\', templateUrl: \'./element.html\' }) export class Element extends CustomElement {}'
    });
    expect(Array.from(collectFormFields(...library).keys()).sort()).toEqual(['ui-class', 'ui-decorated-parent', 'ui-getter', 'ui-object', 'ui-static', 'ui-static-parent']);
  });

  it('reads from the manifest of another library whether an ancestor is a field of a form, whose declarations do not tell', async () => {
    const library = await readLibrary({
      'ui-inherited': 'import { Field } from \'@acme/base\';\nclass Middle extends Field {}\n@WebComponent({ selector: \'ui-inherited\', templateUrl: \'./element.html\' }) export class Element extends Middle {}',
      'ui-card': 'import { Card } from \'@acme/base\';\n@WebComponent({ selector: \'ui-card\', templateUrl: \'./element.html\' }) export class Element extends Card {}'
    });
    expect(Array.from(collectFormFields(...library).keys())).toEqual(['ui-inherited']);
  });

  it('gives the attributes no input has the name of, and the ones the class has a member named like, a private or an inherited one too, but no setter', async () => {
    const library = await readLibrary({
      'ui-plain': '@WebComponent({ selector: \'ui-plain\', templateUrl: \'./element.html\' }) export class Element extends StaticBase { readonly #form = 1; }',
      'ui-members': 'class Named extends StaticBase { public name = \'\'; }\n@WebComponent({ selector: \'ui-members\', templateUrl: \'./element.html\' }) export class Element extends Named { private readonly form = 1; }',
      'ui-reflected': '@WebComponent({ selector: \'ui-reflected\', templateUrl: \'./element.html\' }) export class Element extends StaticBase { get name(): string { return this.getAttribute(\'name\') ?? \'\'; } set name(value: string) { this.setAttribute(\'name\', value); } get form(): null { return null; } }',
      'ui-input': '@WebComponent({ selector: \'ui-input\', templateUrl: \'./element.html\' }) export class Element extends StaticBase { @Property() accessor disabled!: InputSignal<boolean>; }',
      'ui-exposed': '@Directive({ selector: \'named\' }) class Named extends CustomDirective { @Property() accessor label!: InputSignal<string>; }\n@WebComponent({ selector: \'ui-exposed\', templateUrl: \'./element.html\', hostDirectives: [{ directive: Named, properties: [{ name: \'label\', alias: \'name\' }] }] }) export class Element extends StaticBase {}'
    });
    expect(Object.fromEntries(collectFormFields(...library))).toEqual({
      'ui-plain': { attributes: ['disabled', 'name', 'form'], members: [] },
      'ui-members': { attributes: ['disabled', 'name', 'form'], members: ['name', 'form'] },
      'ui-reflected': { attributes: ['disabled', 'name', 'form'], members: ['form'] },
      'ui-input': { attributes: ['name', 'form'], members: [] },
      'ui-exposed': { attributes: ['disabled', 'form'], members: [] }
    });
  });
});

describe('collectInputTypes()', () => {
  /**
   * Writes the class of an element with a model `value`.
   *
   * @param type - The type of the model.
   * @returns The class.
   */
  const withValue = (type: string) => `type Tone = 'a' | 'b';\ntype Choice = Tone | null;\n@WebComponent({ selector: 'ui-field', templateUrl: './element.html' }) export class Element extends CustomElement { @Model() accessor value!: ModelSignal<${type}>; }`;

  it.each([
    ['string | null', true],
    ['Choice', true],
    ['Choice | undefined', true],
    ['number | Choice', true],
    ['null', true],
    ['any', true],
    ['unknown', true],
    ['Tone', false],
    ['string | undefined', false],
    ['Map<string, string | null | undefined>', false]
  ])('tells whether a model of type %s takes null', async (type, takesNull) => {
    expect(Array.from(collectInputTypes(...await readLibrary({ 'ui-field': withValue(type) })).nulls)).toEqual(takesNull ? ['ui-field.value'] : []);
  });

  it.each([
    ['boolean', true],
    ['boolean | \'mixed\'', true],
    ['boolean | null | undefined', true],
    ['Flag', true],
    ['number | Flag', true],
    ['boolean | string', false],
    ['boolean | \'\'', false],
    ['string', false],
    ['false', false],
    ['any', false],
    ['unknown', false]
  ])('tells whether an input of type %s may be given by its name alone', async (type, isBoolean) => {
    expect(Array.from(collectInputTypes(...await readLibrary({ 'ui-field': `type Flag = boolean | null;\n${withValue(type)}` })).booleans)).toEqual(isBoolean ? ['ui-field.value'] : []);
  });

  it('reads the input of a host directive by the name it is exposed with', async () => {
    const library = await readLibrary({
      'ui-exposed': '@Directive({ selector: \'uiField\' }) export class Field extends CustomDirective { @Model() accessor text!: ModelSignal<Date | null>; @Model() accessor value!: ModelSignal<string | null>; }\n@WebComponent({ selector: \'ui-exposed\', templateUrl: \'./element.html\', hostDirectives: [{ directive: Field, properties: [{ name: \'text\', alias: \'checked\' }, { name: \'value\', alias: \'other\' }] }] }) export class Element extends CustomElement {}',
      'ui-inputs': '@WebComponent({ selector: \'ui-inputs\', templateUrl: \'./element.html\' }) export class Element extends CustomElement { @Property() accessor label!: InputSignal<string | null>; @Property() accessor value: any; @Model() accessor checked!: ModelSignal<boolean>; }'
    });

    const { booleans, nulls } = collectInputTypes(...library);
    expect(Array.from(nulls).sort()).toEqual(['ui-exposed.checked', 'ui-exposed.other', 'ui-inputs.label']);
    expect(Array.from(booleans)).toEqual(['ui-inputs.checked']);
  });
});
