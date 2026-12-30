import { transformAsync } from '@babel/core';
import decorators from '@babel/plugin-proposal-decorators';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { _applyDecs2311 } from './apply-decorators.util';

/**
 * The decorators the classes of the specs use, `d(id)` changing what it decorates by adding its id, and `log`, where
 * each one writes what it is given and the functions it adds what they are called with.
 */
const DECORATORS = `
  const log = [];
  const d = id => (value, context) => {
    log.push([id, context.kind, typeof context.name, String(context.name), context.static, context.private, typeof value, Object.keys(context.access ?? {}).sort().join(), context.addInitializer.length]);
    context.metadata[id] = Object.keys(context.metadata).length;
    contexts[id] = context;
    context.addInitializer(function () {
      log.push(['init', id, typeof this === 'function' ? this.name : this?.constructor.name]);
    });
    switch (context.kind) {
      case 'field': return initial => (initial ?? '') + id;
      case 'accessor': return { get() { return value.get.call(this) + id; }, set(given) { value.set.call(this, given + id); }, init(initial) { return initial + 'i' + id; } };
      case 'method': return function (...args) { return value.apply(this, args) + id; };
      case 'getter': return function () { return value.call(this) + id; };
      case 'setter': return function (given) { value.call(this, given + id); };
    }
  };
  const contexts = {};
  const silent = (value, context) => { log.push(['silent', context.kind]); };
  const read = object => { try { return object(); } catch (error) { return error.constructor.name; } };
`;

/**
 * Compiles a module as the CLI does and runs it twice: with the function of Babel, then with the one of core.
 *
 * @param code - The code of the module, which can use {@link DECORATORS}, ending with the value to read.
 * @returns What it logs and gives with each one, as JSON.
 */
async function runBoth(code: string): Promise<[string, string]> {
  const compiled = (await transformAsync(`${DECORATORS}\n${code}`, { babelrc: false, configFile: false, plugins: [[decorators, { version: '2023-11' }]] }))!.code!;
  const name = /function (_applyDecs\w*)\(/.exec(compiled)![1];
  const run = (source: string): string => JSON.stringify(new Function('applyDecs', `${source}\nreturn [log, result];`)(_applyDecs2311));
  const shared = compiled.replace(new RegExp(`(?<!function )\\b${name}\\(this`, 'g'), 'applyDecs(this');
  expect(shared).not.toBe(compiled);
  return [run(compiled), run(shared)];
}

describe('_applyDecs2311()', () => {
  afterEach(() => {
    vi.doUnmock('../dev-mode/dev-mode.util');
    vi.resetModules();
  });

  it.each([
    ['public members', `
      class A {
        @d('f') @d('g') field = 'a'; @d('e') empty; @d('a') @d('b') accessor value = 'v'; @silent accessor plain = 'p'; @silent quiet = 'q';
        @d('m') @d('n') method(x) { return 'm' + x; } @silent same() { return 'same'; } @d('r') get read() { return 'r'; } @d('w') set write(x) { this.written = x; }
        @(() => ({ init: x => x + '!' })) accessor started = 's'; @(() => ({ get() { return 'got'; } })) accessor given = 'g';
      }
      const a = new A(); a.value = 'z'; a.write = 1;
      const result = [a.field, a.empty, a.value, a.plain, a.quiet, a.method(1), a.same(), a.read, a.written, a.started, a.given];`],
    ['static members', `
      class A {
        @d('f') static field = 'a'; @d('a') static accessor value = 'v'; @d('m') static method(x) { return 'm' + x; } @d('r') static get read() { return 'r'; } @d('w') static set write(x) { this.written = x; }
        @d('i') instance = 'i';
      }
      A.value = 'z'; A.write = 1;
      const result = [A.field, A.value, A.method(1), A.read, A.written, new A().instance];`],
    ['private members', `
      class A {
        @d('f') #field = 'a'; @d('a') accessor #value = 'v'; @d('m') #method(x) { return 'm' + x; } @d('r') get #read() { return 'r'; } @d('w') set #write(x) { this.written = x; }
        @d('sf') static #sField = 'sa'; @d('sa') static accessor #sValue = 'sv'; @d('sm') static #sMethod(x) { return 'sm' + x; } @d('sr') static get #sRead() { return 'sr'; } @d('sw') static set #sWrite(x) { this.sWritten = x; }
        all() { this.#write = 1; this.#value = 'z'; this.#field += '+'; return [this.#field, this.#value, this.#method(1), this.#read, this.written]; }
        static all() { this.#sWrite = 1; this.#sValue = 'z'; return [this.#sField, this.#sValue, this.#sMethod(1), this.#sRead, this.sWritten]; }
      }
      const a = new A(), result = [a.all(), A.all()];
      for (const [id, object] of [['f', a], ['a', a], ['m', a], ['r', a], ['w', a], ['sf', A], ['sa', A], ['sm', A], ['sr', A], ['sw', A]]) {
        const { access } = contexts[id];
        for (const target of [object, {}]) {
          result.push([id, access.has(target), read(() => access.set?.(target, 'set')), read(() => { const value = access.get?.(target); return typeof value === 'function' ? value.call(target, 2) : value; })]);
        }
      }
      result.push(a.written, A.sWritten);`],
    ['the access of the public members', `
      class A { @d('f') field = 'a'; @d('a') accessor value = 'v'; @d('m') method() { return 'm'; } @d('r') get read() { return 'r'; } @d('w') set write(x) { this.written = x; } }
      const a = new A(), result = [];
      for (const id of ['f', 'a', 'm', 'r', 'w']) {
        const { access } = contexts[id];
        result.push([id, access.has(a), access.has({}), access.set?.(a, 'set'), typeof access.get?.(a), String(access.get?.({}))]);
      }
      result.push(a.field, a.value, a.written);`],
    ['classes with their metadata', `
      @d('p') class P { @d('pf') field = 'p'; }
      @d('c1') @d('c2') class C extends P { @d('m') method() { return 'm'; } @d('s') static field = 's'; }
      const plain = class { @d('x') x = 1; };
      const metadata = klass => klass[Symbol.metadata ?? Symbol.for('Symbol.metadata')];
      const result = [new C().field, new C().method(), C.field, C.name, metadata(C), Object.getPrototypeOf(metadata(C)) === metadata(P), Object.getPrototypeOf(metadata(P)), metadata(plain)];`],
    ['a class its decorator replaces', `
      const replace = (klass, context) => { context.addInitializer(function () { log.push(['replaced', this.other]); }); return class extends klass { static other = 'other'; }; };
      @replace class A { @d('s') static field = 's'; @d('m') static method() { return this.other; } static own = this.other; }
      const result = [A.field, A.other, A.method(), A.own, new A() instanceof A];`],
    ['receivers, and the names of the members', `
      const forms = { id: 'form', field() { const { id } = this; return d(id); }, plain(value, context) { log.push(['this', this?.id, context.name]); } };
      @forms.plain class A { @forms.field() x = 'x'; @forms.plain @d('t') y = 'y'; @d('n') 12 = 1; @d('q') 'a-b' = 2; @d('c') ['com' + 'puted'] = 3; @d('i') [Symbol.iterator]() { return 'it'; } }
      const a = new A(), result = [a.x, a.y, a[12], a['a-b'], a.computed, a[Symbol.iterator]()];`],
    ['the instance super() returns', `
      class P {}
      class A extends P { @d('m') method() {} constructor() { const self = super(); this.self = self === this; } }
      const result = new A().self;`]
  ])('gives what the function of Babel does: %s', async (_name, code) => {
    const [babel, core] = await runBoth(code);

    expect(JSON.parse(core)).toEqual(JSON.parse(babel));
    expect(core).toBe(babel);
  });

  it('reads the metadata of the class by the symbol of the browser that has one', () => {
    const metadata = Symbol('metadata');
    vi.stubGlobal('Symbol', Object.assign((name: string) => Symbol(name), { for: Symbol.for.bind(Symbol), metadata }));
    const klass = class {};
    _applyDecs2311(klass as never, [], []);
    vi.unstubAllGlobals();

    expect(Object.getOwnPropertySymbols(klass)).toEqual([metadata]);
  });

  it.each([
    ['a decorator that is no function', undefined, 0, 'A decorator of x must be a function, not undefined.'],
    ['a field given a value', () => 1, 0, 'What a decorator of the field x returns must be a function, not number.'],
    ['a method given null', () => null, 2, 'What a decorator of the method x returns must be a function, not null.'],
    ['an accessor given a function', () => () => 1, 1, 'What a decorator of the accessor x returns must be an object with get, set or init.'],
    ['an accessor given null', () => null, 1, 'What a decorator of the accessor x returns must be an object with get, set or init.'],
    ['an accessor given a wrong part', () => ({ get() {}, init: 1 }), 1, 'What a decorator of the accessor x returns as init must be a function, not number.'],
    ['an initializer that is no function', (_: unknown, context: ClassFieldDecoratorContext) => context.addInitializer('x' as never), 0, 'An initializer must be a function, not string.']
  ])('throws in development on %s', (_name, decorator, kind, message) => {
    const klass = class { public x(): void {} };

    expect(() => _applyDecs2311(klass as never, [], [[decorator, kind, 'x']])).toThrow(new TypeError(message));
  });

  it('throws in development on an initializer added once the decorator returned', () => {
    let context: ClassFieldDecoratorContext;
    _applyDecs2311(class {} as never, [], [[(_: unknown, given: ClassFieldDecoratorContext) => { context = given; }, 0, 'x']]);

    expect(() => context.addInitializer(() => {})).toThrow('addInitializer() was called after the decorator returned: call it while the decorator runs.');
  });

  it('leaves the checks out in production', async () => {
    vi.resetModules();
    vi.doMock('../dev-mode/dev-mode.util', () => ({ DEV_MODE: false }));
    const { _applyDecs2311: applyInProduction } = await import('./apply-decorators.util');
    let context: ClassFieldDecoratorContext;
    const { e: [initialize, runAdded] } = applyInProduction(class {} as never, [], [[(_: unknown, given: ClassFieldDecoratorContext) => { context = given; }, 0, 'x']]);
    const added = vi.fn();
    context!.addInitializer(added);

    expect(initialize({}, 1)).toBe(1);
    runAdded({});
    expect(added).toHaveBeenCalledOnce();
  });
});
