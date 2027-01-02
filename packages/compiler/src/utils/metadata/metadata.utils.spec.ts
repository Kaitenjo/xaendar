import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSourceFile, ModuleKind, ModuleResolutionKind, ScriptTarget, SourceFile, SyntaxKind, type ClassDeclaration } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentOrDirectiveMetadata } from '../../types/component-or-directive-metadata.type';
import type { WebComponentDecorator } from '../../types/typescript-decorator-nodes/web-component-decorator.type';
import { declaresHydrateTrigger, describeSelectorConflict, extractComponentsMetadataFromSourceFile, extractDirectivesMetadataFromSourceFile, findHostDirectiveErrors, findReflectedInputs, findWebComponentWarnings, findWebComponentErrors, getDirectiveDeclarations, getOwnerType, getWebComponentDecorators, rendersOnServer } from './metadata.utils';

const sourceFileOf = (code: string): SourceFile => createSourceFile('component.ts', code, ScriptTarget.Latest, true);
const extract = (code: string) => extractComponentsMetadataFromSourceFile(sourceFileOf(code));
const component = (body = '', decorator = '@WebComponent({ selector: \'my-el\', templateUrl: \'./t.xaendar\' })') => `${decorator}\nclass MyEl {\n${body}\n}`;
const propertyType = (className: string, member: string, module = 'component') => `ReturnType<import('${module}').${className}['${member}']>`;
const incomingType = (className: string, member: string, module = 'component') => `(import('${module}').${className}['${member}'] extends import('@xaendar/core').InputSignal<any, infer Incoming> ? Incoming : never)`;
const eventType = (className: string, member: string) => `(import('component').${className}['${member}'] extends import('@xaendar/core').Output<infer Value> ? Value : never)`;

describe('getWebComponentDecorators()', () => {
  it('returns the ones of every class of the file, at any depth, in the order they are written', () => {
    const source = `
      @WebComponent({ selector: 'a-a' }) class A {}
      @Directive({ selector: 'tip' }) class Tip {}
      function define(selector) { return @xd.WebComponent({ selector }) class extends A {}; }
      @Other() class B { public static Inner = @WebComponent({ selector: 'c-c' }) class {}; }`;

    expect(getWebComponentDecorators(sourceFileOf(source)).map(decorator => decorator.getText())).toEqual(['@WebComponent({ selector: \'a-a\' })', '@xd.WebComponent({ selector })', '@WebComponent({ selector: \'c-c\' })']);
    expect(getWebComponentDecorators(sourceFileOf('const count = 0;'))).toEqual([]);
  });
});

describe('declaresHydrateTrigger()', () => {
  it.each([
    ['{ ssr: { hydrate: \'visible\' } }', true],
    ['({ ssr: { render: false, hydrate: `idle` } } as const)', true],
    ['{ ssr: { hydrate: TRIGGER } }', true],
    ['{ ssr: { hydrate: \'load\' } }', false],
    ['{ ssr: { hydrate: \'never\' } }', false],
    ['{ ssr: { render: false } }', false],
    ['{ ssr: OPTIONS }', false],
    ['{ selector: \'a-a\' }', false],
    ['OPTIONS', false],
    ['', false]
  ])('tells whether the browser waits for a trigger the options %s declare', (options, expected) => {
    const [klass] = sourceFileOf(`@WebComponent(${options}) class A {}`).statements;

    expect(declaresHydrateTrigger((klass as ClassDeclaration).modifiers![0] as WebComponentDecorator)).toBe(expected);
  });
});

describe('rendersOnServer()', () => {
  it.each([
    ['{ ssr: { render: false, hydrate: \'idle\' } }', false],
    ['{ ssr: { hydrate: \'idle\' } }', true],
    ['{ ssr: OPTIONS }', true],
    ['{ selector: \'a-a\' }', true]
  ])('tells whether the server renders the component the options %s declare', (options, expected) => {
    expect(rendersOnServer(getWebComponentDecorators(sourceFileOf(`@WebComponent(${options}) class A {}`))[0])).toBe(expected);
  });
});

describe('extractComponentsMetadataFromSourceFile', () => {
  describe('component declarations', () => {
    it('extracts the stylesheets of an array in their order, and none from one that cannot be read', async () => {
      const several = (await extract(component('', '@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', styleUrl: [\'./base.css\', \'./s.css\'] })')))?.get('MyEl');
      const unreadable = (await extract(component('', '@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', styleUrl: [STYLE] })')))?.get('MyEl');

      expect(several?.styleUrls).toEqual(['./base.css', './s.css']);
      expect(unreadable).not.toHaveProperty('styleUrls');
    });

    it.each([
      ['a namespace', 'import * as xd from \'@xaendar/core\';', 'xd.WebComponent', 'xd.Property', 'xd.Property.required', 'xd.Model', 'xd.Event', 'xd.Query.contentTemplate'],
      ['other names', 'import { WebComponent as Component, Property as Prop, Model as M, Event as Ev, Query as Q } from \'@xaendar/core\';', 'Component', 'Prop', 'Prop.required', 'M', 'Ev', 'Q.contentTemplate']
    ])('extracts the inputs, the events and the content templates of decorators imported through %s', async (_name, imports, webComponent, property, required, model, event, contentTemplate) => {
      const metadata = (await extract(`${imports}\n${component([
        `@${property}('') accessor label!: InputSignal<string>;`,
        `@${required}() accessor size!: InputSignal<number>;`,
        `@${model}(0) accessor value!: ModelSignal<number>;`,
        `@${event}() accessor picked!: Output<string>;`,
        `@${contentTemplate}('row') accessor row!: QuerySignal<TemplateRef<[]> | null>;`
      ].join('\n'), `@${webComponent}({ selector: 'my-el', templateUrl: './t' })`)}`))?.get('MyEl');

      expect([...metadata!.properties.keys()]).toEqual(['label', 'size', 'value']);
      expect(metadata!.properties.get('size')!.required).toBe(true);
      expect([...metadata!.events.keys()]).toEqual(['valueChange', 'picked']);
      expect([...metadata!.contentTemplates!.keys()]).toEqual(['row']);
    });

    it('reads no input from a decorator of another namespace, or with another variant than required', async () => {
      const metadata = (await extract(`import * as other from './other';\n${component([
        '@other.Property(\'\') accessor label!: InputSignal<string>;',
        '@Property.optional() accessor size!: InputSignal<number>;',
        '@Property.required.deep() accessor deep!: InputSignal<number>;',
        '@Query.contentTemplate.deep(\'row\') accessor row!: QuerySignal<TemplateRef<[]> | null>;',
        '@other.Event() accessor picked!: Output<string>;',
        '@(decorators[0])() accessor computed!: InputSignal<string>;'
      ].join('\n'))}`))?.get('MyEl');

      expect(metadata!.properties.size).toBe(0);
      expect(metadata!.events.size).toBe(0);
      expect(metadata!.contentTemplates?.size ?? 0).toBe(0);
    });

    it('extracts selector, template and style urls', async () => {
      const metadata = (await extract(component('', '@WebComponent({ selector: \'a-b\', templateUrl: \'./t.xaendar\', styleUrl: \'./s.css\' })')))?.get('MyEl');

      expect(metadata).toMatchObject({
        type: 'component',
        className: 'MyEl',
        selector: 'a-b',
        templateUrl: './t.xaendar',
        styleUrls: ['./s.css']
      });
      expect(metadata?.properties.size).toBe(0);
      expect(metadata?.events.size).toBe(0);
    });

    it('extracts the tag a customized built-in element extends, which may declare no template', async () => {
      const metadata = (await extract(component('', '@WebComponent({ selector: \'copy-button\', extends: \'button\' })')))?.get('MyEl');

      expect(metadata).toMatchObject({ selector: 'copy-button', extends: 'button' });
      expect(metadata?.templateUrl).toBeUndefined();
      expect((await extract(component('', '@WebComponent({ selector: \'x-panel\', extends: \'div\', templateUrl: \'./t\' })')))?.get('MyEl')).toMatchObject({ extends: 'div', templateUrl: './t' });
    });

    it.each([
      ['an autonomous custom element', '@WebComponent({ selector: \'my-el\' })'],
      ['an extends option that is not a literal', '@WebComponent({ selector: \'my-el\', extends: TAG })']
    ])('extracts nothing from %s without a template', async (_description, decorator) => {
      expect(await extract(component('', decorator))).toBeUndefined();
    });

    it.each([
      ['render: false', 'ssr: { render: false }', {}],
      ['render: false with its trigger', 'ssr: { hydrate: \'idle\', render: false }', { hydrate: 'idle' }],
      ['a trigger that is not a literal', 'ssr: { hydrate: TRIGGER, render: false }', {}],
      ['a spread next to render: false', 'ssr: { ...BASE, render: false }', {}]
    ])('reads that the component renders only in the browser from %s', async (_name, ssr, clientOnly) => {
      const metadata = (await extract(component('', `@WebComponent({ selector: 'a-b', ${ssr}, templateUrl: './t' })`)))?.get('MyEl');

      expect(metadata?.clientOnly).toEqual(clientOnly);
    });

    it.each([
      ['a trigger', 'ssr: { hydrate: \'idle\' }'],
      ['the opt-out of the analysis', 'ssr: { static: false }'],
      ['render set to another value', 'ssr: { render: true }'],
      ['an expression', 'ssr: SSR']
    ])('reads that the server renders the component from %s', async (_name, ssr) => {
      const metadata = (await extract(component('', `@WebComponent({ selector: 'a-b', ${ssr}, templateUrl: './t' })`)))?.get('MyEl');

      expect(metadata?.clientOnly).toBeUndefined();
    });

    it('supports namespaced decorators and multiple components per file', async () => {
      const result = await extract(`
        @Other()
        @xaendar.WebComponent({ selector: 'a-a', templateUrl: './a.xaendar' })
        class A {}

        @WebComponent({ selector: 'b-b', templateUrl: './b.xaendar' })
        class B {}
      `);

      expect([...result!.keys()]).toEqual(['A', 'B']);
    });

    it('ignores non-components', async () => {
      const result = await extract(`
        const value = 1;
        class Plain {}
        @Other() class Decorated {}
        @WebComponent class NotCalled {}
        @other.Namespace() class OtherNamespace {}
        @WebComponent({ selector: 'x-y', templateUrl: 'x' }) export default class {}
      `);

      expect(result?.size).toBe(0);
    });

    it.each([
      ['no arguments', '@WebComponent()'],
      ['a non-object argument', '@WebComponent(\'x\')'],
      ['no selector', '@WebComponent({ templateUrl: \'./t\' })'],
      ['a non-literal selector', '@WebComponent({ selector: selector, templateUrl: \'./t\' })'],
      ['an array of selectors', '@WebComponent({ selector: [\'a-b\', \'c-d\'], templateUrl: \'./t\' })'],
      ['no template url', '@WebComponent({ selector: \'a-b\' })'],
      ['a non-literal template url', '@WebComponent({ selector: \'a-b\', templateUrl: url })'],
      ['unsupported properties only', '@WebComponent({ \'selector\': \'a-b\', shorthand, other: 1, styleUrl: style })']
    ])('returns undefined when the decorator has %s', async (_name, decorator) => {
      expect(await extract(component('', decorator))).toBeUndefined();
    });

    it('returns undefined when reading the decorator fails', async () => {
      const identifier = { kind: SyntaxKind.Identifier, text: 'WebComponent' };
      const call = { kind: SyntaxKind.CallExpression, expression: identifier, get arguments(): never { throw new Error('boom'); } };
      const klass = {
        kind: SyntaxKind.ClassDeclaration,
        name: { kind: SyntaxKind.Identifier, text: 'Broken' },
        modifiers: [{ kind: SyntaxKind.Decorator, expression: call }],
        members: []
      };

      expect(await extractComponentsMetadataFromSourceFile({ statements: [klass] } as unknown as SourceFile)).toBeUndefined();
    });
  });

  describe('properties', () => {
    it('extracts the attribute writing an input, as the runtime names it', async () => {
      const properties = (await extract('import * as xd from \'@xaendar/core\';\n' + component(`
        @Attribute() @Property(0) accessor showValue!: InputSignal<number>;
        @Attribute(value => value) @Property('', { alias: 'userId' }) accessor id!: InputSignal<string>;
        @Attribute('data-label') @Property('') accessor label!: InputSignal<string>;
        @Attribute(('groupId' as const)) @Reflected() @Property('') accessor group!: InputSignal<string>;
        @Reflected() @Property('') accessor none!: InputSignal<string>;
        @xd.Attribute(function (value: string) { return value; }) @Property.required() accessor level!: InputSignal<string>;
        @Attribute(\`size\`) @Model(0) accessor count!: ModelSignal<number>;
      `)))?.get('MyEl')?.properties;

      expect(properties?.get('showValue')?.attribute).toBe('show-value');
      expect(properties?.get('userId')?.attribute).toBe('user-id');
      expect(properties?.get('label')?.attribute).toBe('data-label');
      expect(properties?.get('group')?.attribute).toBe('groupid');
      expect(properties?.get('none')?.attribute).toBeUndefined();
      expect(properties?.get('level')?.attribute).toBe('level');
      expect(properties?.get('count')?.attribute).toBe('size');
    });

    it('extracts types, requirement and aliases', async () => {
      const properties = (await extract(component(`
        @Property('x', { alias: 'a' }) accessor foo!: InputSignal<string>;
        @Property() accessor plain!: string;
        @Property('y') accessor noOptions!: Foo;
        @Property('z', { other: 1 }) accessor otherOption;
        @Property('w', { alias: someVar }) accessor dynamicAlias!: Signal<number>;
        @Property('v', someVar) accessor notAnObject!: Signal<number>;
        @Property.required() accessor bar!: Signal<number>;
        @Property.required({ alias: 'r' }) accessor baz!: Signal<boolean>;
      `)))?.get('MyEl')?.properties;

      expect([...properties!.keys()]).toEqual(['a', 'plain', 'noOptions', 'otherOption', 'dynamicAlias', 'notAnObject', 'bar', 'r']);
      expect(properties?.get('a')).toMatchObject({ name: 'foo', type: propertyType('MyEl', 'foo'), alias: 'a', required: false });
      expect(properties?.get('plain')).toMatchObject({ type: 'any' });
      expect(properties?.get('noOptions')).toMatchObject({ type: 'any', alias: undefined });
      expect(properties?.get('otherOption')).toMatchObject({ type: 'any', alias: undefined });
      expect(properties?.get('bar')).toMatchObject({ type: propertyType('MyEl', 'bar'), required: true });
      expect(properties?.get('r')).toMatchObject({ name: 'baz', type: propertyType('MyEl', 'baz'), required: true, alias: 'r' });
    });

    it('reads the options of an input as the runtime does: a template literal, a quoted name, as const, satisfies or parentheses around them', async () => {
      const properties = (await extract(component(`
        @Property(1, { alias: \`size\` }) accessor a!: InputSignal<number>;
        @Property(1, ({ 'alias': 'width' as const }) satisfies object) accessor b!: InputSignal<number>;
        @Property.required(<const>{ transform: (value: string) => Number(value) }) accessor c!: InputSignal<number>;
      `)))?.get('MyEl')?.properties;

      expect([...properties!.keys()]).toEqual(['size', 'width', 'c']);
      expect(properties?.get('width')?.name).toBe('b');
      expect(properties?.get('c')).toMatchObject({ type: 'string' });
    });

    it('references the types through the accessors of the class, from the module declaring it', async () => {
      const sourceFile = createSourceFile('C:\\src\\my-el.xd.component.ts', component('@Property(\'ts\') accessor lang!: InputSignal<CodeLang>;'), ScriptTarget.Latest, true);
      const properties = (await extractComponentsMetadataFromSourceFile(sourceFile))?.get('MyEl')?.properties;

      expect(properties?.get('lang')?.type).toBe(propertyType('MyEl', 'lang', 'C:/src/my-el.xd.component'));
    });

    describe('with a transform', () => {
      const sourceFile = createSourceFile('C:\\src\\my-el.xd.component.ts', `
        import Def from './def';
        import * as ns from '../lib/ns';
        import { Tag as Label } from './tag.type';
        import { Kind } from '@scope/kinds';
        import './side-effect';
        import type { Named } from './named';
        export { Other as Renamed } from './other';
        export * from './all';
        export * as everything from './all';
        export interface Local {}
        type Alias = string;
        export class Klass {}
        enum Mode {}
        type Plain = number;
        export { Hidden as Shown, Mode as Modes, Plain };
        const value = 1;
        const { destructured } = {};
        export const DEFAULTS = {};
        const limit = 1;
        export function make() { return 1; }
        export default interface Shape {}
        ${component(`
          @Property(0, { transform: (value: string) => Number(value) }) accessor annotated!: InputSignal<number>;
          @Property<InputSignal<number, boolean>>(0, { transform: (value: boolean) => Number(value) }) accessor generic!: InputSignal<number, boolean>;
          @Property(0, { transform: value => Number(value) }) accessor declaredOnly!: InputSignal<number, string>;
          @Property(0, { transform: (value: string) => Number(value) }) accessor untyped;
          @Property(0, { transform: value => Number(value) }) accessor bare!: InputSignal<number>;
          @Property(0, { transform(value: string[]) { return value.length; }, alias: 'tags' }) accessor method!: InputSignal<number>;
          @Property(0, { transform: function (value: Label | Local) { return 1; } }) accessor local!: InputSignal<number>;
          @Property(0, { transform: (value: Def | ns.Item | Array<Unknown>) => 1 }) accessor imports!: InputSignal<number>;
          @Property(0, { transform: (value: Kind.A | Klass | Mode | Shape | Plain | Other) => 1 }) accessor declared!: InputSignal<number>;
          @Property(0, { transform: (value: Alias) => 1 }) accessor hidden!: InputSignal<number>;
          @Property(0, { transform: (value: typeof DEFAULTS | typeof ns.Item | ReturnType<typeof make> | typeof window) => 1 }) accessor queried!: InputSignal<number>;
          @Property(0, { transform: (value: typeof limit) => 1 }) accessor unexported!: InputSignal<number>;
          @Property(0, { transform: (value: import('./tag.type').Tag | import('@scope/kinds').Kind | import(1).One | import(Two).Three) => 1 }) accessor modules!: InputSignal<number>;
          @Property(0, { transform: <T>(value: T | string) => 1 }) accessor generic2!: InputSignal<number>;
          @Property(0, { transform: Number }) accessor reference!: InputSignal<number>;
          @Property.required({ transform: (value: string) => Number(value) }) accessor required!: InputSignal<number>;
          @Property(0, { alias: 'size', transform: (value: string) => Number(value) }) accessor width!: Aliased<InputSignal<number, string>, 'size'>;
          @Property(0, { transform: (value: Local) => 1 }) accessor localArgument!: InputSignal<number, Local>;
          @Property(0, { alias: 'plain', transform: (value: string) => Number(value) }) accessor aliasedOnly!: s.Aliased<InputSignal<number>, 'plain'>;
        `)}
      `, ScriptTarget.Latest, true);
      const properties = async () => (await extractComponentsMetadataFromSourceFile(sourceFile))?.get('MyEl')?.properties;
      const module = 'C:/src/my-el.xd.component';

      it('exposes the type annotated on the parameter of the transform', async () => {
        expect((await properties())?.get('annotated')?.type).toBe('string');
        expect((await properties())?.get('required')?.type).toBe('string');
        expect((await properties())?.get('untyped')?.type).toBe('string');
      });

      it('prefers the second type argument of the type of the accessor, read through the accessor, so that a type local to the file or a parameter of the class resolves', async () => {
        expect((await properties())?.get('generic')?.type).toBe(incomingType('MyEl', 'generic', module));
        expect((await properties())?.get('declaredOnly')?.type).toBe(incomingType('MyEl', 'declaredOnly', module));
        expect((await properties())?.get('localArgument')?.type).toBe(incomingType('MyEl', 'localArgument', module));
      });

      it('reads the second type argument of the input signal an aliased input wraps, never the alias', async () => {
        expect((await properties())?.get('size')?.type).toBe(incomingType('MyEl', 'width', module));
        expect((await properties())?.get('plain')?.type).toBe('string');
      });

      it('references the type parameters of a generic component through the accessor, which its parent instantiates', async () => {
        const metadata = (await extractComponentsMetadataFromSourceFile(createSourceFile('C:/src/my-list.xd.component.ts', `
          @WebComponent({ selector: 'my-list', templateUrl: './t' })
          export class MyList<T> {
            @Property([], { transform: (value: T[] | null) => value ?? [] }) accessor items!: InputSignal<T[], T[] | null>;
          }
        `, ScriptTarget.Latest, true)))!.get('MyList')!;

        expect(metadata.properties.get('items')!.type).toBe(incomingType('MyList<T>', 'items', 'C:/src/my-list.xd.component'));
      });

      it('reads the incoming type of a generic component through the accessor when the transform takes a type parameter of the class', async () => {
        const metadata = (await extractComponentsMetadataFromSourceFile(createSourceFile('C:/src/my-list.xd.component.ts', `
          @WebComponent({ selector: 'my-list', templateUrl: './t' })
          export class MyList<T> {
            @Property([], { transform: (value: T[] | null) => value ?? [] }) accessor items!: InputSignal<T[]>;
          }
        `, ScriptTarget.Latest, true)))!.get('MyList')!;

        expect(metadata.properties.get('items')!.type).toBe(incomingType('MyList<T>', 'items', 'C:/src/my-list.xd.component'));
      });

      it('falls back on the type of the signal when no type is declared', async () => {
        expect((await properties())?.get('bare')?.type).toBe(propertyType('MyEl', 'bare', module));
        expect((await properties())?.get('reference')?.type).toBe(propertyType('MyEl', 'reference', module));
      });

      it('reads the incoming type through the accessor when the annotation names what another file cannot reference: a declaration the file does not export, a type parameter', async () => {
        expect((await properties())?.get('hidden')?.type).toBe(incomingType('MyEl', 'hidden', module));
        expect((await properties())?.get('unexported')?.type).toBe(incomingType('MyEl', 'unexported', module));
        expect((await properties())?.get('generic2')?.type).toBe(incomingType('MyEl', 'generic2', module));
      });

      it('supports a transform declared as a method, next to an alias', async () => {
        expect((await properties())?.get('tags')).toMatchObject({ name: 'method', type: 'string[]', alias: 'tags' });
      });

      it('references the names of the type from the module declaring them', async () => {
        expect((await properties())?.get('local')?.type).toBe(`import('C:/src/tag.type').Tag | import('${module}').Local`);
        expect((await properties())?.get('declared')?.type).toBe(`import('@scope/kinds').Kind.A | import('${module}').Klass | import('${module}').Modes | import('${module}').default | import('${module}').Plain | Other`);
        expect((await properties())?.get('queried')?.type).toBe(`typeof import('${module}').DEFAULTS | typeof import('C:/lib/ns').Item | ReturnType<typeof import('${module}').make> | typeof window`);
        expect((await properties())?.get('modules')?.type).toBe('import(\'C:/src/tag.type\').Tag | import(\'@scope/kinds\').Kind | import(1).One | import(Two).Three');
        expect((await properties())?.get('imports')?.type).toBe('import(\'C:/src/def\').default | import(\'C:/lib/ns\').Item | Array<Unknown>');
      });
    });

    it('ignores members that are not decorated properties', async () => {
      const metadata = (await extract(component(`
        method() {}
        undecorated = 1;
        @Other() other!: string;
        @Property accessor bare!: string;
        @Property() ['computed']: string;
        @Property() 'literal'!: string;
        @Property() public modified!: string;
      `)))?.get('MyEl');

      expect([...metadata!.properties.keys()]).toEqual(['modified']);
    });

    it('throws when two properties resolve to the same name', async () => {
      await expect(extract(component(`
        @Property('x', { alias: 'b' }) accessor a!: string;
        @Property() accessor b!: string;
      `))).rejects.toThrow('A property identified by name b was already defined');
    });
  });

  describe('events', () => {
    it('extracts event types', async () => {
      const events = (await extract(component(`
        @Event() accessor done!: OutputEvent<boolean>;
        @Event accessor bare;
        @Event() accessor untyped!: Foo;
        @Event() accessor empty!: OutputEvent<void>;
        @Event() ['computed']!: OutputEvent<number>;
        @Other() accessor other!: OutputEvent<number>;
      `)))?.get('MyEl')?.events;

      expect([...events!.keys()]).toEqual(['done', 'bare', 'untyped', 'empty']);
      expect(Object.fromEntries(events!)).toMatchObject({
        done: { type: eventType('MyEl', 'done') },
        bare: { type: 'void' },
        untyped: { type: 'void' },
        empty: { type: 'void' }
      });
    });
  });

  describe('content templates', () => {
    const queried = (className: string, member: string, inferred = 'import(\'@xaendar/core\').TemplateRef<infer Params> | null') => `(ReturnType<import('component').${className}['${member}']> extends ${inferred} ? Params : never)`;

    it('extracts the templates read from the content by name, with their kind and the arguments they are rendered with', async () => {
      const code = component(`
        @Query.contentTemplate('row') public accessor row!: QuerySignal<TemplateRef<[user: User]> | null>;
        @Query.contentTemplateRequired(\`empty\`) accessor empty!: QuerySignal<TemplateRef<[]>>;
        @Query.contentTemplateAll('column') accessor columns!: QuerySignal<readonly ContentTemplate<[row: Row]>[]>;
        @Query.contentTemplate('untyped') accessor untyped;
      `);
      const metadata = (await extract(code))?.get('MyEl');

      expect(Object.fromEntries(metadata!.contentTemplates!)).toEqual({
        row: { type: queried('MyEl', 'row'), kind: 'optional', declaration: { fileName: 'component.ts', span: expect.any(Object) } },
        empty: { type: queried('MyEl', 'empty'), kind: 'required', declaration: expect.any(Object) },
        column: { type: queried('MyEl', 'columns', 'readonly import(\'@xaendar/core\').ContentTemplate<infer Params>[]'), kind: 'all', declaration: expect.any(Object) },
        untyped: { type: 'unknown[]', kind: 'optional', declaration: expect.any(Object) }
      });
      const { start, end } = metadata!.contentTemplates!.get('column')!.declaration!.span;
      expect(code.slice(start, end)).toBe('columns');
    });

    it('ignores the other decorators', async () => {
      const metadata = (await extract(component(`
        @Query accessor bare!: unknown;
        @query() accessor called!: unknown;
        @a.b.contentTemplate('nested') accessor nested!: unknown;
        @Other.contentTemplate('other') accessor other!: unknown;
        @Query.element('.x') accessor element!: unknown;
        @Query.contentTemplate.x('deep') accessor deep!: unknown;
      `)))?.get('MyEl');

      expect(metadata?.contentTemplates).toBeUndefined();
      expect(metadata).not.toHaveProperty('unknownContentTemplates');
    });

    it('reads a name in parentheses or asserted, and does not type the arguments of an accessor without a plain name', async () => {
      const metadata = (await extract(component(`
        @Query.contentTemplate(('row' as const)) accessor row!: QuerySignal<TemplateRef<[]> | null>;
        @Query.contentTemplateRequired('key') accessor ['key']!: QuerySignal<TemplateRef<[]>>;
        @Query.contentTemplateAll('cell') accessor #cells!: QuerySignal<readonly ContentTemplate<[]>[]>;
      `)))?.get('MyEl');

      expect(Object.fromEntries(metadata!.contentTemplates!)).toEqual({
        row: { type: queried('MyEl', 'row'), kind: 'optional', declaration: expect.any(Object) },
        key: { type: 'unknown[]', kind: 'required' },
        cell: { type: 'unknown[]', kind: 'all' }
      });
      expect(metadata).not.toHaveProperty('unknownContentTemplates');
    });

    it('tells that a component may read templates it cannot name: a query naming one otherwise than with a string, a mixin among its base classes', async () => {
      const unnamed = (await extract(component('@Query.contentTemplate(ROW) accessor row!: QuerySignal<TemplateRef<[]> | null>;\n@Query.contentTemplate() accessor none!: unknown;')))?.get('MyEl');
      const inherited = (await extract(`class Base { @Query.contentTemplate(names.row) accessor row!: unknown; }\n${component().replace('class MyEl', 'class MyEl extends Base')}`))?.get('MyEl');
      const mixin = (await extract(component().replace('class MyEl', 'class MyEl extends Sortable(Base)')))?.get('MyEl');
      const directive = (await extractDirectivesMetadataFromSourceFile(sourceFileOf('@Directive({ selector: \'[x]\' })\nclass X { @Query.contentTemplate(ROW) accessor row!: unknown; }')))?.get('X');

      expect(unnamed).toMatchObject({ unknownContentTemplates: true });
      expect(unnamed?.contentTemplates).toBeUndefined();
      expect(inherited).toMatchObject({ unknownContentTemplates: true });
      expect(mixin).toMatchObject({ unknownContentTemplates: true });
      expect(directive).not.toHaveProperty('unknownContentTemplates');
    });

    it('does not take a class extending customElementOf or a name it cannot resolve for a mixin', async () => {
      for (const heritage of ['extends customElementOf(HTMLButtonElement)', 'extends Missing', '']) {
        const code = `import { customElementOf } from '@xaendar/core';\n${component().replace('class MyEl', `class MyEl ${heritage}`)}`;

        expect((await extract(code))?.get('MyEl')).not.toHaveProperty('unknownContentTemplates');
      }
    });

    it('inherits the templates of the base classes, a subclass reading a name again overriding them, and leaves them out of a directive', async () => {
      const base = 'class Base { @Query.contentTemplate(\'row\') accessor row!: QuerySignal<TemplateRef<[]> | null>; @Query.contentTemplate(\'footer\') accessor footer!: QuerySignal<TemplateRef<[]> | null>; }';
      const metadata = (await extract(`${base}\n${component('@Query.contentTemplateRequired(\'row\') accessor ownRow!: QuerySignal<TemplateRef<[]>>;').replace('class MyEl', 'class MyEl extends Base')}`))?.get('MyEl');
      const directive = (await extractDirectivesMetadataFromSourceFile(sourceFileOf(`${base}\n@Directive({ selector: '[x]' })\nclass X extends Base {}`)))?.get('X');

      expect([...metadata!.contentTemplates!.keys()]).toEqual(['row', 'footer']);
      expect(metadata?.contentTemplates?.get('row')).toMatchObject({ type: queried('MyEl', 'ownRow'), kind: 'required' });
      expect(directive).toBeDefined();
      expect(directive).not.toHaveProperty('contentTemplates');
    });
  });

  describe('models', () => {
    it('extracts a model as a property and its event of change, named after its alias if any, both typed by the value of the model', async () => {
      const code = component(`
        @Model(0) accessor value!: ModelSignal<number>;
        @Model.required({ alias: 'on' }) accessor checked!: Aliased<ModelSignal<boolean>, 'on'>;
        @Model() accessor untyped;
      `);
      const metadata = (await extract(code))?.get('MyEl');

      expect([...metadata!.properties.keys()]).toEqual(['value', 'on', 'untyped']);
      expect(metadata?.properties.get('value')).toMatchObject({ name: 'value', type: propertyType('MyEl', 'value'), required: false });
      expect(metadata?.properties.get('on')).toMatchObject({ name: 'checked', type: propertyType('MyEl', 'checked'), required: true, alias: 'on' });
      expect(Object.fromEntries(metadata!.events)).toEqual({
        valueChange: { type: propertyType('MyEl', 'value'), declaration: metadata?.properties.get('value')?.declaration },
        onChange: { type: propertyType('MyEl', 'checked'), declaration: metadata?.properties.get('on')?.declaration },
        untypedChange: { type: 'any', declaration: metadata?.properties.get('untyped')?.declaration }
      });
      expect(code.slice(metadata!.events.get('onChange')!.declaration!.span.start, metadata!.events.get('onChange')!.declaration!.span.end)).toBe('checked');
    });
  });

  describe('mixins', () => {
    const INPUT = '@Property(1) accessor step!: InputSignal<number>; @Event() accessor changed!: Output<number>; @Query.contentTemplate(\'row\') accessor row!: QuerySignal<TemplateRef<[]> | null>;';
    const extend = (heritage: string, code: string, members = '') => extract(`${code}\n${component(members).replace('class MyEl', `class MyEl extends ${heritage}`)}`);

    it.each([
      ['a function returning a class it declares, after its overloads', 'Counting(CustomElement)', `function Counting(base: typeof CustomElement): typeof CustomElement;\nfunction Counting(base: unknown) { log(base); class Counting extends base { ${INPUT} } return Counting; }`],
      ['an arrow function returning a class expression, cast', 'Counting(CustomElement)', `const Counting = (base: any) => (class extends base { ${INPUT} } as unknown)!;`],
      ['a function expression returning a variable', 'Counting(CustomElement)', `const Counting = function (base) { let other; const Counting = class extends base { ${INPUT} }, { a } = b; return Counting satisfies unknown; };`],
      ['a function given its options first', 'counting({ by: 2 })(CustomElement)', `const counting = ({ by }, unused) => base => class extends base { ${INPUT} };`],
      ['mixins composed by a function', 'Both(CustomElement)', `const Counting = base => class extends base { ${INPUT} };\nconst Named = base => class extends base {};\nfunction Both(base) { return Named(Counting(base)); }`],
      ['a mixin of a class with inputs', 'Named(Base<string>)', `const Named = base => class extends base {};\nclass Base extends CustomElement { ${INPUT} }`],
      ['the base class a parameter has by default', 'Named()', `function Named(base = Base) { return class extends base {}; }\nclass Base extends CustomElement { ${INPUT} }`],
      ['a class below two calls of a mixin', 'Named(Counting(Named(CustomElement)))', `const Named = base => class extends base {};\nconst Counting = base => class extends Named(base) { ${INPUT} };`],
      ['a class whose base class uses the same mixin', 'Named(Base)', `const Named = base => class extends base {};\nconst Counting = base => class extends base { ${INPUT} };\nclass Base extends Named(Counting(CustomElement)) {}`],
      ['two classes of one function', 'Counting(CustomElement)', `function Counting(base) { class Counting extends base { ${INPUT} } class Named extends Counting {} return Named; }`],
      ['a mixin extending what it returns', 'Counting(CustomElement)', `const Counting = base => class extends Counting(base) { ${INPUT} };`],
      ['a variable holding the class', 'Counted', `const Counting = base => class extends base { ${INPUT} };\nconst Counted = Counting(CustomElement);`]
    ])('collects the inputs, the events and the content templates of %s', async (_name, heritage, code) => {
      const metadata = (await extend(heritage, code))!.get('MyEl')!;

      expect([...metadata.properties.keys()]).toEqual(['step']);
      expect(metadata.properties.get('step')!.type).toBe(propertyType('MyEl', 'step'));
      expect(metadata.events.get('changed')!.type).toBe(eventType('MyEl', 'changed'));
      expect([...metadata.contentTemplates!.keys()]).toEqual(['row']);
      expect(metadata).not.toHaveProperty('unknownContentTemplates');
    });

    it('does not copy the type of a transform which only the function names', async () => {
      const transform = (type: string) => `function Sizing<Size>(base) { interface Local {} type Alias = string; enum Kind {} class Known {} return class extends base { @Property(0, { transform: (value: ${type}) => 0 }) accessor size!: InputSignal<number>; }; }`;
      const incoming = '(import(\'component\').MyEl[\'size\'] extends import(\'@xaendar/core\').InputSignal<any, infer Incoming> ? Incoming : never)';

      for (const [type, expected] of [['string', 'string'], ['Size', incoming], ['Local', incoming], ['Alias[]', incoming], ['Kind', incoming], ['Known', incoming]]) {
        expect((await extend('Sizing(CustomElement)', transform(type)))!.get('MyEl')!.properties.get('size')!.type).toBe(expected);
      }
    });

    it.each([
      ['a function without its code', 'Counting(CustomElement)', 'declare function Counting(base: unknown): any;', 'Counting(CustomElement)'],
      ['a function returning a class or another', 'Counting(CustomElement)', 'const Counting = base => flag ? base : class extends base {};', 'Counting(CustomElement)'],
      ['a class called as a function', 'Counting(CustomElement)', 'class Counting {}', 'Counting(CustomElement)'],
      ['a function returning nothing', 'Counting(CustomElement)', 'function Counting(base) { return; }', 'Counting(CustomElement)'],
      ['a function calling itself', 'Counting(CustomElement)', 'function Counting(base) { return Counting(base); }', 'Counting(base)'],
      ['a variable holding a call which cannot be followed', 'Counted', 'const Counted = library.counting(CustomElement);', 'library.counting(CustomElement)'],
      ['a base class using one', 'Base', 'class Base extends counting(CustomElement) {}', 'counting(CustomElement)'],
      ['a class or another', '(flag ? CustomElement : Other)', 'class Other extends CustomElement {}', 'flag ? CustomElement : Other'],
      ['a function returning a variable given its value later', 'Counting(CustomElement)', 'function Counting(base) { let Counted; if (flag) { Counted = class extends base {}; } return Counted; }', 'Counting(CustomElement)'],
      ['a class destructured from the argument of a function', 'Counting({ base: CustomElement })', 'class base extends CustomElement {}\nconst Counting = ({ by: [, by], base }) => class extends base {};', 'base'],
      ['a member of an object', 'bases.Counted', 'const bases = {};', 'bases.Counted'],
      ['a variable without its value', 'Typed', 'declare const Typed: typeof CustomElement;', 'Typed'],
      ['a variable holding itself', 'Loop', 'const Loop = Loop;', 'Loop']
    ])('warns of %s, on the base class of the component', (_name, heritage, code, base) => {
      const sourceFile = sourceFileOf(`${code}\n${component().replace('class MyEl', `class MyEl extends ${heritage}`)}`);

      expect(findWebComponentWarnings(sourceFile).map(({ message, span }) => [message, sourceFile.text.slice(span.start, span.end)])).toEqual([
        [`The compiler cannot read ${base}, a base class of MyEl: the inputs and the events it declares are unknown to the templates, and so are its members named like a global (close, open). Declare them in MyEl, in another base class or in a host directive`, heritage]
      ]);
    });

    it('warns of no class it follows to customElementOf, to CustomElement or back to itself', () => {
      for (const code of ['extends Named(customElementOf(HTMLButtonElement))', 'extends xd.customElementOf(HTMLButtonElement)', 'extends Named(CustomElement)', 'extends xd.CustomElement', 'extends Named(MyEl)', '']) {
        expect(findWebComponentWarnings(sourceFileOf(`import { CustomElement, customElementOf } from '@xaendar/core';\nimport * as xd from '@xaendar/core';\nconst Named = base => class extends base {};\n${component().replace('class MyEl', `class MyEl ${code}`)}`))).toEqual([]);
      }
    });

    it('finds the native class given to a mixin', () => {
      const errors = findWebComponentErrors(sourceFileOf(`import { customElementOf } from '@xaendar/core';\nconst Named = base => class extends base {};\n${component().replace('class MyEl', 'class MyEl extends Named(customElementOf(HTMLButtonElement))')}`), true);

      expect(errors).toEqual([expect.objectContaining({ message: expect.stringContaining('MyEl extends customElementOf(HTMLButtonElement)') })]);
    });
  });

  describe('inheritance', () => {
    const subclass = (heritage: string, body = '') => `@WebComponent({ selector: 'my-el', templateUrl: './t.xaendar' })\nclass MyEl ${heritage} {\n${body}\n}`;

    it('inherits the properties and events of the whole inheritance chain, referenced through the class', async () => {
      const metadata = (await extract(`
        class Root { @Property.required() accessor id!: InputSignal<number>; }
        class Base extends Root {
          @Property('x', { alias: 'caption' }) accessor label!: InputSignal<string>;
          @Event() accessor picked!: Output<number>;
        }
        ${subclass('extends Base', '@Event() accessor done!: Output<boolean>;')}
      `))?.get('MyEl');

      expect([...metadata!.properties.keys()]).toEqual(['id', 'caption']);
      expect(metadata?.properties.get('id')).toMatchObject({ name: 'id', type: propertyType('MyEl', 'id'), required: true });
      expect(metadata?.properties.get('caption')).toMatchObject({ name: 'label', type: propertyType('MyEl', 'label'), alias: 'caption' });
      expect(Object.fromEntries(metadata!.events)).toMatchObject({ picked: { type: eventType('MyEl', 'picked') }, done: { type: eventType('MyEl', 'done') } });
    });

    it('tells where each property and event is declared, in the class or in a base class', async () => {
      const code = `
        class Base {
          @Property('x', { alias: 'caption' }) accessor label!: InputSignal<string>;
          @Event() accessor picked!: Output<number>;
        }
        ${subclass('extends Base', '@Property() accessor size!: InputSignal<number>;\n@Event() accessor done!: Output<boolean>;')}
      `;
      const metadata = (await extract(code))?.get('MyEl');
      const nameAt = ({ start, end }: { start: number, end: number }) => code.slice(start, end);

      // An aliased property is declared by its accessor, not by its alias
      expect(metadata?.properties.get('caption')?.declaration).toEqual({ fileName: 'component.ts', span: expect.any(Object) });
      expect(nameAt(metadata!.properties.get('caption')!.declaration!.span)).toBe('label');
      expect(nameAt(metadata!.properties.get('size')!.declaration!.span)).toBe('size');
      expect(nameAt(metadata!.events.get('picked')!.declaration!.span)).toBe('picked');
      expect(nameAt(metadata!.events.get('done')!.declaration!.span)).toBe('done');
      expect(code.indexOf('label')).toBe(metadata!.properties.get('caption')!.declaration!.span.start);
    });

    it('lets the class override an inherited accessor, whatever its alias', async () => {
      const metadata = (await extract(`
        class Base {
          @Property('a', { alias: 'caption' }) accessor label!: InputSignal<string>;
          @Event() accessor picked!: Output<number>;
        }
        ${subclass('extends Base', '@Property.required() accessor label!: InputSignal<string>;\n@Event() accessor picked!: Output<void>;')}
      `))?.get('MyEl');

      expect([...metadata!.properties.keys()]).toEqual(['label']);
      expect(metadata?.properties.get('label')).toMatchObject({ required: true, alias: undefined });
      expect(Object.fromEntries(metadata!.events)).toMatchObject({ picked: { type: 'void' } });
    });

    it('drops the event of change of an inherited model the class overrides with a property, and keeps an event of its own', async () => {
      const metadata = (await extract(`
        class Base {
          @Model(0) accessor value!: ModelSignal<number>;
          @Model(false, { alias: 'on' }) accessor checked!: Aliased<ModelSignal<boolean>, 'on'>;
          @Model('') accessor label!: ModelSignal<string>;
        }
        ${subclass('extends Base', '@Property(0) accessor value!: InputSignal<number>;\n@Event() accessor onChange!: Output<boolean>;\n@Property(false) accessor checked!: InputSignal<boolean>;\n@Model(\'\') accessor label!: ModelSignal<string>;')}
      `))?.get('MyEl');

      expect([...metadata!.properties.keys()]).toEqual(['value', 'checked', 'label']);
      expect([...metadata!.events.keys()]).toEqual(['onChange', 'labelChange']);
      expect(metadata?.events.get('onChange')?.type).toBe(eventType('MyEl', 'onChange'));
    });

    it('throws, pointing at the inherited property, when a property of the class resolves to its name', async () => {
      await expect(extract(`
        class Base {
          @Property() accessor caption!: string;
        }
        ${subclass('extends Base', '@Property(\'a\', { alias: \'caption\' }) accessor label!: string;')}
      `)).rejects.toThrow(/component\.ts\n\[Ln 3, Col 32\] - A property identified by name caption was already defined/);
    });

    it('stops on circular inheritance and skips the base classes it cannot resolve', async () => {
      const circular = (await extract(`
        class First extends Second { @Property() accessor first!: string; }
        class Second extends First { @Property() accessor second!: string; }
        ${subclass('extends First')}
      `))?.get('MyEl');
      const unresolved = (await extract(subclass('extends Missing', '@Property() accessor own!: string;')))?.get('MyEl');

      expect([...circular!.properties.keys()]).toEqual(['second', 'first']);
      expect([...unresolved!.properties.keys()]).toEqual(['own']);
    });

    describe('base classes declared in other files', () => {
      let root: string;

      beforeAll(() => {
        root = mkdtempSync(join(tmpdir(), 'xaendar-metadata-')).replaceAll('\\', '/');
        mkdirSync(`${root}/shared`);
        writeFileSync(`${root}/shared/base.ts`, 'export class Base { @Property() accessor label!: InputSignal<string>; @Event() accessor picked!: Output<number>; }');
      });

      afterAll(() => {
        rmSync(root, { recursive: true, force: true });
      });

      it('inherits the accessors of an imported base class', async () => {
        const sourceFile = createSourceFile(`${root}/my-el.ts`, `import { Base } from './shared/base';\n${subclass('extends Base')}`, ScriptTarget.Latest, true);
        const metadata = (await extractComponentsMetadataFromSourceFile(sourceFile))?.get('MyEl');

        expect(metadata?.properties.get('label')?.type).toBe(propertyType('MyEl', 'label', `${root}/my-el`));
        expect(metadata?.events.has('picked')).toBe(true);
      });

      it('resolves the base classes with the given compiler options', async () => {
        const sourceFile = createSourceFile(`${root}/my-el.ts`, `import { Base } from '@shared/base';\n${subclass('extends Base')}`, ScriptTarget.Latest, true);
        const compilerOptions = { module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler, paths: { '@shared/*': [`${root}/shared/*`] } };

        expect((await extractComponentsMetadataFromSourceFile(sourceFile))?.get('MyEl')?.properties.size).toBe(0);
        expect((await extractComponentsMetadataFromSourceFile(sourceFile, compilerOptions))?.get('MyEl')?.properties.has('label')).toBe(true);
      });

      describe('of a compiled library', () => {
        beforeAll(() => {
          const library = `${root}/node_modules/@acme/ui`;
          mkdirSync(library, { recursive: true });
          writeFileSync(`${library}/package.json`, JSON.stringify({ name: '@acme/ui', exports: { '.': { types: './public-api.d.ts' } }, xaendar: { manifest: './xaendar-manifest.json' } }));
          writeFileSync(`${library}/public-api.d.ts`, 'export declare class AcmeButton {}\nexport declare class AcmeList<Item, Key> {}\nexport declare class AcmeBase {}');
          writeFileSync(`${library}/xaendar-manifest.json`, JSON.stringify({
            schemaVersion: 2, name: '@acme/ui', version: '1.0.0', xaendar: '1.0.0', ssr: true, selectors: ['acme-button', 'acme-list'],
            exports: { '.': { AcmeButton: 'button#AcmeButton', AcmeList: 'list#AcmeList' } },
            declarations: {
              'button#AcmeButton': {
                type: 'component', className: 'AcmeButton', selector: 'acme-button', module: './public-api', types: './public-api.d.ts',
                inputs: [{ name: 'label', type: 'string', required: true }, { name: 'tone', property: 'variant', type: "'a' | 'b'", attribute: 'tone' }, { name: 'hint', type: 'string', exposed: true }, { name: 'value', type: 'number' }],
                events: [{ name: 'pressed', type: 'void' }, { name: 'valueChange', type: 'number' }, { name: 'shown', type: 'void', exposed: true }],
                contentTemplates: [{ name: 'icon', type: '[]', kind: 'optional' }]
              },
              'list#AcmeList': {
                type: 'component', className: 'AcmeList', selector: 'acme-list', module: './public-api', types: './public-api.d.ts',
                typeParameters: [{ name: 'Item', hasDefault: false }, { name: 'Key', hasDefault: true }],
                inputs: [{ name: 'items', type: "{ Item: Item; key?: Key }[] | Record<'Item', Items>" }],
                events: [{ name: 'picked', type: "[item: Item, Item: Key] | (Item extends string ? Item : never) | import('./item').Item" }]
              }
            }
          }));
        });

        it('inherits the inputs, the events and the content templates its manifest describes', async () => {
          const code = `import { AcmeButton } from '@acme/ui';\n${subclass('extends AcmeButton', '@Property() accessor size!: InputSignal<number>;\n@Event() accessor done!: Output<boolean>;')}`;
          const metadata = (await extractComponentsMetadataFromSourceFile(createSourceFile(`${root}/my-el.ts`, code, ScriptTarget.Latest, true)))?.get('MyEl');

          expect([...metadata!.properties.keys()]).toEqual(['label', 'tone', 'hint', 'value', 'size']);
          expect(metadata?.properties.get('label')).toMatchObject({ name: 'label', type: 'string', required: true, declaration: undefined });
          expect(metadata?.properties.get('tone')).toMatchObject({ name: 'variant', alias: 'tone', type: "'a' | 'b'", attribute: 'tone' });
          expect(metadata?.properties.get('hint')).toMatchObject({ exposed: true });
          expect([...metadata!.events.keys()]).toEqual(['pressed', 'valueChange', 'shown', 'done']);
          expect(metadata?.events.get('pressed')).toEqual({ type: 'void' });
          expect(metadata?.events.get('shown')).toEqual({ type: 'void', exposed: true });
          expect(metadata?.contentTemplates?.get('icon')).toEqual({ type: '[]', kind: 'optional' });
          expect(metadata).not.toHaveProperty('unknownContentTemplates');
        });

        it('lets the class override an inherited input, keeping an event of the same name as its event of change', async () => {
          const code = `import { AcmeButton } from '@acme/ui';\n${subclass('extends AcmeButton', '@Property() accessor value!: InputSignal<string>;')}`;
          const metadata = (await extractComponentsMetadataFromSourceFile(createSourceFile(`${root}/my-el.ts`, code, ScriptTarget.Latest, true)))?.get('MyEl');

          expect(metadata?.properties.get('value')?.type).toBe(propertyType('MyEl', 'value', `${root}/my-el`));
          expect(metadata?.events.has('valueChange')).toBe(true);
        });

        it('throws, pointing at the property of the class, when it resolves to the name of an inherited input', async () => {
          const code = `import { AcmeButton } from '@acme/ui';\n${subclass('extends AcmeButton', '@Property(\'a\', { alias: \'label\' }) accessor caption!: string;')}`;

          await expect(extractComponentsMetadataFromSourceFile(createSourceFile(`${root}/my-el.ts`, code, ScriptTarget.Latest, true))).rejects.toThrow(/my-el\.ts\n\[Ln 4, Col 25\] - A property identified by name label was already defined/);
        });

        it('gives the types of a generic base class the type arguments the class extends it with, any for the missing ones', async () => {
          const code = `import { AcmeList } from '@acme/ui';\nimport type { User } from './user';\n${subclass('extends AcmeList<User>')}`;
          const metadata = (await extractComponentsMetadataFromSourceFile(createSourceFile(`${root}/my-el.ts`, code, ScriptTarget.Latest, true)))?.get('MyEl');
          const user = `import('${root}/user').User`;

          expect(metadata?.properties.get('items')?.type).toBe(`{ Item: ${user}; key?: any }[] | Record<'Item', Items>`);
          expect(metadata?.events.get('picked')?.type).toBe(`[item: ${user}, Item: any] | (${user} extends string ? ${user} : never) | import('${root}/node_modules/@acme/ui/item').Item`);
          // Its manifest describes no content template: it may read any, as when used itself
          expect(metadata).toMatchObject({ unknownContentTemplates: true });
        });

        it('gives any for a type argument another file cannot reference: a declaration the file does not export, a type parameter', async () => {
          const hidden = `import { AcmeList } from '@acme/ui';\ninterface Hidden {}\n${subclass('extends AcmeList<Hidden>')}`;
          const generic = `import { AcmeList } from '@acme/ui';\n${subclass('<T> extends AcmeList<T>')}`;
          const items = async (code: string) => (await extractComponentsMetadataFromSourceFile(createSourceFile(`${root}/my-el.ts`, code, ScriptTarget.Latest, true)))?.get('MyEl')?.properties.get('items')?.type;

          expect(await items(hidden)).toBe('{ Item: any; key?: any }[] | Record<\'Item\', Items>');
          expect(await items(generic)).toBe('{ Item: any; key?: any }[] | Record<\'Item\', Items>');
        });

        it('reads a base class of a declaration file its manifest does not describe as any other one', async () => {
          const code = `import { AcmeBase } from '@acme/ui';\n${subclass('extends AcmeBase', '@Property() accessor own!: string;')}`;
          const metadata = (await extractComponentsMetadataFromSourceFile(createSourceFile(`${root}/my-el.ts`, code, ScriptTarget.Latest, true)))?.get('MyEl');

          expect([...metadata!.properties.keys()]).toEqual(['own']);
        });
      });
    });
  });
});

const extractDirectives = (code: string) => extractDirectivesMetadataFromSourceFile(sourceFileOf(code));
const directive = (body = '', decorator = '@Directive({ selector: \'myDirective\' })') => `${decorator}\nclass MyDirective {\n${body}\n}`;

describe('getDirectiveDeclarations', () => {
  it('returns the classes decorated with @Directive, in the order they are declared, with their decorator', () => {
    const declarations = getDirectiveDeclarations(sourceFileOf(`
      @Directive({ selector: 'first' })
      class First {}
      @WebComponent({ selector: 'my-el', templateUrl: './t.xaendar' })
      class Component {}
      class Plain {}
      @Directive({ selector: 'second' })
      export class Second {}
    `));

    expect(declarations.map(({ klass }) => klass.name.text)).toEqual(['First', 'Second']);
    expect(declarations[1].decorator.expression.expression.text).toBe('Directive');
  });
});

describe('extractDirectivesMetadataFromSourceFile', () => {
  it('extracts the selector, properties and events of a directive', async () => {
    const metadata = (await extractDirectives(directive(`
      @Property('block') accessor display!: InputSignal<'block' | 'none'>;
      @Property.required({ alias: 'is-visible' }) accessor visible!: InputSignal<boolean>;
      @Event() accessor toggled!: Output<boolean>;
    `)))?.get('MyDirective');

    expect(metadata).toMatchObject({
      type: 'directive',
      className: 'MyDirective',
      selector: 'myDirective'
    });
    expect(metadata).not.toHaveProperty('templateUrl');
    expect(metadata).not.toHaveProperty('styleUrls');
    expect(metadata?.properties.get('display')).toMatchObject({ name: 'display', type: propertyType('MyDirective', 'display'), required: false });
    expect(metadata?.properties.get('is-visible')).toMatchObject({ name: 'visible', type: propertyType('MyDirective', 'visible'), required: true });
    expect(Object.fromEntries(metadata!.events)).toMatchObject({ toggled: { type: eventType('MyDirective', 'toggled') } });
    expect(metadata?.typescriptNodes.klass.name.text).toBe('MyDirective');
  });

  it('ignores components and non-directives', async () => {
    const result = await extractDirectives(`
      @WebComponent({ selector: 'my-el', templateUrl: './t.xaendar' })
      class Component {}
      class Plain {}
      @xaendar.Directive({ selector: 'namespaced' })
      class Namespaced {}
    `);

    expect([...result!.keys()]).toEqual(['Namespaced']);
  });

  it('is ignored by the component extraction', async () => {
    expect((await extract(directive()))?.size).toBe(0);
  });

  it.each([
    ['no arguments', '@Directive()'],
    ['no selector', '@Directive({})'],
    ['a non-literal selector', '@Directive({ selector: selector })']
  ])('returns undefined when the decorator has %s', async (_name, decorator) => {
    expect(await extractDirectives(directive('', decorator))).toBeUndefined();
  });

  it('throws an error when two properties resolve to the same name', async () => {
    const extracted = extractDirectives(directive(`
      @Property('x', { alias: 'b' }) accessor a!: string;
      @Property() accessor b!: string;
    `));

    await expect(extracted).rejects.toBeInstanceOf(Error);
    await expect(extracted).rejects.toThrow('Failed to extract metadata from an imported directive in the template');
  });

  it('inherits the properties and events of its base classes', async () => {
    const metadata = (await extractDirectives(`
      class Base { @Property('block') accessor display!: InputSignal<string>; @Event() accessor toggled!: Output<boolean>; }
      ${directive('', '@Directive({ selector: \'myDirective\' })').replace('class MyDirective', 'class MyDirective extends Base')}
    `))?.get('MyDirective');

    expect(metadata?.properties.get('display')?.type).toBe(propertyType('MyDirective', 'display'));
    expect(Object.fromEntries(metadata!.events)).toMatchObject({ toggled: { type: eventType('MyDirective', 'toggled') } });
  });
});

describe('generics', () => {
  it('extracts the type parameters of a generic directive, and references its accessors through the class instantiated with them', async () => {
    const metadata = (await extractDirectives(`
      @Directive({ selector: 'list' })
      class MyDirective<Item extends { id: number }, Key = string> {
        @Property([]) accessor items!: InputSignal<Item[]>;
        @Event() accessor picked!: Output<Key>;
      }
    `))?.get('MyDirective');

    expect(metadata?.typeParameters).toEqual([{ name: 'Item', hasDefault: false, isConstrained: true }, { name: 'Key', hasDefault: true }]);
    expect(metadata?.properties.get('items')?.type).toBe('ReturnType<import(\'component\').MyDirective<Item, Key>[\'items\']>');
    expect(metadata?.events.get('picked')?.type).toBe('(import(\'component\').MyDirective<Item, Key>[\'picked\'] extends import(\'@xaendar/core\').Output<infer Value> ? Value : never)');
  });

  it('leaves the type parameters out of a directive that is not generic', async () => {
    const metadata = (await extractDirectives(directive('@Property(\'\') accessor text!: InputSignal<string>;')))?.get('MyDirective');

    expect(metadata).not.toHaveProperty('typeParameters');
    expect(metadata?.properties.get('text')?.type).toBe(propertyType('MyDirective', 'text'));
  });

  it('extracts the type parameters of a generic component, and references its accessors through the class instantiated with them', async () => {
    const metadata = (await extract(`
      @WebComponent({ selector: 'my-el', templateUrl: './t.xaendar' })
      class MyEl<Item, Field extends keyof Item, const Key extends string = string, const Last = Key> {
        @Property([]) accessor items!: InputSignal<Item[]>;
      }
    `))?.get('MyEl');

    expect(metadata?.typeParameters).toEqual([
      { name: 'Item', hasDefault: false },
      { name: 'Field', hasDefault: false, isConstrained: true },
      { name: 'Key', hasDefault: true, isConst: true, isConstrained: true },
      { name: 'Last', hasDefault: true, isConst: true }
    ]);
    expect(metadata?.properties.get('items')?.type).toBe('ReturnType<import(\'component\').MyEl<Item, Field, Key, Last>[\'items\']>');
  });

  it('leaves the type parameters out of a component that is not generic', async () => {
    const metadata = (await extract(component('@Property(\'\') accessor text!: InputSignal<string>;')))?.get('MyEl');

    expect(metadata).not.toHaveProperty('typeParameters');
    expect(metadata?.properties.get('text')?.type).toBe(propertyType('MyEl', 'text'));
  });
});

describe('findWebComponentErrors', () => {
  const errorsOf = (decorator: string, componentFile = true) => findWebComponentErrors(sourceFileOf(component('', decorator)), componentFile)?.map(({ message }) => message);

  /**
   * The text of the file each error of a decorator is reported on.
   */
  const spansOf = (decorator: string) => {
    const sourceFile = sourceFileOf(component('', decorator));

    return findWebComponentErrors(sourceFile, true)?.map(({ span }) => sourceFile.text.slice(span.start, span.end));
  };

  /**
   * The message of each error of a component and the text it is reported on.
   */
  const reportsOf = (decorator: string, body = '') => {
    const sourceFile = sourceFileOf(component(body, decorator));
    return findWebComponentErrors(sourceFile, true).map(({ message, span }) => [message, sourceFile.text.slice(span.start, span.end)]);
  };

  it('finds no error in components with literal options, nor in files without components', () => {
    const errors = errorsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', styleUrl: \'./s.css\', hostDirectives: [Tooltip] })');
    expect(errors).toBeInstanceOf(Array);
    expect(errors.length).toBe(0);
  });

  it.each([true, false])('reports the components the compiler gives no template for where they are declared (component file: %s)', componentFile => {
    const reason = 'must be declared with a name at the top level of a file ending with .xd.component.ts: the compiler gives no template to a class declared inside a function, a block or an expression';
    const sourceFile = sourceFileOf(`
      function define(selector) {
        @WebComponent({ selector, templateUrl: './a' }) class Local {}
        @WebComponent() class Empty {}
        @WebComponent({ selector, extends: 'button' }) class Plain {}
        @WebComponent({ selector, extends: 'div', templateUrl: './a' }) class Rendered {}
      }
      { @WebComponent(OPTIONS) class Inner {} }
      @WebComponent({ selector: 'a-c', templateUrl: './a' }) export default class {}
      export const Expression = @WebComponent({ selector: 'a-d', templateUrl: './a' }) class {};
    `);

    expect(findWebComponentErrors(sourceFile, componentFile).map(({ message, span }) => [message, sourceFile.text.slice(span.start, span.end)])).toEqual([
      [`Local ${reason}`, 'Local'],
      [`Empty ${reason}`, 'Empty'],
      [`Rendered ${reason}`, 'Rendered'],
      [`Inner ${reason}`, 'Inner'],
      [`A component without a name ${reason}`, '@WebComponent({ selector: \'a-c\', templateUrl: \'./a\' })'],
      [`A component without a name ${reason}`, '@WebComponent({ selector: \'a-d\', templateUrl: \'./a\' })']
    ]);
  });

  it('reports each component declared in a file that does not follow the component convention', () => {
    const code = `${component()}\n@xaendar.WebComponent({ selector: 'c-d', templateUrl: './c' })\nclass Other {}`;

    expect(findWebComponentErrors(sourceFileOf(code), false)?.map(({ message }) => message)).toEqual([
      'MyEl must be declared in a file ending with .xd.component.ts',
      'Other must be declared in a file ending with .xd.component.ts'
    ]);
  });

  it.each([
    ['no arguments', '@WebComponent()'],
    ['a non-object argument', '@WebComponent(OPTIONS)']
  ])('reports options passed with %s', (_name, decorator) => {
    expect(errorsOf(decorator)).toEqual(['The options of @WebComponent in MyEl must be an object literal']);
  });

  it.each([
    ['a constant', '@WebComponent({ selector: \'a-b\', templateUrl: TEMPLATE })', 'templateUrl'],
    ['a shorthand property', '@WebComponent({ selector: \'a-b\', templateUrl })', 'templateUrl']
  ])('reports an option given as %s', (_name, decorator, option) => {
    expect(errorsOf(decorator)).toEqual([`The ${option} option of MyEl must be a string literal`]);
  });

  it.each([
    ['a shorthand property', 'styleUrl', 'The styleUrl option of MyEl must be a string literal, or an array literal of string literals'],
    ['a constant', 'styleUrl: STYLE', 'The styleUrl option of MyEl must be a string literal, or an array literal of string literals'],
    ['an empty array', 'styleUrl: []', 'The styleUrl option of MyEl lists no stylesheet: remove it, or list one'],
    ['an array holding a constant', 'styleUrl: [\'./a.css\', STYLE]', 'The styleUrl option of MyEl must list string literals'],
    ['an array listing a file twice', 'styleUrl: [\'./a.css\', \'./a.css\']', 'The styleUrl option of MyEl lists ./a.css twice']
  ])('reports a styleUrl given as %s', (_name, option, message) => {
    expect(errorsOf(`@WebComponent({ selector: 'a-b', templateUrl: './t', ${option} })`)).toEqual([message]);
  });

  it('accepts a styleUrl array of string literals', () => {
    expect(errorsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', styleUrl: [\'./a.css\', \'./b.css\'] })')).toEqual([]);
  });

  it.each([
    ['a constant', 'ssr: SSR', 'The ssr option of MyEl must be an object literal, its options written one by one'],
    ['a shorthand property', 'ssr', 'The ssr option of MyEl must be an object literal, its options written one by one'],
    ['an object with a spread', 'ssr: { ...SSR }', 'The ssr option of MyEl must be an object literal, its options written one by one'],
    ['another value of render', 'ssr: { render: true }', 'The ssr.render option of MyEl must be the literal false'],
    ['a constant as render', 'ssr: { render: RENDER }', 'The ssr.render option of MyEl must be the literal false'],
    ['a shorthand render', 'ssr: { render }', 'The ssr.render option of MyEl must be the literal false'],
    ['a constant as the trigger next to render', 'ssr: { hydrate: TRIGGER, render: false }', 'The ssr.hydrate option of MyEl must be a string literal next to ssr.render'],
    ['a shorthand trigger next to render', 'ssr: { hydrate, render: false }', 'The ssr.hydrate option of MyEl must be a string literal next to ssr.render']
  ])('reports ssr given as %s', (_name, ssr, message) => {
    expect(errorsOf(`@WebComponent({ selector: 'a-b', ${ssr}, templateUrl: './t' })`)).toEqual([message]);
  });

  it.each([
    ['nothing', 'ssr: { }'],
    ['a trigger that is not a literal, without render', 'ssr: { hydrate: TRIGGER }'],
    ['render: false', 'ssr: { render: false }'],
    ['render: false with its trigger', 'ssr: { hydrate: \'idle\', render: false, static: false }']
  ])('accepts ssr declaring %s', (_name, ssr) => {
    const errors = errorsOf(`@WebComponent({ selector: 'a-b', ${ssr}, templateUrl: './t' })`);
    expect(errors).toBeInstanceOf(Array);
    expect(errors.length).toBe(0);
  });

  it('reports a selector that is not a valid custom element name', () => {
    expect(errorsOf('@WebComponent({ selector: \'card\', templateUrl: \'./t\' })')).toEqual(['Invalid custom element name "card" in component MyEl']);
  });

  it.each([
    ['an option that is not a literal, on its value', '@WebComponent({ selector: \'a-b\', templateUrl: TEMPLATE })', ['TEMPLATE']],
    ['a shorthand option, on the option', '@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', styleUrl })', ['styleUrl']],
    ['an invalid selector, on its value', '@WebComponent({ selector: \'card\', templateUrl: \'./t\' })', ['\'card\'']],
    ['the options that are not an object, on the argument', '@WebComponent(OPTIONS)', ['OPTIONS']],
    ['no options, on the name of the decorator', '@WebComponent()', ['WebComponent']],
    ['a required option missing, on the name of the decorator', '@WebComponent({ selector: \'a-b\' })', ['WebComponent']],
    ['an unreadable ssr, on the option', '@WebComponent({ selector: \'a-b\', ssr: SSR, templateUrl: \'./t\' })', ['ssr: SSR']]
  ])('locates %s', (_name, decorator, spans) => {
    expect(spansOf(decorator)).toEqual(spans);
  });

  it('locates a component declared in the wrong file on the name of its class', () => {
    const sourceFile = sourceFileOf(component());
    const [{ span }] = findWebComponentErrors(sourceFile, false)!;

    expect(sourceFile.text.slice(span.start, span.end)).toBe('MyEl');
  });

  it('reports the ssr option, on the option, in a project that does not render on the server', () => {
    const sourceFile = sourceFileOf(component('', '@WebComponent({ selector: \'a-b\', ssr: { hydrate: \'idle\' }, templateUrl: \'./t\' })'));
    const [{ message, span }] = findWebComponentErrors(sourceFile, true, false);

    expect(message).toBe('The ssr option of MyEl is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the option');
    expect(sourceFile.text.slice(span.start, span.end)).toBe('ssr: { hydrate: \'idle\' }');
  });

  it.each([
    ['renders on the server', true],
    ['may render on the server', undefined]
  ])('accepts the ssr option in a project that %s', (_description, ssr) => {
    expect(findWebComponentErrors(sourceFileOf(component('', '@WebComponent({ selector: \'a-b\', ssr: { render: false }, templateUrl: \'./t\' })')), true, ssr)).toEqual([]);
  });

  it('reports the required options that are missing, and the spread and the computed names it cannot read', () => {
    expect(errorsOf('@WebComponent({ \'selector\': \'a-b\', ...BASE, [key]: 1, other: 1 })')).toEqual([
      'The options of @WebComponent in MyEl must be written one by one: the compiler reads them from the source, never through a spread or a computed name',
      'The templateUrl option of MyEl must be a string literal'
    ]);
  });

  it('reads the options written with a quoted name, a template literal without substitutions, as const, satisfies or parentheses', async () => {
    const decorator = '@WebComponent(({ \'selector\': `a-b` as const, templateUrl: (\'./t\' satisfies string), styleUrl: [`./a.css`]!, ssr: { \'render\': false as const, hydrate: <const>\'idle\' } }) as WebComponentOptions)';
    expect(errorsOf(decorator)).toEqual([]);
    expect((await extract(component('', decorator)))?.get('MyEl')).toMatchObject({ selector: 'a-b', templateUrl: './t', styleUrls: ['./a.css'], clientOnly: { hydrate: 'idle' } });
  });

  it.each([
    ['a constant', 'hostDirectives: DIRECTIVES', 'The hostDirectives option of MyEl must be an array literal: the compiler reads it from the source', 'DIRECTIVES'],
    ['a getter', 'get hostDirectives() { return []; }', 'The hostDirectives option of MyEl must be an array literal: the compiler reads it from the source', 'get hostDirectives() { return []; }'],
    ['properties in a getter', 'hostDirectives: [{ directive: Tip, get properties() { return []; } }]', 'The hostDirectives option of MyEl must expose properties as an array literal', 'get properties() { return []; }'],
    ['a spread', 'hostDirectives: [...DIRECTIVES]', 'The hostDirectives option of MyEl must list each host directive: the compiler reads it from the source, never through a spread', '...DIRECTIVES'],
    ['a directive with a spread', 'hostDirectives: [{ ...TIP }]', 'The hostDirectives option of MyEl must write the options of each host directive one by one, never through a spread or a computed name', '...TIP'],
    ['a directive without class', 'hostDirectives: [{ properties: [] }]', 'The hostDirectives option of MyEl must name the class of each host directive in its directive option', '{ properties: [] }'],
    ['properties in a constant', 'hostDirectives: [{ directive: Tip, properties: PROPERTIES }]', 'The hostDirectives option of MyEl must expose properties as an array literal', 'PROPERTIES'],
    ['events given as a constant name', 'hostDirectives: [{ directive: Tip, events: [NAME] }]', 'The hostDirectives option of MyEl must expose events as string literals, or objects with a string literal name and alias', 'NAME'],
    ['an event with a constant alias', 'hostDirectives: [{ directive: Tip, events: [{ name: \'a\', alias: ALIAS }] }]', 'The hostDirectives option of MyEl must expose events as string literals, or objects with a string literal name and alias', '{ name: \'a\', alias: ALIAS }'],
    ['an event without alias', 'hostDirectives: [{ directive: Tip, events: [{ name: \'a\' }] }]', 'The hostDirectives option of MyEl must expose events as string literals, or objects with a string literal name and alias', '{ name: \'a\' }']
  ])('reports hostDirectives given as %s', (_name, option, message, text) => {
    expect(reportsOf(`@WebComponent({ selector: 'a-b', templateUrl: './t', ${option} })`)).toEqual([[message, text]]);
  });

  it('reports nothing for inputs without options, nor for the other members', () => {
    expect(reportsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\' })', '@Property(1) accessor plain; @Property.required() accessor needed; method() { } #own = 1;')).toEqual([]);
  });

  it('reports a missing selector', () => {
    expect(errorsOf('@WebComponent({ templateUrl: \'./t\' })')).toEqual(['The selector option of MyEl must be a string literal']);
  });

  it('passes over a spread among the host directives once reported, as the host directive errors read them', () => {
    const sourceFile = sourceFileOf(component('', '@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', hostDirectives: [...DIRECTIVES, Tip] })'));
    expect(findHostDirectiveErrors(sourceFile)).toEqual([]);
  });

  it('reads hostDirectives through as const and satisfies', () => {
    expect(errorsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\', hostDirectives: [Other, { \'directive\': Tip, properties: [`text`, { name: \'a\', alias: `b` }] as const }] satisfies unknown[] })')).toEqual([]);
  });

  it.each([
    ['options in a constant', '@Property(1, OPTIONS)', 'The options of @Property of MyEl.size must be an object literal: the compiler reads them from the source', 'OPTIONS'],
    ['a spread', '@Property.required({ ...OPTIONS })', 'The options of @Property of MyEl.size must be written one by one: the compiler reads them from the source, never through a spread or a computed name', '...OPTIONS'],
    ['an alias in a constant', '@Model(1, { alias: ALIAS })', 'The alias option of @Model of MyEl.size must be a string literal', 'alias: ALIAS'],
    ['an alias in a getter', '@Property(1, { get alias() { return \'a\'; } })', 'The alias option of @Property of MyEl.size must be a string literal', 'get alias() { return \'a\'; }'],
    ['reflect, now a decorator', '@Property(false, { reflect: true })', '@Property of MyEl.size declares the reflect option, which is now a decorator: write @Reflected() above it, giving it the name of the attribute', 'reflect: true'],
    ['attribute, now a decorator', '@Model(0, { attribute: \'n\' })', '@Model of MyEl.size declares the attribute option, which is now a decorator: write @Attribute() above it, giving it the name of the attribute or the function converting its text', 'attribute: \'n\''],
    ['@Attribute below the input', '@Property(0) @Attribute()', '@Attribute of MyEl.size decorates no input: write it above the @Property or @Model of the accessor', 'Attribute()'],
    ['@Reflected without input', '@Reflected(\'size\')', '@Reflected of MyEl.size decorates no input: write it above the @Property or @Model of the accessor', 'Reflected(\'size\')']
  ])('reports the options of an input given as %s', (_name, decorator, message, text) => {
    expect(reportsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\' })', `${decorator} accessor size;`)).toEqual([[message, text]]);
  });

  it('reports nothing for the members holding no decorator', () => {
    expect(reportsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\' })', 'plain = 1;\n@Attribute() @Property(0) accessor size;')).toEqual([]);
  });

  it.each([
    ['an alias and a name', '@Property(\'\', { alias: \'size\' }) accessor a;\n@Property(\'\') accessor size;', 'size, a and size', 'size'],
    ['two aliases', '@Property(\'\', { alias: \'size\' }) accessor a;\n@Property.required({ alias: \'size\' }) accessor b;', 'size, a and b', '\'size\''],
    ['a model and an alias', '@Model(\'\') accessor value;\n@Property(\'\', { alias: \'value\' }) accessor other;', 'value, value and other', '\'value\'']
  ])('reports two inputs a template binds by the same name: %s', (_name, body, names, text) => {
    expect(reportsOf('@WebComponent({ selector: \'a-b\', templateUrl: \'./t\' })', body)).toEqual([[`MyEl has two inputs a template binds as ${names}: give one of them another alias`, text]]);
  });

  it('reports an input named like an inherited one where it is declared, and two inherited ones on the name of the class', () => {
    const base = 'class Base {\n@Property(\'\') accessor size;\n@Property(\'\', { alias: \'label\' }) accessor a;\n@Property(\'\', { alias: \'label\' }) accessor b;\n}';
    const sourceFile = sourceFileOf(`${base}\n@WebComponent({ selector: 'a-b', templateUrl: './t' })\nclass MyEl extends Base {\n@Property('', { alias: 'size' }) accessor c;\n}`);

    expect(findWebComponentErrors(sourceFile, true).map(({ message, span }) => [message, sourceFile.text.slice(span.start, span.end)])).toEqual([
      ['MyEl has two inputs a template binds as label, a and b: give one of them another alias', 'MyEl'],
      ['MyEl has two inputs a template binds as size, size and c: give one of them another alias', '\'size\'']
    ]);
  });

  describe('customized built-in elements', () => {
    const CORE = 'import { CustomElement, customElementOf } from \'@xaendar/core\';';

    /**
     * Finds the errors of a component extending a class, each with the text it is reported on.
     */
    const builtInErrorsOf = (decorator: string, heritage = 'customElementOf(HTMLButtonElement)', before = '') => {
      const sourceFile = sourceFileOf(`${CORE}\n${before}\n${decorator}\nclass MyEl extends ${heritage} { }`);
      return findWebComponentErrors(sourceFile, true).map(({ message, span }) => [message, sourceFile.text.slice(span.start, span.end)]);
    };

    it.each([
      ['a tag accepting no shadow root, without a template', '@WebComponent({ selector: \'copy-button\', extends: \'button\' })', 'customElementOf(HTMLButtonElement)'],
      ['a tag accepting a shadow root, with a template and a stylesheet', '@WebComponent({ selector: \'x-panel\', extends: \'div\', styleUrl: \'./s.css\', templateUrl: \'./t\' })', 'customElementOf(HTMLDivElement)'],
      ['a tag whose class is HTMLElement, through customElementOf(HTMLElement)', '@WebComponent({ selector: \'x-section\', extends: \'section\' })', 'customElementOf(HTMLElement)'],
      ['a class whose chain cannot be followed', '@WebComponent({ selector: \'copy-button\', extends: \'button\' })', 'Unknown'],
      ['a class extending what is not the customElementOf of @xaendar/core', '@WebComponent({ selector: \'copy-button\', extends: \'button\' })', 'customElementOf(window.HTMLInputElement)'],
      ['an autonomous custom element extending CustomElement', '@WebComponent({ selector: \'my-el\', templateUrl: \'./t\' })', 'CustomElement'],
      ['an autonomous custom element extending HTMLElement', '@WebComponent({ selector: \'my-el\', templateUrl: \'./t\' })', 'HTMLElement']
    ])('accepts %s', (_description, decorator, heritage) => {
      expect(builtInErrorsOf(decorator, heritage)).toEqual([]);
    });

    it.each([
      ['that is not a string literal', 'extends: TAG', 'The extends option of MyEl must be a string literal', 'TAG'],
      ['naming a custom element', 'extends: \'my-tag\'', 'The extends option of MyEl names <my-tag>, a custom element: it names the tag of the native element MyEl extends, e.g. extends: \'button\'', '\'my-tag\''],
      ['naming no native element', 'extends: \'buton\'', 'The extends option of MyEl names <buton>, which is not a native HTML element: it names the tag of the native element MyEl extends, e.g. extends: \'button\'', '\'buton\'']
    ])('reports an extends option %s, and nothing else', (_description, option, message, text) => {
      expect(builtInErrorsOf(`@WebComponent({ selector: 'copy-button', ${option} })`, 'customElementOf(HTMLInputElement)')).toEqual([[message, text]]);
    });

    it('reports the template and the stylesheet of a tag accepting no shadow root, on each option', () => {
      expect(builtInErrorsOf('@WebComponent({ selector: \'copy-button\', extends: \'button\', styleUrl: \'./s.css\', templateUrl: \'./t\' })')).toEqual([
        ['<button> accepts no shadow root: MyEl, extending it, renders no template and has no stylesheet, its content being the one its tag holds. Remove templateUrl', 'templateUrl: \'./t\''],
        ['<button> accepts no shadow root: MyEl, extending it, renders no template and has no stylesheet, its content being the one its tag holds. Remove styleUrl', 'styleUrl: \'./s.css\'']
      ]);
    });

    it('reports a stylesheet without a template, which it styles', () => {
      expect(builtInErrorsOf('@WebComponent({ selector: \'x-panel\', extends: \'div\', styleUrl: \'./s.css\' })', 'customElementOf(HTMLDivElement)')).toEqual([
        ['The styleUrl option of MyEl styles its template, which it does not declare: add templateUrl, or remove styleUrl', 'styleUrl: \'./s.css\'']
      ]);
    });

    it.each([
      ['the class of another tag', 'button', 'customElementOf(HTMLInputElement)', 'MyEl extends <button>, whose class is HTMLButtonElement, but its class extends customElementOf(HTMLInputElement): extend customElementOf(HTMLButtonElement)'],
      ['a native class for a tag whose class is HTMLElement', 'section', 'customElementOf(HTMLDivElement)', 'MyEl extends <section>, whose class is HTMLElement, but its class extends customElementOf(HTMLDivElement): extend CustomElement'],
      ['HTMLElement for a tag with a class of its own', 'button', 'customElementOf(HTMLElement)', 'MyEl extends <button>, whose class is HTMLButtonElement, but its class extends CustomElement: extend customElementOf(HTMLButtonElement)']
    ])('reports a class extending %s, on its extends clause', (_description, tag, heritage, message) => {
      expect(builtInErrorsOf(`@WebComponent({ selector: 'copy-button', extends: '${tag}' })`, heritage)).toEqual([[message, heritage]]);
    });

    it('reports a class extending customElementOf without the extends option', () => {
      expect(builtInErrorsOf('@WebComponent({ selector: \'copy-button\', templateUrl: \'./t\' })')).toEqual([
        ['MyEl extends customElementOf(HTMLButtonElement): declare the tag of the native element it extends with the extends option of @WebComponent, e.g. extends: \'button\'', 'customElementOf(HTMLButtonElement)']
      ]);
    });

    it('follows the chain of the classes up to customElementOf or HTMLElement, through a class declared without arguments too', () => {
      const decorator = '@WebComponent({ selector: \'copy-button\', extends: \'button\' })';

      expect(builtInErrorsOf(decorator, 'Base', 'class Base extends customElementOf(HTMLInputElement) { }')).toEqual([['MyEl extends <button>, whose class is HTMLButtonElement, but its class extends customElementOf(HTMLInputElement): extend customElementOf(HTMLButtonElement)', 'Base']]);
      expect(builtInErrorsOf('@WebComponent({ selector: \'x-nav\', extends: \'nav\' })', 'Base', 'class Base extends HTMLElement { }')).toEqual([]);
      expect(builtInErrorsOf(decorator, 'Base', 'class Base extends customElementOf() { }')).toEqual([]);
    });
  });
});

describe('describeSelectorConflict', () => {
  const metadataOf = (type: 'component' | 'directive') => ({ type, className: 'A', selector: 'x-a', modulePath: '/a.ts' }) as unknown as ComponentOrDirectiveMetadata;

  it('names the two classes and their files', () => {
    expect(describeSelectorConflict(metadataOf('component'), { className: 'B', ownerFile: '/b.ts' })).toBe('Selector "x-a" of component "A" - /a.ts is already used by component "B" - /b.ts. Custom element names must be unique.');
    expect(describeSelectorConflict(metadataOf('directive'), { className: 'B', ownerFile: '/b.ts' })).toBe('Selector "x-a" of directive "A" - /a.ts is already used by directive "B" - /b.ts. Directive selectors must be unique.');
  });
});

describe('getOwnerType', () => {
  it('references the class through its module without the TypeScript extension, with its type parameters when asked', () => {
    const list = { className: 'List', modulePath: 'C:\\src\\list.directive.ts', typeParameters: [{ name: 'Item', hasDefault: false }, { name: 'Key', hasDefault: true }] };

    expect(getOwnerType(list, false)).toBe('import(\'C:/src/list.directive\').List');
    expect(getOwnerType(list, true)).toBe('import(\'C:/src/list.directive\').List<Item, Key>');
    expect(getOwnerType({ className: 'Card', modulePath: '/lib/card.d.ts' }, true)).toBe('import(\'/lib/card\').Card');
  });

  it('escapes a module whose path holds a quote', () => {
    expect(getOwnerType({ className: 'Card', modulePath: '/home/o\'brien/card.ts' }, false)).toBe('import(\'/home/o\\\'brien/card\').Card');
  });

  it('writes the type the extraction gives the accessors of the class', async () => {
    const sourceFile = createSourceFile('/src/list.directive.ts', '@Directive({ selector: \'list\' })\nexport class List<Item> {\n  @Property() accessor items!: InputSignal<Item[]>;\n}', ScriptTarget.Latest, true);
    const metadata = (await extractDirectivesMetadataFromSourceFile(sourceFile))!.get('List')!;

    expect(metadata.modulePath).toBe('/src/list.directive.ts');
    expect(metadata.properties.get('items')!.type).toBe(`ReturnType<${getOwnerType(metadata, true)}['items']>`);
  });
});

describe('the name a module exports a class with', () => {
  it.each([
    ['export default class List {', '', 'default'],
    ['class List {', 'export default List;', 'default'],
    ['class List {', 'export { List as UiList };', 'UiList'],
    ['class List {', 'export { List };', undefined],
    ['export class List {', 'export default List;', undefined],
    ['class List {', 'export default { List };', undefined],
    ['class List {', '', undefined]
  ])('is kept when it is not the one of the class, whose type is referenced by it: %s … %s', async (declaration, statement, exportName) => {
    const body = `${declaration}\n  @Property() accessor items!: InputSignal<string>;\n  @Event() accessor closed!: Output<string>;\n}\n${statement}`;
    const directiveFile = createSourceFile('/src/list.ts', `@Directive({ selector: 'list' })\n${body}`, ScriptTarget.Latest, true);
    const componentFile = createSourceFile('/src/list.ts', `@WebComponent({ selector: 'x-list', templateUrl: './list.html' })\n${body}`, ScriptTarget.Latest, true);
    const directive = (await extractDirectivesMetadataFromSourceFile(directiveFile))!.get('List')!;
    const component = (await extractComponentsMetadataFromSourceFile(componentFile))!.get('List')!;
    const owner = `import('/src/list').${exportName ?? 'List'}`;

    for (const metadata of [directive, component]) {
      expect(metadata.className).toBe('List');
      expect(metadata.exportName).toBe(exportName);
      expect(metadata.properties.get('items')!.type).toBe(`ReturnType<${owner}['items']>`);
      expect(metadata.events.get('closed')!.type).toContain(`${owner}['closed']`);
      expect(getOwnerType(metadata, true)).toBe(owner);
    }
  });
});

describe('findReflectedInputs', () => {
  it('warns about the inputs bound by the name of an attribute every element reflects, by their name or by their alias, on it', () => {
    const sourceFile = sourceFileOf(component([
      '  @Property(\'\') public accessor title!: InputSignal<string>;',
      '  @Property.required({ alias: \'tabIndex\' }) public accessor order!: InputSignal<number>;',
      '  @Model(\'\', { alias: \'aria-label\' }) public accessor label!: ModelSignal<string>;',
      '  @Property(false) public accessor ariaExpanded!: InputSignal<boolean>;',
      '  @Property(\'\', { alias: \'heading\' }) public accessor id!: InputSignal<string>;',
      '  @Property(\'\', { transform: String }) public accessor kind!: InputSignal<string>;',
      '  @Event() public accessor hidden!: Output<void>;',
      '  public readonly lang = \'it\';',
      '  public [\'dir\'] = \'ltr\';',
      '  public method(): void { }'
    ].join('\n')));
    const warnings = findReflectedInputs(sourceFile);

    expect(warnings.map(({ message }) => message)).toEqual([
      'The input "title" of MyEl has the name of an attribute every element reflects: title="…" on its element sets the input, so the native attribute is written with attr.title="…"',
      'The input "tabIndex" of MyEl has the name of an attribute every element reflects: tabIndex="…" on its element sets the input, so the native attribute is written with attr.tabindex="…"',
      'The input "aria-label" of MyEl has the name of an attribute every element reflects: aria-label="…" on its element sets the input, so the native attribute is written with attr.aria-label="…"',
      'The input "ariaExpanded" of MyEl has the name of an attribute every element reflects: ariaExpanded="…" on its element sets the input, so the native attribute is written with attr.aria-expanded="…"'
    ]);
    expect(warnings.map(({ span }) => sourceFile.text.slice(span.start, span.end))).toEqual(['title', '\'tabIndex\'', '\'aria-label\'', 'ariaExpanded']);
  });

  it('finds nothing in a file without components', () => {
    expect(findReflectedInputs(sourceFileOf('class Plain { @Property(\'\') public accessor title!: InputSignal<string>; }'))).toEqual([]);
  });
});
