import { createRegistry } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CustomElementsManifestDeclaration } from '../../types/custom-elements-manifest/custom-elements-manifest-declaration.type';
import type { CustomElementsManifest } from '../../types/custom-elements-manifest/custom-elements-manifest.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { analyzeLibrary, createLibraryProgram } from '../library-analysis/library-analysis.utils';
import { createCustomElementsManifest } from './library-custom-elements.utils';

/**
 * Temporary directory holding the fixture libraries.
 */
let root: string;

/**
 * Incrementing id giving each case a library of its own.
 */
let counter = 0;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-custom-elements-'))));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * The declarations of `@xaendar/core` the fixtures read.
 */
const CORE = `
export type InputSignal<Value = unknown, Incoming = Value> = { (): Value; readonly incoming?: Incoming };
export type ModelSignal<Value = unknown> = InputSignal<Value> & { set(value: Value): void };
export type Aliased<Signal, Alias extends string> = Signal & { readonly alias?: Alias };
export declare class Output<Value = void> { dispatch(value: Value): void; }
export declare class CustomElement { onInit?(): void; protected runtime: unknown; }
export declare const WebComponent: any;
export declare const Directive: any;
export declare const Property: any;
export declare const Model: any;
export declare const Event: any;
export declare const Attribute: any;
`;

/**
 * Describes the elements of a library with the given sources, whose entry exports `src/index.ts` as it is written.
 *
 * @param files - The files, by path relative to the folder of the library.
 * @param entries - The secondary entries.
 * @returns The manifest.
 */
async function describeLibrary(files: Record<string, string>, entries?: Record<string, string>): Promise<CustomElementsManifest | undefined> {
  const libraryRoot = `${root}/case-${counter++}`;
  const all: Record<string, string> = {
    'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true }, include: ['src/**/*.ts'] }),
    'node_modules/@xaendar/core/package.json': '{ "name": "@xaendar/core", "types": "index.d.ts" }',
    'node_modules/@xaendar/core/index.d.ts': CORE,
    ...files
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(`${libraryRoot}/${path}`), { recursive: true });
    writeFileSync(`${libraryRoot}/${path}`, content);
  }

  const library = { name: '@acme/ui', root: libraryRoot, entry: `${libraryRoot}/src/public-api.ts`, ssr: false, customElements: [], entries: entries && Object.fromEntries(Object.entries(entries).map(([path, module]) => [path, `${libraryRoot}/${module}`])) };
  const program = createLibraryProgram(library, `${libraryRoot}/dist`);
  return createCustomElementsManifest(await analyzeLibrary(library, program), program, createRegistry([]));
}

/**
 * Describes the only element of a library whose component is the given class, its template the given one.
 *
 * @param source - The source of the module, after its imports.
 * @param template - The template.
 * @param files - Other files of the library.
 * @returns The element.
 */
async function describeClass(source: string, template = '', files: Record<string, string> = {}): Promise<CustomElementsManifestDeclaration> {
  const manifest = await describeLibrary({
    'src/public-api.ts': 'export * from \'./card\';\n',
    'src/card.ts': `import { Aliased, Attribute, CustomElement, Event, InputSignal, Model, ModelSignal, Output, Property, WebComponent } from '@xaendar/core';\n${source}`,
    'src/card.html': template,
    ...files
  });
  return manifest!.modules[0].declarations[0];
}

/**
 * The decorator of the component of the fixtures.
 */
const DECORATOR = '@WebComponent({ selector: \'ui-card\', templateUrl: \'./card.html\' })';

describe('createCustomElementsManifest()', () => {
  it('describes the inputs, by the name of their property, with the type they accept, their default and their attribute', async () => {
    const element = await describeClass(`
      type Tone = 'neutral' | 'danger';
      type Size = number;
      type Named<Value> = InputSignal<Value>;
      const START = 3;
      ${DECORATOR}
      export class Card extends CustomElement {
        /** The title. */
        @Property.required()
        public accessor heading!: InputSignal<string>;
        @Property('neutral')
        public accessor tone!: InputSignal<Tone>;
        @Attribute()
        @Property(-1)
        public accessor size!: InputSignal<Size, Size | string>;
        /**
         * @default three
         * @deprecated Use size.
         */
        @Property(START, { alias: 'user-id' })
        public accessor userId!: Aliased<InputSignal<number>, 'user-id'>;
        /** @deprecated */
        @Property(START)
        public accessor count!: InputSignal<number>;
        @Property([])
        public accessor items!: Named<string[]>;
        @Property(['a'])
        public accessor filled!: InputSignal<string[]>;
        @Property({})
        public accessor map!: InputSignal<object>;
        @Property(\`a\`)
        public accessor text!: InputSignal<string>;
        @Property(null)
        public accessor nothing!: InputSignal<string | null>;
        @other @factory() @Property()
        public accessor plain!: unknown;
        @Model(true)
        public accessor open!: ModelSignal<boolean>;
      }
      declare const other: any;
      declare const factory: any;
    `);

    expect(element).toMatchObject({ kind: 'class', customElement: true, tagName: 'ui-card', name: 'Card', superclass: { name: 'CustomElement', package: '@xaendar/core' } });
    expect(element.members).toEqual([
      { kind: 'field', name: 'heading', type: { text: 'string' }, description: 'The title.' },
      { kind: 'field', name: 'tone', type: { text: '\'neutral\' | \'danger\'' }, default: '\'neutral\'' },
      { kind: 'field', name: 'size', type: { text: 'string | number' }, default: '-1', attribute: 'size' },
      { kind: 'field', name: 'userId', type: { text: 'number' }, default: 'three', deprecated: 'Use size.' },
      { kind: 'field', name: 'count', type: { text: 'number' }, deprecated: true },
      { kind: 'field', name: 'items', type: { text: 'string[]' }, default: '[]' },
      { kind: 'field', name: 'filled', type: { text: 'string[]' } },
      { kind: 'field', name: 'map', type: { text: 'object' }, default: '{}' },
      { kind: 'field', name: 'text', type: { text: 'string' }, default: '`a`' },
      { kind: 'field', name: 'nothing', type: { text: 'string | null' }, default: 'null' },
      { kind: 'field', name: 'plain' },
      { kind: 'field', name: 'open', type: { text: 'boolean' }, default: 'true' }
    ]);
    expect(element.attributes).toEqual([{ name: 'size', fieldName: 'size', type: { text: 'string | number' }, default: '-1' }]);
    expect(element.events).toEqual([{ name: 'openChange', type: { text: 'CustomEvent<boolean>' } }]);
    expect(element).not.toHaveProperty('slots');
    expect(element).not.toHaveProperty('cssParts');
    expect(element).not.toHaveProperty('cssProperties');
    expect(element).not.toHaveProperty('description');
  });

  it('writes the values of a union of literals instead of the name of its alias, also when it accepts any other string', async () => {
    const element = await describeClass(`
      type Union<Literal extends string> = Literal | (string & {});
      type Color = Union<'primary' | 'danger'>;
      type Width = 'auto' | \`\${number}px\`;
      type Id = 'none' | (string & { readonly brand: 'id' });
      ${DECORATOR}
      export class Card extends CustomElement {
        @Property('primary')
        public accessor color!: InputSignal<Color>;
        @Property('auto')
        public accessor width!: InputSignal<Width>;
        @Property('none')
        public accessor userId!: InputSignal<Id>;
        @Property()
        public accessor shade!: InputSignal<Color | undefined>;
        @Event()
        public accessor picked!: Output<Color>;
      }
    `);

    expect(element.members).toMatchObject([
      { name: 'color', type: { text: '\'primary\' | \'danger\' | string' } },
      { name: 'width', type: { text: '\'auto\' | `${number}px`' } },
      { name: 'userId', type: { text: 'Id' } },
      { name: 'shade', type: { text: 'Color | undefined' } }
    ]);
    expect(element.events).toMatchObject([{ name: 'picked', type: { text: 'CustomEvent<\'primary\' | \'danger\' | string>' } }]);
  });

  it('describes the events, the change event of an aliased model included, and the public methods the library declares', async () => {
    const element = await describeClass(`
      ${DECORATOR}
      export class Card<Item> extends Base {
        /** It was closed. */
        @Event()
        public accessor closed!: Output<Item>;
        @Event()
        public accessor emptied!: Output;
        @Model('', { alias: 'text' })
        public accessor value!: Aliased<ModelSignal<string>, 'text'>;
        /**
         * Closes it.
         *
         * @param reason - Why.
         */
        public close(reason: string, delay?: number, force = false): Promise<void> { return Promise.resolve(); }
        public refresh?(): void;
        public onInit(): void {}
        public _hidden(): void {}
        public ['quoted-name'](): void {}
        /** @internal */
        public clicked(): void {}
        protected inner(): void {}
        private own(): void {}
        public static create(): void {}
      }
      class Base extends CustomElement {
        public reset(): void {}
      }
    `);

    expect(element.superclass).toEqual({ name: 'Base', module: 'card.js' });
    expect(element.events).toEqual([
      { name: 'closed', type: { text: 'CustomEvent<Item>' }, description: 'It was closed.' },
      { name: 'emptied', type: { text: 'CustomEvent<void>' } },
      { name: 'textChange', type: { text: 'CustomEvent<string>' } }
    ]);
    expect(element.members!.filter(({ kind }) => kind === 'method')).toEqual([
      {
        kind: 'method',
        name: 'close',
        description: 'Closes it.',
        parameters: [
          { name: 'reason', type: { text: 'string' }, description: 'Why.' },
          { name: 'delay', type: { text: 'number | undefined' }, optional: true },
          { name: 'force', type: { text: 'boolean' }, optional: true }
        ],
        return: { type: { text: 'Promise<void>' } }
      },
      { kind: 'method', name: 'refresh', return: { type: { text: 'void' } } },
      { kind: 'method', name: 'reset', return: { type: { text: 'void' } } }
    ]);
  });

  it('describes the slots and the parts of the template, and the custom properties of the JSDoc of the class', async () => {
    const element = await describeClass(`
      /**
       * A card.
       *
       * @slot - The content.
       * @slot footer - The actions.
       * @slot later
       * @csspart title - The heading.
       * @cssprop {<color>} [--card-color=black] - The colour.
       * @cssproperty --card-gap - The gap.
       * @cssprop [--card-size]
       */
      ${DECORATOR}
      export class Card extends CustomElement {}
    `, '<h2 part="title icon"></h2><slot></slot><slot name="footer"></slot><slot name="{kind}"></slot><slot name="extra"></slot>');

    expect(element.description).toBe('A card.');
    expect(element.slots).toEqual([{ name: '', description: 'The content.' }, { name: 'footer', description: 'The actions.' }, { name: 'extra' }, { name: 'later' }]);
    expect(element.cssParts).toEqual([{ name: 'title', description: 'The heading.' }, { name: 'icon' }]);
    expect(element.cssProperties).toEqual([
      { name: '--card-color', syntax: '<color>', default: 'black', description: 'The colour.' },
      { name: '--card-gap', description: 'The gap.' },
      { name: '--card-size' }
    ]);
    expect(element).not.toHaveProperty('members');
    expect(element).not.toHaveProperty('events');
  });

  it('describes no slot of a template that cannot be read or parsed, whose error the build reports', async () => {
    expect(await describeClass(`${DECORATOR}\nexport class Card extends CustomElement {}`, '<slot><p>')).not.toHaveProperty('slots');
    expect(await describeClass('@WebComponent({ selector: \'ui-card\', templateUrl: \'./none.html\' })\nexport class Card extends CustomElement {}')).not.toHaveProperty('slots');
  });

  it('names no superclass for a mixin or a class extending none', async () => {
    expect(await describeClass(`declare function mixin(base: unknown): any;\n${DECORATOR}\nexport class Card extends mixin(CustomElement) {}`)).not.toHaveProperty('superclass');
    expect(await describeClass(`${DECORATOR}\nexport class Card {}`)).not.toHaveProperty('superclass');
    expect((await describeClass(`declare class Ambient {}\n${DECORATOR}\nexport class Card extends HTMLElement { public run(): void {} }`)).superclass).toEqual({ name: 'HTMLElement' });
  });

  it('exports each element from the modules exporting it, a tag from the one defining it, and leaves out the directives and the customized built-in elements', async () => {
    const manifest = await describeLibrary({
      'src/public-api.ts': 'export { Card as UiCard } from \'./card\';\nexport * from \'./tip\';\nexport * from \'./copy\';\n',
      'src/testing/index.ts': 'export { Card } from \'../card\';\n',
      'src/card.ts': `import { CustomElement, WebComponent } from '@xaendar/core';\n${DECORATOR}\nexport class Card extends CustomElement {}\n`,
      'src/card.html': '',
      'src/tip.ts': 'import { Directive } from \'@xaendar/core\';\n@Directive({ selector: \'uiTip\' })\nexport class Tip {}\n',
      'src/copy.ts': 'import { WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'ui-copy\', extends: \'button\' })\nexport class Copy extends HTMLButtonElement {}\n'
    }, { './testing': 'src/testing/index.ts', './card-only': 'src/card.ts' });

    const declaration = { name: 'Card', module: 'card.js' };
    expect(manifest).toMatchObject({
      schemaVersion: '2.1.0',
      modules: [
        { kind: 'javascript-module', path: 'card.js', declarations: [{ tagName: 'ui-card' }], exports: [{ kind: 'custom-element-definition', name: 'ui-card', declaration }, { kind: 'js', name: 'Card', declaration }] },
        { kind: 'javascript-module', path: 'public-api.js', declarations: [], exports: [{ kind: 'js', name: 'UiCard', declaration }] },
        { kind: 'javascript-module', path: 'testing/index.js', declarations: [], exports: [{ kind: 'js', name: 'Card', declaration }] }
      ]
    });
    expect(manifest!.modules).toHaveLength(3);
  });

  it('gives nothing for a library defining no element', async () => {
    expect(await describeLibrary({ 'src/public-api.ts': 'export const a = 1;\n' })).toBeUndefined();
  });

  it('describes an input a host directive exposes by the name it is exposed with, and its events', async () => {
    const element = await describeClass(`import { Tip } from './tip';
      @WebComponent({ selector: 'ui-card', templateUrl: './card.html', hostDirectives: [{ directive: Tip, properties: [{ name: 'text', alias: 'hint' }], events: ['shown'] }] })
      export class Card extends CustomElement {}
    `, '', {
      'src/tip.ts': 'import { Directive, Event, InputSignal, Output, Property } from \'@xaendar/core\';\n@Directive({ selector: \'uiTip\' })\nexport class Tip {\n  /** The text. */ @Property(\'\') public accessor text!: InputSignal<string>;\n  @Event() public accessor shown!: Output<number>;\n}\n'
    });

    expect(element.members).toEqual([{ kind: 'field', name: 'hint', type: { text: 'string' }, default: '\'\'', description: 'The text.' }]);
    expect(element.events).toEqual([{ name: 'shown', type: { text: 'CustomEvent<number>' } }]);
  });

  it('describes what a class inherits from the component of a compiled library, and what one of its directives exposes, without a type when its manifest names no accessor', async () => {
    const manifest = {
      schemaVersion: 2,
      name: '@acme/base',
      version: '1.0.0',
      xaendar: '1.5.2',
      ssr: false,
      exports: { '.': { Field: 'field#Field', Tip: 'field#Tip' } },
      declarations: {
        'field#Field': { type: 'component', className: 'Field', selector: 'base-field', module: './field', types: './field.d.ts', inputs: [{ name: 'label', type: 'string' }, { name: 'text', property: 'value', type: 'string' }], events: [{ name: 'cleared', type: 'void' }, { name: 'textChange', type: 'string' }] },
        'field#Tip': { type: 'directive', className: 'Tip', selector: 'baseTip', module: './field', types: './field.d.ts', inputs: [{ name: 'hint', property: 'text', type: 'ReturnType<import(\'./field\').Tip[\'text\']>' }, { name: 'tone', type: 'any' }], events: [{ name: 'shown', type: '(import(\'./field\').Tip[\'shown\'] extends import(\'@xaendar/core\').Output<infer Value> ? Value : never)' }, { name: 'hidden', type: 'void' }] }
      },
      selectors: ['base-field', '@@baseTip']
    };
    const element = await describeClass(`import { Field, Tip } from '@acme/base';
      @WebComponent({ selector: 'ui-card', templateUrl: './card.html', hostDirectives: [{ directive: Tip, properties: ['hint', 'tone'], events: [{ name: 'shown', alias: 'hintShown' }, 'hidden'] }] })
      export class Card extends Field {}
    `, '', {
      'node_modules/@acme/base/package.json': JSON.stringify({ name: '@acme/base', version: '1.0.0', types: './field.d.ts', xaendar: { manifest: './xaendar-manifest.json' } }),
      'node_modules/@acme/base/xaendar-manifest.json': JSON.stringify(manifest),
      'node_modules/@acme/base/field.d.ts': 'import { CustomElement, InputSignal, ModelSignal, Output } from \'@xaendar/core\';\nexport declare class Field extends CustomElement {\n  /** The label. */\n  accessor label: InputSignal<string>;\n  get value(): ModelSignal<string>;\n  accessor cleared: Output;\n  focus(): void;\n}\nexport declare class Tip {\n  /** The hint. */\n  accessor text: InputSignal<string | number>;\n  accessor shown: Output<string>;\n}\n'
    });

    expect(element.superclass).toEqual({ name: 'Field', package: '@acme/base' });
    expect(element.members).toEqual([
      { kind: 'field', name: 'label', type: { text: 'string' }, description: 'The label.' },
      { kind: 'field', name: 'value', type: { text: 'string' } },
      { kind: 'field', name: 'hint', type: { text: 'string | number' }, description: 'The hint.' },
      { kind: 'field', name: 'tone' }
    ]);
    expect(element.events).toEqual([
      { name: 'cleared', type: { text: 'CustomEvent<void>' } },
      { name: 'textChange', type: { text: 'CustomEvent<string>' } },
      { name: 'hintShown', type: { text: 'CustomEvent<string>' } },
      { name: 'hidden', type: { text: 'CustomEvent<unknown>' } }
    ]);
  });
});
