import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CompilerOptions, createSourceFile, ExpressionStatement, forEachChild, isClassDeclaration, ModuleKind, ModuleResolutionKind, ScriptTarget } from 'typescript';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model';
import { createRegistry } from '../../extension/utils/create-registry/create-registry.utils';
import type { ComponentMembers } from '../../types/component-members.type';
import type { ClassDeclarationWithName } from '../../types/typescript-decorator-nodes/class-declaration-with-name.type';
import { clearComponentMembersCache, extractComponentMembers, getElementShadowingMembers, isModuleSignal, isReactiveExport, readsModuleSignal } from './extract-component-members.utils';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    readFileSync: vi.fn(actual.readFileSync)
  };
});

/**
 * Source of an import declaration binding `signal`/`computed` from the signals module.
 */
const SIGNALS_IMPORT = 'import { signal, computed } from \'@xaendar/reactivity\';\n';

/**
 * The extensions of a project whose `@xaendar/http` declares its signals.
 */
const HTTP_REGISTRY = createRegistry([{ name: 'http', apiVersion: 1, signalModules: [{ module: '@xaendar/http', functions: ['httpResource'], types: ['HttpResource'] }] }]);

/**
 * Source of a `.d.ts` file declaring a `Base` class with a signal-typed and a plain member.
 */
const BASE_DTS = 'import { Signal } from \'@xaendar/reactivity\';\nexport declare class Base { x: Signal<number>; y: string; }\n';

/**
 * Temporary directory holding the fixture files written by {@link extract}, created once for the whole suite.
 */
let root: string;

/**
 * Incrementing id used to give each {@link extract} call its own fixture sub-directory.
 */
let counter = 0;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-signals-'));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
  clearComponentMembersCache();
  vi.mocked(readFileSync).mockClear();
});

/**
 * Writes `content` to `file`, creating its parent directory if missing.
 *
 * @param file - Absolute path of the file to write.
 * @param content - The file content.
 */
const write = (file: string, content: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

/**
 * Converts a path to posix form, replacing backslashes with slashes.
 *
 * @param path - The path to convert.
 * @returns The path in posix format.
 */
const posix = (path: string): string => path.replace(/\\/g, '/');

/**
 * Runs the extraction over `source` placed in a fresh directory, letting `prepare`
 * add sibling files (base classes, node_modules packages, ...) to that directory.
 *
 * @param source - The TypeScript source declaring a `Cmp` class, extraction is run against it.
 * @param prepare - Callback adding sibling fixture files to the fresh directory.
 * @param compilerOptions - Optional factory of the compiler options to resolve modules with.
 * @returns The extracted component members and dependencies, plus the fixture directory used.
 */
const extract = (source: string, prepare: (dir: string) => void = () => undefined, compilerOptions?: (dir: string) => CompilerOptions, registry?: ExtensionRegistry): ComponentMembers & { dir: string } => {
  const dir = posix(join(root, `case-${counter++}`));
  mkdirSync(dir, { recursive: true });
  prepare(dir);

  const sourceFile = createSourceFile(`${dir}/main.ts`, source.replaceAll('$DIR', dir), ScriptTarget.Latest, true);
  let klass!: ClassDeclarationWithName;
  forEachChild(sourceFile, node => {
    if (isClassDeclaration(node) && node.name?.text === 'Cmp') {
      klass = node as ClassDeclarationWithName;
    }
  });

  return { ...extractComponentMembers(sourceFile, klass, compilerOptions?.(dir), registry), dir };
};

/**
 * Shorthand for {@link extract} when only the extracted member names are asserted on.
 *
 * @param source - The TypeScript source declaring a `Cmp` class, extraction is run against it.
 * @param prepare - Callback adding sibling fixture files to the fresh directory.
 * @returns The extracted signal member names.
 */
const setup = (source: string, prepare?: (dir: string) => void, registry?: ExtensionRegistry): readonly string[] => extract(source, prepare, undefined, registry).reactiveMembers;

describe('extractComponentMembers', () => {
  describe('own members', () => {
    it('detects members initialised through signal functions and typed as signals', () => {
      const members = setup(`
        ${SIGNALS_IMPORT}
        import { Aliased, InputSignal } from '@xaendar/core';
        import * as core from '@xaendar/core';
        import * as s from '@xaendar/reactivity';
        class Cmp {
          a = signal(0);
          b = computed(() => 1);
          c = s.signal(1);
          d = other();
          e = a.b.c();
          f = 5;
          g!: InputSignal<boolean>;
          h!: core.InputSignal<number>;
          n!: import('@xaendar/core').InputSignal<number>;
          t!: Aliased<InputSignal<number>, 'tee'>;
          o!: import('./other').Signal<number>;
          p!: typeof import('@xaendar/reactivity');
          q!: import('@xaendar/reactivity');
          r!: import(1).Signal<number>;
          s!: import(other).Signal<number>;
          i!: Other<string>;
          j!: a.b.C;
          k!: string;
          l;
          ['m'] = signal(1);
          method() {}
        }
      `);

      expect(members).toEqual(['a', 'b', 'c', 'g', 'h', 'n', 't']);
    });

    it('detects members typed as signals whatever initialises them', () => {
      const members = setup(`
        import { Signal, signal } from '@xaendar/reactivity';
        class Cmp {
          a: Signal<string> = createLog();
          b: Signal<number> = store.count;
          c: Other = signal(0);
          d: Other = createLog();
        }
      `);

      expect(members).toEqual(['a', 'b', 'c']);
    });

    it('detects the signals an import type of a declaration file names', () => {
      const members = setup(`
        import { computed, effect, signal, Signal } from '@xaendar/reactivity';
        class Cmp {
          a = signal(0);
          b = computed(() => 1);
          c!: Signal<string>;
          d!: import('@xaendar/reactivity').ReadonlySignal<number>;
          e = effect(() => {});
        }
      `);

      expect(members).toEqual(['a', 'b', 'c', 'd']);
    });

    it('detects the signals made from other sources, not what watch() returns', () => {
      const members = setup(`
        import { debounced, fromAsyncIterable, fromEvent, fromExternal, fromObservable, signal, throttled, watch } from '@xaendar/reactivity';
        class Cmp {
          a = signal('');
          b = debounced(this.a, 300);
          c = throttled(this.a, 300);
          d = fromExternal(subscribe, read);
          e = fromEvent(() => window, 'resize');
          f = fromObservable(messages$);
          g = fromAsyncIterable(() => prices());
          h = watch(this.a, () => {});
        }
      `);

      expect(members).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    });

    it('ignores the exports of the modules of the signals that are neither signal functions nor signal types', () => {
      const members = setup(`
        import { QueryOptions, InputSignal as Input } from '@xaendar/core';
        import * as core from '@xaendar/core';
        import * as s from '@xaendar/reactivity';
        import { effect, untracked, EffectOptions, signal as createSignal } from '@xaendar/reactivity';
        class Cmp {
          a = effect(() => {});
          b = untracked(() => 1);
          c!: EffectOptions;
          d!: QueryOptions;
          e = s.effect(() => {});
          f!: s.EffectOptions;
          g!: import('@xaendar/reactivity').EffectOptions;
          h!: import('@xaendar/reactivity').ns.Signal<number>;
          i = createSignal(0);
          j!: Input<number>;
          k!: core.QuerySignal<HTMLElement>;
          l!: import('@xaendar/reactivity').Computed<number>;
          m!: s.ReadonlySignal<number>;
          n!: s.WritableComputed<number>;
          o!: core.ModelSignal<string | null>;
          p = s.resource(() => 1, () => 1, { owner: this });
          q!: s.Resource<number>;
          r!: s.ReadonlyResource<number>;
          t!: s.ResourceStatus;
          u = s.writableComputed(() => 1);
        }
      `);

      expect(members).toEqual(['i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 'u']);
    });

    it('reads what an extension declares as signals of another package, not its other exports', () => {
      const source = `
        import { httpResource as fetchResource, HttpClient, type HttpResource } from '@xaendar/http';
        import * as http from '@xaendar/http';
        import { signal } from '@xaendar/reactivity';
        class Cmp {
          a = fetchResource(() => 'api/a', { owner: this });
          b = http.httpResource(() => 'api/b', { owner: this });
          c = new HttpClient();
          d = http.provideHttp();
          e!: HttpResource<string>;
          f!: import('@xaendar/http').HttpResource<string>;
          g = signal(0);
        }
      `;

      expect(setup(source, undefined, HTTP_REGISTRY)).toEqual(['a', 'b', 'e', 'f', 'g']);
      expect(setup(source)).toEqual(['g']);
    });

    it('ignores side-effect and default imports of the signals module', () => {
      const members = setup(`
        import '@xaendar/reactivity';
        import defaultImport from '@xaendar/reactivity';
        import { other } from 'somewhere-else';
        class Cmp { a = other(); }
      `);

      expect(members).toEqual([]);
    });
  });

  describe('members initialised with module-level signals', () => {
    const STORE = `${SIGNALS_IMPORT}import { Signal } from '@xaendar/reactivity';
      export const count = signal(0);
      export const double = computed(() => count() * 2);
      export const typed: Signal<number> = make();
      export const untyped = 5;
      export const declared: number;
      export let uninitialised;
      export const aliased = count;
      const hidden = signal(0);
      export { hidden as renamed };
      export let a = b, b = a;
    `;
    const withStore = (source: string, files: Record<string, string> = {}) => setup(source, dir => {
      write(join(dir, 'store.ts'), STORE);
      Object.entries(files).forEach(([file, content]) => write(join(dir, file), content));
    });

    it('detects members initialised with an imported signal, without annotation', () => {
      expect(withStore(`
        import { count, double, typed, untyped, declared, uninitialised, aliased, renamed, missing, a } from './store';
        import { count as other } from './store';
        class Cmp {
          count = count;
          double = double;
          typed = typed;
          untyped = untyped;
          declared = declared;
          uninitialised = uninitialised;
          aliased = aliased;
          renamed = renamed;
          missing = missing;
          a = a;
          other = other;
          literal = 'x';
        }
      `)).toEqual(['count', 'double', 'typed', 'aliased', 'renamed', 'other']);
    });

    it('detects members initialised with a signal of a namespace import, or of a re-exporting barrel', () => {
      expect(withStore(`
        import * as store from './store';
        import { count } from './barrel';
        class Cmp {
          a = store.count;
          b = store.untyped;
          c = unknown.count;
          d = count;
        }
      `, { 'barrel.ts': 'export * from \'./store\';' })).toEqual(['a', 'd']);
    });

    it('detects members initialised with a signal declared in the same file', () => {
      expect(setup(`
        ${SIGNALS_IMPORT}
        import * as s from '@xaendar/reactivity';
        const local = signal(0);
        const viaNamespace = s.signal(0);
        const plain = other();
        const typed: s.Signal<number> = make();
        const notSignalType: Other = make();
        const notReference: Array<number> = [];
        class Cmp {
          local = local;
          viaNamespace = viaNamespace;
          plain = plain;
          typed = typed;
          notSignalType = notSignalType;
          notReference = notReference;
        }
      `)).toEqual(['local', 'viaNamespace', 'typed']);
    });

    it('reports the files read to resolve the signals', () => {
      const { reactiveMembers: members, dependencies, dir } = extract('import { count } from \'./store\';\nclass Cmp { count = count; }', dir => write(join(dir, 'store.ts'), STORE));

      expect(members).toEqual(['count']);
      expect(dependencies).toEqual([`${dir}/store.ts`]);
    });
  });

  describe('inheritance', () => {
    it('returns nothing inherited for classes without heritage, with implements only or with an unsupported base expression', () => {
      expect(setup(`${SIGNALS_IMPORT} class Cmp { a = signal(1); }`)).toEqual(['a']);
      expect(setup('class Cmp implements Foo {}')).toEqual([]);
      expect(setup('class Cmp extends mixin(Foo) {}')).toEqual([]);
      expect(setup('class Cmp extends a.b.Base {}')).toEqual([]);
    });

    it('resolves the class a mixin returns, and the one it is given, through the files declaring them', () => {
      const { reactiveMembers: members, shadowingMembers, dependencies, dir } = extract('import { Openable } from \'./openable\';\nimport { Base } from \'./base\';\nclass Cmp extends Openable(Base) {}', dir => {
        write(join(dir, 'base.d.ts'), BASE_DTS);
        write(join(dir, 'openable.ts'), `${SIGNALS_IMPORT}export function Openable(base) { return class extends base { opened = signal(false); open() { this.opened(); } close() {} }; }`);
      });

      expect(members).toEqual(['x', 'opened', 'open']);
      expect(shadowingMembers).toEqual(expect.arrayContaining(['open', 'close']));
      expect(dependencies).toEqual([`${dir}/openable.ts`, `${dir}/base.d.ts`]);
    });

    it('resolves base classes declared in the same file', () => {
      expect(setup(`${SIGNALS_IMPORT}class Base { b = signal(1); }\nclass Cmp extends Base { own = signal(1); }`)).toEqual(['b', 'own']);
      expect(setup(`${SIGNALS_IMPORT}import { Base } from './base';\nclass Middle extends Base { m = signal(1); }\nclass Cmp extends Middle {}`, dir => write(join(dir, 'base.d.ts'), BASE_DTS))).toEqual(['x', 'm']);
    });

    it('ignores base classes that are neither declared nor imported', () => {
      expect(setup('class Cmp extends Base {}')).toEqual([]);
    });

    it('ignores a base class whose import specifier is not a string literal', () => {
      expect(setup('import { Base } from foo;\nclass Cmp extends Base {}')).toEqual([]);
    });

    it('resolves named, renamed, default and namespace imports when looking for the base class', () => {
      const prepare = (dir: string) => {
        write(join(dir, 'base.d.ts'), BASE_DTS);
        write(join(dir, 'default-base.d.ts'), 'import { Signal } from \'@xaendar/reactivity\';\nexport default class Base { d: Signal<number>; }\n');
      };

      expect(setup('import { Other, Base } from \'./base\';\nclass Cmp extends Base {}', prepare)).toEqual(['x']);
      expect(setup('import { Base as Renamed } from \'./base\';\nclass Cmp extends Renamed {}', prepare)).toEqual(['x']);
      expect(setup('import Base from \'./default-base\';\nclass Cmp extends Base {}', prepare)).toEqual(['d']);
      expect(setup('import Base from \'./base\';\nclass Cmp extends Base {}', prepare)).toEqual([]);
      expect(setup('import * as ns from \'./base\';\nclass Cmp extends ns.Base {}', prepare)).toEqual(['x']);
      expect(setup('import * as ns from \'./base\';\nclass Cmp extends other.Base {}', prepare)).toEqual([]);
      expect(setup('import * as ns from \'./base\';\nimport { Other } from \'./base\';\nclass Cmp extends Base {}', prepare)).toEqual([]);
      expect(setup('import \'./base\';\nclass Cmp extends Base {}', prepare)).toEqual([]);
    });

    it('resolves relative and absolute specifiers, including directory index files', () => {
      expect(setup('import { Base } from \'./lib\';\nclass Cmp extends Base {}', dir => write(join(dir, 'lib', 'index.d.ts'), BASE_DTS))).toEqual(['x']);
      expect(setup('import { Base } from \'$DIR/base\';\nclass Cmp extends Base {}', dir => write(join(dir, 'base.d.ts'), BASE_DTS))).toEqual(['x']);
    });

    it('resolves base classes declared in project source files', () => {
      const members = setup('import { Base } from \'./base\';\nclass Cmp extends Base {}', dir => {
        write(join(dir, 'base.ts'), `${SIGNALS_IMPORT}export class Base { s = signal(1); c = computed(() => 1); plain = 1; }`);
      });

      expect(members).toEqual(['s', 'c']);
    });

    it('resolves base classes imported through a TypeScript path alias', () => {
      const members = extract('import { Base } from \'@lib/base\';\nclass Cmp extends Base {}', dir => write(join(dir, 'lib', 'base.d.ts'), BASE_DTS), dir => ({
        module: ModuleKind.ESNext,
        moduleResolution: ModuleResolutionKind.Bundler,
        paths: { '@lib/*': [`${dir}/lib/*`] }
      })).reactiveMembers;

      expect(members).toEqual(['x']);
    });

    it('collects members along the whole inheritance chain, own members last', () => {
      const members = setup(`${SIGNALS_IMPORT}import { A } from './a';\nclass Cmp extends A { own = signal(1); }`, dir => {
        write(join(dir, 'a.d.ts'), 'import { Signal } from \'@xaendar/reactivity\';\nimport { B } from \'./b\';\nexport declare class A extends B { a: Signal<number>; }');
        write(join(dir, 'b.d.ts'), 'import { Signal } from \'@xaendar/reactivity\';\nexport declare class B { b: Signal<number>; }');
      });

      expect(members).toEqual(['b', 'a', 'own']);
    });

    it('lists a member declared again once, as a signal member only if the class declaring it again makes it one', () => {
      const prepare = (dir: string) => write(join(dir, 'base.ts'), 'import { InputSignal } from \'@xaendar/core\';\nimport { signal } from \'@xaendar/reactivity\';\nexport class Base { accessor step: InputSignal<number>; a = signal(1); b = signal(1); plain = 1; }');

      expect(setup('import { InputSignal } from \'@xaendar/core\';\nimport { Base } from \'./base\';\nclass Cmp extends Base { accessor step: InputSignal<number>; }', prepare)).toEqual(['a', 'b', 'step']);
      expect(setup(`${SIGNALS_IMPORT}import { Base } from './base';\nclass Cmp extends Base { a = 1; plain = signal(1); }`, prepare)).toEqual(['step', 'b', 'plain']);
      expect(setup(`${SIGNALS_IMPORT}class Cmp { a = signal(1); a = signal(2); }`)).toEqual(['a']);
    });

    it('stops on circular inheritance', () => {
      const members = setup('import { A } from \'./a\';\nclass Cmp extends A {}', dir => {
        write(join(dir, 'a.d.ts'), 'import { Signal } from \'@xaendar/reactivity\';\nimport { B } from \'./b\';\nexport declare class A extends B { a: Signal<number>; }');
        write(join(dir, 'b.d.ts'), 'import { Signal } from \'@xaendar/reactivity\';\nimport { A } from \'./a\';\nexport declare class B extends A { b: Signal<number>; }');
      });

      expect(members).toEqual(['b', 'a']);
    });

    it('skips base classes that cannot be resolved, read or found', () => {
      expect(setup('import { Base } from \'./missing\';\nclass Cmp extends Base {}')).toEqual([]);
      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base {}', dir => mkdirSync(join(dir, 'base.d.ts')))).toEqual([]);
      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base {}', dir => write(join(dir, 'base.d.ts'), 'export declare class Other {}'))).toEqual([]);

      vi.mocked(readFileSync).mockImplementationOnce(() => {
        throw new Error('EACCES');
      });
      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base {}', dir => write(join(dir, 'base.d.ts'), BASE_DTS))).toEqual([]);
    });
  });

  describe('shadowing members', () => {
    it('lists the instance members named like a global identifier along the whole chain, once each', () => {
      const { shadowingMembers } = extract(`
        import { Base } from './base';
        class Cmp extends Base {
          name = 'cmp';
          status(): string { return ''; }
          get length(): number { return 0; }
          static Math = 1;
          count = 0;
        }
      `, dir => write(join(dir, 'base.d.ts'), 'export declare class Base { name: string; top: number; other: string; }\n'));

      expect(shadowingMembers.slice(-4)).toEqual(['name', 'top', 'status', 'length']);
    });

    it('lists the parameter properties of a constructor, of the class and of its ancestors, which declare members as fields do', () => {
      const { shadowingMembers } = extract(`
        import { Base } from './base';
        class Cmp extends Base {
          constructor(public name = 'x', private readonly status = 1, other = 2, { top }: any = {}) { super(); }
        }
      `, dir => write(join(dir, 'base.ts'), 'export class Base { constructor(protected length = 0) { } }\n'));

      expect(shadowingMembers.slice(-3)).toEqual(['length', 'name', 'status']);
      expect(shadowingMembers).not.toContain('other');
      expect(shadowingMembers).not.toContain('top');
    });

    it('lists first the members inherited from the native class and from Object.prototype named like a global identifier', () => {
      const { shadowingMembers } = extract('class Cmp extends CustomElement { count = 0; }');

      expect(shadowingMembers).toEqual(expect.arrayContaining(['focus', 'blur', 'scrollTo', 'dispatchEvent', 'onclick', 'toString', 'hasOwnProperty']));
      expect(shadowingMembers).not.toContain('name');
      expect(shadowingMembers).not.toContain('count');
      // What a component declaring none has is what every other one has too
      expect(getElementShadowingMembers()).toEqual(new Set(shadowingMembers));
    });

    it('lists the members of the native class a customized built-in element extends', () => {
      const { shadowingMembers } = extract('import { customElementOf } from \'@xaendar/core\';\nclass Cmp extends customElementOf(HTMLButtonElement) { }');

      expect(shadowingMembers).toEqual(expect.arrayContaining(['name', 'focus', 'toString']));
    });

    it('lists the signal members named like a global identifier too, which are reactive members as well', () => {
      const { reactiveMembers, shadowingMembers } = extract(`${SIGNALS_IMPORT}class Cmp { name = signal(''); count = signal(0); }`);

      expect(reactiveMembers).toEqual(['name', 'count']);
      expect(shadowingMembers).toContain('name');
      expect(shadowingMembers).not.toContain('count');
    });
  });

  describe('parameter properties', () => {
    it('reads a parameter property initialised through a signal function or typed as a signal as a signal member', () => {
      expect(setup(`
        ${SIGNALS_IMPORT}
        import { Signal } from '@xaendar/reactivity';
        class Cmp {
          constructor(public count = signal(0), readonly label: Signal<string> = createLabel(), plain = signal(1), private other = 1) { }
        }
      `)).toEqual(['count', 'label']);
    });

    it('lets a parameter property override an inherited signal member or reactive method', () => {
      const prepare = (dir: string) => write(join(dir, 'base.ts'), `${SIGNALS_IMPORT}export class Base { count = signal(0); label() { return this.count(); } }`);

      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base { constructor(public label = \'\') { super(); } }', prepare)).toEqual(['count']);
      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base { constructor(public count = 0) { super(); } }', prepare)).toEqual([]);
    });
  });

  describe('reactive methods', () => {
    it('detects methods and getters reading a signal field, a module signal or another reactive member', () => {
      const members = setup(`
        ${SIGNALS_IMPORT}
        import { other } from './other';
        const level = signal(0);
        class Cmp {
          count = signal(0);
          viaMethod() { return this.label() + '!'; }
          label() { return \`\${this.count()} items\`; }
          get total() { return this.items().length * this.count(); }
          viaGetter() { return [1].map(() => this.total); }
          fromModule() { return level(); }
          items() { return [1, 2]; }
          writes() { this.count.set(1); }
          passes() { return this.count; }
          helper() { return other(); }
          getterCalled() { return this.total(); }
          methodAccessed() { return this.label; }
          declared(): number;
          ['computedName']() { return this.count(); }
          arrow = () => this.count();
        }
      `);

      expect(members).toEqual(['count', 'viaMethod', 'label', 'total', 'viaGetter', 'fromModule']);
    });

    it('stops on methods calling each other', () => {
      const members = setup(`
        ${SIGNALS_IMPORT}
        class Cmp {
          count = signal(0);
          a() { return this.b(); }
          b() { return this.a(); }
          c() { return this.d(); }
          d() { return this.c() + this.count(); }
        }
      `);

      expect(members).toEqual(['count', 'c', 'd']);
    });

    it('walks the inheritance chain, a member declared again overriding the inherited one', () => {
      const prepare = (dir: string) => write(join(dir, 'base.ts'), `${SIGNALS_IMPORT}export class Base { count = signal(0); label() { return this.count(); } plain() { return 1; } other() { return this.count(); } }`);

      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base { own() { return this.label(); } other() { return 1; } }', prepare)).toEqual(['count', 'label', 'own']);
      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base { label = 1; plain() { return this.count(); } }', prepare)).toEqual(['count', 'other', 'plain']);
      expect(setup('import { Base } from \'./base\';\nclass Cmp extends Base { count() { return 1; } }', prepare)).toEqual([]);
    });
  });

  describe('re-exports', () => {
    const extendsBaseFrom = (specifier: string, files: Record<string, string>) => setup(`import { Base } from '${specifier}';\nclass Cmp extends Base {}`, dir => {
      Object.entries(files).forEach(([file, content]) => write(join(dir, file), content));
    });

    it('follows named re-exports, renamed or not', () => {
      expect(extendsBaseFrom('./barrel', { 'barrel.d.ts': 'export { Base } from \'./base\';', 'base.d.ts': BASE_DTS })).toEqual(['x']);
      expect(extendsBaseFrom('./barrel', { 'barrel.d.ts': 'export { Inner as Base } from \'./inner\';', 'inner.d.ts': BASE_DTS.replace('class Base', 'class Inner') })).toEqual(['x']);
      expect(extendsBaseFrom('./barrel', { 'barrel.d.ts': 'export { Other } from \'./base\';', 'base.d.ts': BASE_DTS })).toEqual([]);
    });

    it('follows local exports of declared or imported classes', () => {
      expect(extendsBaseFrom('./barrel', { 'barrel.d.ts': 'import { Inner } from \'./inner\';\nexport { Inner as Base };', 'inner.d.ts': BASE_DTS.replace('class Base', 'class Inner') })).toEqual(['x']);
      expect(extendsBaseFrom('./barrel', { 'barrel.d.ts': 'import { Signal } from \'@xaendar/reactivity\';\ndeclare class Inner { i: Signal<number>; }\nexport { Inner as Base };' })).toEqual(['i']);
    });

    it('follows wildcard re-exports until the class is found', () => {
      expect(extendsBaseFrom('./barrel', {
        'barrel.d.ts': 'export * from \'./unrelated\';\nexport * as ns from \'./base\';\nexport * from \'./nested\';',
        'unrelated.d.ts': 'export declare class Unrelated {}',
        'nested.d.ts': 'export * from \'./base\';',
        'base.d.ts': BASE_DTS
      })).toEqual(['x']);
      expect(extendsBaseFrom('./barrel', { 'barrel.d.ts': 'export * from \'./unrelated\';', 'unrelated.d.ts': 'export declare class Unrelated {}' })).toEqual([]);
    });

    it('stops on circular re-exports', () => {
      expect(extendsBaseFrom('./a', { 'a.d.ts': 'export * from \'./b\';', 'b.d.ts': 'export * from \'./a\';' })).toEqual([]);
    });

    it('resolves default exports, which wildcard re-exports never forward', () => {
      const extendsDefault = (files: Record<string, string>) => setup('import Base from \'./barrel\';\nclass Cmp extends Base {}', dir => {
        Object.entries(files).forEach(([file, content]) => write(join(dir, file), content));
      });
      const inner = 'import { Signal } from \'@xaendar/reactivity\';\nexport declare class Inner { i: Signal<number>; }\nexport default Inner;';

      expect(extendsDefault({ 'barrel.d.ts': 'export { default } from \'./inner\';', 'inner.d.ts': inner })).toEqual(['i']);
      expect(extendsDefault({ 'barrel.d.ts': 'export * from \'./inner\';', 'inner.d.ts': inner })).toEqual([]);
      expect(extendsDefault({ 'barrel.d.ts': 'declare const value: unknown;\nexport default value.x;' })).toEqual([]);
      expect(extendsDefault({ 'barrel.d.ts': 'declare class Inner {}\nexport = Inner;' })).toEqual([]);
    });
  });

  describe('dependencies and cache', () => {
    it('reports every file read to resolve the inheritance chain, except the component file', () => {
      const { reactiveMembers: members, dependencies, dir } = extract(`${SIGNALS_IMPORT}import { Base } from './barrel';\nclass Cmp extends Base {}`, dir => {
        write(join(dir, 'barrel.d.ts'), 'export * from \'./base\';');
        write(join(dir, 'base.d.ts'), BASE_DTS);
      });

      expect(members).toEqual(['x']);
      expect(dependencies).toEqual([`${dir}/barrel.d.ts`, `${dir}/base.d.ts`]);
      expect(extract('class Cmp {}').dependencies).toEqual([]);
    });

    it('parses an unchanged file only once, reparsing it when it changes or the cache is cleared', () => {
      const dir = posix(join(root, `case-${counter++}`));
      const basePath = `${dir}/base.d.ts`;
      write(basePath, BASE_DTS);
      const sourceFile = createSourceFile(`${dir}/main.ts`, 'import { Base } from \'./base\';\nclass Cmp extends Base {}', ScriptTarget.Latest, true);
      const klass = sourceFile.statements[1] as unknown as ClassDeclarationWithName;
      const baseReads = () => vi.mocked(readFileSync).mock.calls.filter(([path]) => path === basePath).length;

      expect(extractComponentMembers(sourceFile, klass).reactiveMembers).toEqual(['x']);
      expect(extractComponentMembers(sourceFile, klass).reactiveMembers).toEqual(['x']);
      expect(baseReads()).toBe(1);

      write(basePath, BASE_DTS.replace('y: string', 'y: Signal<string>'));
      utimesSync(basePath, new Date(), new Date(Date.now() + 10_000));
      expect(extractComponentMembers(sourceFile, klass).reactiveMembers).toEqual(['x', 'y']);
      expect(baseReads()).toBe(2);

      clearComponentMembersCache();
      expect(extractComponentMembers(sourceFile, klass).reactiveMembers).toEqual(['x', 'y']);
      expect(baseReads()).toBe(3);
    });
  });

  describe('package resolution', () => {
    const pkg = (name: string, packageJson: unknown, files: Record<string, string> = { 'index.d.ts': BASE_DTS }) => (dir: string) => {
      const packageDir = join(dir, 'node_modules', name);
      write(join(packageDir, 'package.json'), JSON.stringify(packageJson));
      Object.entries(files).forEach(([file, content]) => write(join(packageDir, file), content));
    };
    const extend = (name: string, prepare: (dir: string) => void) => setup(`import { Base } from '${name}';\nclass Cmp extends Base {}`, prepare);

    it('uses the "types" and "typings" fields', () => {
      expect(extend('pkg-types', pkg('pkg-types', { types: 'lib/types.d.ts' }, { 'lib/types.d.ts': BASE_DTS }))).toEqual(['x']);
      expect(extend('pkg-typings', pkg('pkg-typings', { typings: 'lib/types.d.ts' }, { 'lib/types.d.ts': BASE_DTS }))).toEqual(['x']);
    });

    it('uses the "exports" field in its different shapes', () => {
      const file = { 'lib/types.d.ts': BASE_DTS };

      expect(extend('pkg-a', pkg('pkg-a', { exports: { types: './lib/types.d.ts' } }, file))).toEqual(['x']);
      expect(extend('pkg-b', pkg('pkg-b', { exports: { '.': { types: './lib/types.d.ts' } } }, file))).toEqual(['x']);
      expect(extend('pkg-c', pkg('pkg-c', { exports: { '.': { import: { types: './lib/types.d.ts' } } } }, file))).toEqual(['x']);
    });

    it('falls back to index.d.ts when the manifest declares neither types nor exports', () => {
      expect(extend('pkg-e', pkg('pkg-e', {}))).toEqual(['x']);
    });

    it('resolves nothing when the package or its types are unavailable', () => {
      expect(extend('pkg-not-installed', () => undefined)).toEqual([]);
      expect(extend('pkg-empty', pkg('pkg-empty', {}, {}))).toEqual([]);
    });

    it('resolves base classes re-exported through a package barrel, as `@xaendar/core` does', () => {
      const members = extend('pkg-barrel', pkg('pkg-barrel', { types: 'public-api.d.ts' }, {
        'public-api.d.ts': 'export * from \'./directives\';',
        'directives/index.d.ts': 'export * from \'./base\';',
        'directives/base.d.ts': BASE_DTS
      }));

      expect(members).toEqual(['x']);
    });
  });
});

describe('isModuleSignal', () => {
  const lastExpression = (source: string) => {
    const sourceFile = createSourceFile('/src/a.ts', source, ScriptTarget.Latest, true);
    const statement = sourceFile.statements.at(-1) as ExpressionStatement;
    return { sourceFile, expression: statement.expression };
  };

  it('tells a signal declared at the level of a module from any other name', () => {
    const signalRead = lastExpression(`${SIGNALS_IMPORT}const count = signal(0);\ncount;`);
    const valueRead = lastExpression('const count = 0;\ncount;');

    expect(isModuleSignal(signalRead.expression, signalRead.sourceFile)).toBe(true);
    expect(isModuleSignal(valueRead.expression, valueRead.sourceFile)).toBe(false);
  });
});

describe('readsModuleSignal', () => {
  const reads = (source: string) => {
    const sourceFile = createSourceFile('/src/a.ts', `${SIGNALS_IMPORT}const count = signal(0);\nfunction total() { return count() * 2; }\nfunction plain() { return 1; }\nfunction typed(): number;\n${source}`, ScriptTarget.Latest, true);
    return readsModuleSignal(sourceFile.statements.at(-1)!, sourceFile);
  };

  it.each([
    ['a signal', 'count();'],
    ['a function reading a signal', 'total();'],
    ['a nested call', 'plain(total());'],
    ['a call followed by one reading no signal', '[total(), plain()];']
  ])('finds %s', (_case, source) => {
    expect(reads(source)).toBe(true);
  });

  it.each([
    ['a function reading no signal', 'plain();'],
    ['a function without a body', 'typed();'],
    ['a name it cannot resolve', 'missing();'],
    ['no call', '1 + 2;']
  ])('finds nothing in %s', (_case, source) => {
    expect(reads(source)).toBe(false);
  });
});

describe('isReactiveExport', () => {
  /**
   * Writes the files of a module in a sub-directory of its own and tells whether its export is reactive.
   */
  const check = (files: Record<string, string>, exportName: string, entry = 'store.ts'): boolean => {
    const dir = join(root, `exports-${counter++}`);
    for (const [name, content] of Object.entries(files)) {
      write(join(dir, name), content);
    }

    return isReactiveExport(join(dir, entry), exportName);
  };

  it('is true for a module signal of a package an extension declares, with that extension', () => {
    const file = join(root, 'http-store.ts');
    write(file, 'import { httpResource } from \'@xaendar/http\';\nexport const user = httpResource(() => \'api/user\');');

    expect(isReactiveExport(file, 'user', undefined, HTTP_REGISTRY)).toBe(true);
    expect(isReactiveExport(file, 'user')).toBe(false);
  });

  it.each([
    ['initialised through a signal function', `${SIGNALS_IMPORT}export const count = signal(0);`],
    ['typed as a signal', 'import { Signal } from \'@xaendar/reactivity\';\nexport declare const count: Signal<number>;'],
    ['typed as a signal through an import type, as declaration files write it', 'export declare const count: import(\'@xaendar/reactivity\').Signal<number>;'],
    ['initialised with another module signal', `${SIGNALS_IMPORT}const total = signal(0);\nexport const count = total;`],
    ['exported as default', `${SIGNALS_IMPORT}const count = signal(0);\nexport default count;`]
  ])('is true for a module signal %s', (_description, source) => {
    expect(check({ 'store.ts': source }, source.includes('export default') ? 'default' : 'count')).toBe(true);
  });

  it('follows the re-exports to the module declaring the signal', () => {
    expect(check({ 'store.ts': 'export { count } from \'./count\';', 'count.ts': `${SIGNALS_IMPORT}export const count = signal(0);` }, 'count')).toBe(true);
  });

  it.each([
    ['a function declaration', `${SIGNALS_IMPORT}const count = signal(0);\nexport function double() { return count() * 2; }`],
    ['an arrow function', `${SIGNALS_IMPORT}const count = signal(0);\nexport const double = () => count() * 2;`],
    ['a function expression', `${SIGNALS_IMPORT}const count = signal(0);\nexport const double = function () { return count() * 2; };`]
  ])('is true for %s reading a module signal', (_description, source) => {
    expect(check({ 'store.ts': source }, 'double')).toBe(true);
  });

  it.each([
    ['declared as default', `${SIGNALS_IMPORT}const count = signal(0);\nexport default function () { return count() * 2; }`],
    ['declared, then exported as default', `${SIGNALS_IMPORT}const count = signal(0);\nfunction double() { return count() * 2; }\nexport default double;`]
  ])('is true for a function %s reading a module signal', (_description, source) => {
    expect(check({ 'store.ts': source }, 'default')).toBe(true);
  });

  it.each([
    ['a constant', 'export const limit = 10;'],
    ['a function reading no signal', 'export function format(value: number) { return `${value}`; }'],
    ['an arrow function reading no signal', 'export const format = (value: number) => `${value}`;'],
    ['a function overload without body', 'export declare function format(value: number): string;'],
    ['a variable declared without initializer', 'export let pending: number;'],
    ['an enum', 'export enum Status { Active }'],
    ['an interface', 'export interface Row { id: number }'],
    ['a name the module does not export', 'export const limit = 10;']
  ])('is false for %s', (description, source) => {
    expect(check({ 'store.ts': source }, description.startsWith('a name') ? 'missing' : source.match(/(?:const|let|function|enum|interface) (\w+)/)![1])).toBe(false);
  });

  it('is false for a module that cannot be read', () => {
    expect(isReactiveExport(join(root, 'missing.ts'), 'count')).toBe(false);
  });
});
