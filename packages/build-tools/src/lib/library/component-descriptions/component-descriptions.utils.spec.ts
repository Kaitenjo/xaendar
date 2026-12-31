import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createComponentDescriber } from './component-descriptions.utils';

/**
 * Temporary directory holding the fixture projects.
 */
let root: string;

/**
 * Incrementing id giving each case a project of its own.
 */
let counter = 0;

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-descriptions-')));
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
export declare class CustomElement { onInit?(): void; }
export declare class CustomDirective { }
export declare const WebComponent: any;
export declare const Directive: any;
export declare const Property: any;
export declare const Model: any;
export declare const Event: any;
`;

/**
 * The imports of a component of the fixtures.
 */
const IMPORTS = 'import { Aliased, CustomDirective, CustomElement, Directive, Event, InputSignal, Model, ModelSignal, Output, Property, WebComponent } from \'@xaendar/core\';\n';

/**
 * Writes files of a project.
 *
 * @param dir - The folder of the project.
 * @param files - Their contents, by path.
 */
function write(dir: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${dir}/${path}`), { recursive: true });
    writeFileSync(`${dir}/${path}`, content);
  }
}

/**
 * Writes a project with the given sources.
 *
 * @param files - Their contents, by path.
 * @returns Its folder.
 */
function createProject(files: Record<string, string>): string {
  const dir = `${root}/case-${counter++}`;
  write(dir, {
    'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true }, include: ['src/**/*.ts'] }),
    'node_modules/@xaendar/core/package.json': '{ "name": "@xaendar/core", "types": "index.d.ts" }',
    'node_modules/@xaendar/core/index.d.ts': CORE,
    ...files
  });
  return dir;
}

describe('createComponentDescriber()', () => {
  it('describes each component of the project by its selector, with what its JSDoc and its template tell', async () => {
    const dir = createProject({
      'src/card.ts': `${IMPORTS}
        /**
         * A card.
         *
         * @deprecated Use the panel.
         * @cssprop {<color>} [--card-color=red] - Its color.
         */
        @WebComponent({ selector: 'ui-card', templateUrl: './card.html' })
        export class Card extends CustomElement {
          /** Dispatched on close. */
          @Event()
          public accessor closed!: Output<string>;
          /** Closes it. */
          public close(): void { }
        }
        @Directive({ selector: 'ui-mark' })
        export class Mark extends CustomDirective { }`,
      'src/card.html': '<b part="title">x</b><slot name="after" />',
      'src/empty.ts': `${IMPORTS}@WebComponent({ selector: 'ui-empty', templateUrl: './empty.html' })\nexport class Empty extends CustomElement { }`,
      'src/empty.html': '',
      'src/util.ts': 'export const one = 1;'
    });

    const descriptions = await createComponentDescriber({ dir })();

    expect(Object.keys(descriptions).sort()).toEqual(['ui-card', 'ui-empty']);
    expect(descriptions['ui-card']).toEqual({
      name: 'Card',
      description: 'A card.',
      deprecated: 'Use the panel.',
      inputs: [],
      events: [{ name: 'closed', type: { text: 'CustomEvent<string>' }, description: 'Dispatched on close.' }],
      slots: [{ name: 'after' }],
      cssParts: [{ name: 'title' }],
      cssProperties: [{ name: '--card-color', description: 'Its color.', default: 'red', syntax: '<color>' }],
      methods: [{ kind: 'method', name: 'close', description: 'Closes it.', return: { type: { text: 'void' } } }]
    });
    expect(descriptions['ui-empty']).toEqual({ name: 'Empty', inputs: [], methods: [] });
  });

  it('tells the kind of each input, by the name a template binds it with', async () => {
    const dir = createProject({
      'src/card.ts': `${IMPORTS}
        @Directive({ selector: 'ui-marked' })
        export class Marked extends CustomDirective {
          @Property(1)
          public accessor mark!: InputSignal<number>;
        }
        type Person = { id: string, age: number, role?: 'admin' | 'user', address: { zip: string }, tags: string[], parent?: Person, seen: Date } & { note: string | null };
        @WebComponent({ selector: 'ui-card', templateUrl: './card.html', hostDirectives: [{ directive: Marked, properties: [{ name: 'mark', alias: 'marked' }] }] })
        export class Card extends CustomElement {
          /** The label. */
          @Property.required()
          public accessor label!: InputSignal<string>;
          @Property('a', { alias: 'user-id' })
          public accessor userId!: Aliased<InputSignal<string | null>, 'user-id'>;
          @Model(1)
          public accessor value!: ModelSignal<number>;
          @Property(false)
          public accessor open!: InputSignal<boolean>;
          @Property('s')
          public accessor size!: InputSignal<'s' | 'l' | undefined>;
          @Property(1)
          public accessor level!: InputSignal<1 | 2>;
          @Property('auto')
          public accessor wrap!: InputSignal<'auto' | boolean>;
          @Property(null)
          public accessor day!: InputSignal<Date | null>;
          @Property(null)
          public accessor format!: InputSignal<(value: number) => string>;
          /** @deprecated */
          @Property([])
          public accessor items!: InputSignal<string[]>;
          @Property([])
          public accessor codes!: InputSignal<readonly ('1' | '2' | null)[] | [string, Uppercase<string>]>;
          @Property([])
          public accessor mixed!: InputSignal<(string | number)[]>;
          @Property([])
          public accessor ids!: InputSignal<(string & { readonly brand: 'id' })[]>;
          @Property([])
          public accessor all!: InputSignal<any[]>;
          @Property('small')
          public accessor width!: InputSignal<'small' | 'large' | (string & {})>;
          @Property()
          public accessor pair!: InputSignal<readonly string[] | [number, number] | undefined>;
          @Property()
          public accessor row!: InputSignal<{ id: number } | string[]>;
          @Property()
          public accessor anything!: InputSignal<any>;
          @Property()
          public accessor person!: InputSignal<Person | null>;
          @Property([])
          public accessor people!: InputSignal<readonly Person[]>;
          @Property()
          public accessor place!: InputSignal<{ city: string, zip: string } | { city: string, zip: number }>;
          @Property()
          public accessor couple!: InputSignal<[Person, Person]>;
          @Property()
          public accessor host!: InputSignal<Element>;
          @Property()
          public accessor either!: InputSignal<string | { id: string }>;
          @Property()
          public accessor other;
        }`,
      'src/card.html': ''
    });

    const { 'ui-card': { inputs } } = await createComponentDescriber({ dir })();
    const person = { id: 'string', role: 'string', address: { zip: 'string' }, tags: ['string'], note: 'string' };

    expect(inputs).toEqual([
      { name: 'label', description: 'The label.', type: 'string', kind: 'string', required: true },
      { name: 'user-id', type: 'string | null', kind: 'string', default: '\'a\'' },
      { name: 'value', type: 'number', kind: 'number', default: '1', model: 'valueChange' },
      { name: 'open', type: 'boolean', kind: 'boolean', default: 'false' },
      { name: 'size', type: '\'s\' | \'l\' | undefined', kind: 'enum', options: ['s', 'l'], default: '\'s\'' },
      { name: 'level', type: '1 | 2', kind: 'enum', options: [1, 2], default: '1' },
      { name: 'wrap', type: 'boolean | \'auto\'', kind: 'enum', options: expect.arrayContaining(['auto', true, false]), default: '\'auto\'' },
      { name: 'day', type: 'Date | null', kind: 'date', default: 'null' },
      { name: 'format', type: '(value: number) => string', kind: 'function', default: 'null' },
      { name: 'items', deprecated: true, type: 'string[]', kind: 'array', texts: ['string'], default: '[]' },
      { name: 'codes', type: 'readonly (\'1\' | \'2\' | null)[] | [string, Uppercase<string>]', kind: 'array', texts: ['string'], default: '[]' },
      { name: 'mixed', type: '(string | number)[]', kind: 'array', default: '[]' },
      { name: 'ids', type: '(string & { readonly brand: \'id\'; })[]', kind: 'array', texts: ['string'], default: '[]' },
      { name: 'all', type: 'any[]', kind: 'array', default: '[]' },
      { name: 'width', type: '\'small\' | \'large\' | (string & {})', kind: 'string', default: '\'small\'' },
      { name: 'pair', type: 'readonly string[] | [number, number] | undefined', kind: 'array' },
      { name: 'row', type: 'string[] | { id: number; }', kind: 'object' },
      { name: 'anything', type: 'any', kind: 'object' },
      { name: 'person', type: 'Person | null', kind: 'object', texts: person },
      { name: 'people', type: 'readonly Person[]', kind: 'array', texts: [person], default: '[]' },
      { name: 'place', type: '{ city: string; zip: string; } | { city: string; zip: number; }', kind: 'object', texts: { city: 'string' } },
      { name: 'couple', type: '[Person, Person]', kind: 'array' },
      { name: 'host', type: 'Element', kind: 'object' },
      { name: 'either', type: 'string | { id: string; }', kind: 'object' },
      { name: 'other', kind: 'object' },
      { name: 'marked', type: 'number', kind: 'number', default: '1' }
    ]);
  });

  it('describes the libraries of the workspace too, and the sources as they are now', async () => {
    const component = (selector: string, text: string): string => `${IMPORTS}/** ${text} */\n@WebComponent({ selector: '${selector}', templateUrl: './it.html' })\nexport class It extends CustomElement { }`;
    const dir = createProject({
      'src/it.ts': component('app-it', 'First.'),
      'src/it.html': '',
      'libs/ui/src/public-api.ts': 'export * from \'./it\';',
      'libs/ui/src/it.ts': component('ui-it', 'Of the library.'),
      'libs/ui/src/it.html': '',
      'libs/ui/package.json': '{ "name": "@acme/ui" }'
    });
    const describeComponents = createComponentDescriber({ dir, libraries: [{ name: '@acme/ui', root: 'libs/ui' }] });

    expect(await describeComponents()).toMatchObject({ 'app-it': { description: 'First.' }, 'ui-it': { description: 'Of the library.' } });

    write(dir, { 'src/it.ts': component('app-it', 'Second.') });
    utimesSync(`${dir}/src/it.ts`, new Date(), new Date(Date.now() + 5000));

    expect(await describeComponents()).toMatchObject({ 'app-it': { description: 'Second.' }, 'ui-it': { description: 'Of the library.' } });
  });

  it('leaves out a module that cannot be read, and reads the working directory by default', async () => {
    const broken = (options: string): string => `${IMPORTS}@WebComponent(${options})\nexport class Broken extends CustomElement {
      @Property(1) accessor a!: InputSignal<number>;
      @Property(1, { alias: 'a' }) accessor b!: Aliased<InputSignal<number>, 'a'>;
    }`;
    const dir = createProject({ 'src/empty.ts': broken('{}'), 'src/twice.ts': broken('{ selector: \'app-twice\', templateUrl: \'./twice.html\' }') });

    expect(await createComponentDescriber({ dir })()).toEqual({});
    expect(createComponentDescriber()).toBeTypeOf('function');
  });
});
