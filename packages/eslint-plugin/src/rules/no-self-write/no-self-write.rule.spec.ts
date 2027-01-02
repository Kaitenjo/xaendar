import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-self-write', code).messages.map(([text]) => text);

/**
 * Signals, and something to wait for, for the code reading them into constants.
 */
const CONSTANTS = 'const a = signal(1), b = signal(1), user = signal({ page: 1 }), list = signal<number[]>([]), wait = (n?: number) => Promise.resolve(n); ';

describe('no-self-write', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => a.set(a() + 1));', ['a.set(a() + 1)']],
    ['effect(() => a.set((a() - 1) * 2));', ['a.set((a() - 1) * 2)']],
    ['effect(() => { if (a() > 9) { a.set(a() - 1); } });', ['a.set(a() - 1)']],
    ['effect(() => a.set(a() % 3 + 1));', ['a.set(a() % 3 + 1)']],
    ['effect(() => a.set((a() % 3 + 1) % 3));', ['a.set((a() % 3 + 1) % 3)']],
    ['effect(() => a.set((a() % 4 + 3) % 3));', ['a.set((a() % 4 + 3) % 3)']],
    ['effect(() => a.set((a() + 3) % 3));', ['a.set((a() + 3) % 3)']],
    ['effect(() => a.set((a() * 3 + 3) % 3));', ['a.set((a() * 3 + 3) % 3)']],
    ['effect(() => a.set(9 % a()));', ['a.set(9 % a())']],
    ['effect(() => a.set(a() % (a() + 1)));', ['a.set(a() % (a() + 1))']],
    ['effect(() => on.set(!on()));', ['on.set(!on())']],
    ['effect(() => list.set([...list(), 1]));', ['list.set([...list(), 1])']],
    ['effect(() => user.set({ ...user(), n: user().n + 1 }));', ['user.set({ ...user(), n: user().n + 1 })']],
    ['effect(() => name.set(`${name()}!`));', ['name.set(`${name()}!`)']],
    ['class Panel extends CustomElement { public n = signal(0); constructor() { super(); this.effect(() => this.n.set(this.n()! + 1)); } }', ['this.n.set(this.n()! + 1)']],
    ['class Mark extends CustomDirective<HTMLElement> { public onInit() { this.effect(() => a.set(a() + 1)); } }', ['a.set(a() + 1)']],
    ['const owner = {} as EffectOwner; owner.effect(() => a.set(-a()));', ['a.set(-a())']],
    ['effect(async () => { if (on()) { await 1; } a.set(a() + 1); });', ['a.set(a() + 1)']],
    ['run(() => a.set(a() + 1));', ['a.set(a() + 1)']],
    ['import { \'effect\' as quoted } from \'@xaendar/reactivity\'; quoted(() => a.set(a() + 1));', ['a.set(a() + 1)']]
  ])('reports a value built from the one the effect reads: %s', (code, reported) => {
    expect(report('const a = signal(1), on = signal(true), list = signal<number[]>([]), user = signal({ n: 1 }), name = signal(\'\'); ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => { if (a() > 9) { a.set(9); } });', []],
    ['effect(() => a.set(Math.min(a(), 9)));', []],
    ['effect(() => a.set(a() % b()));', []],
    ['effect(() => a.set((a() % b() + b()) % b()));', []],
    ['computed(() => { a.set(a() + 1); return 1; });', []],
    ['effect(() => a.set((a()! & 0xff) as number));', []],
    ['effect(() => a.set(1 | a()));', []],
    ['effect(() => a.set(b() + 1));', []],
    ['effect(async () => { const n = await b(); a.set(a() + n); });', []],
    ['effect(async () => { a(); await 1; a.set(9); });', []],
    ['effect(async () => { a(); await 1; a.update(() => 9); a.update(value => Math.min(value, 9)); a.update(Math.abs); a.update(() => { return 1; }); });', []],
    ['effect(async () => { if (a() > 0) { await 1; a.set(a() - 1); } });', []],
    ['effect(async () => { switch (a()) { case 0: return; } await 1; a.update(value => value - 1); });', []],
    ['effect(async () => { const running = a() > 0; if (!running) { return; } await 1; a.set(a() - 1); });', []],
    ['effect(async () => { const left = a(), done = left <= 0; if (done) { return; } await 1; a.update(value => value - 1); });', []],
    ['effect(async () => { await 1; a.update(value => value + 1); });', []],
    ['effect(() => untracked(() => a.set(a() + 1)));', []],
    ['effect(() => a.update(value => value + 1));', []],
    ['effect(() => rows[one].set(rows[one]() + 1));', []],
    ['effect(() => list.set([, 1]));', []],
    ['const find = () => a; effect(() => find().set(find()() + 1));', []],
    ['effect(() => (a.set as () => void)());', []],
    ['const other = { effect: (fn: () => void) => fn() }; other.effect(() => a.set(a() + 1));', []],
    ['const other = { on: (fn: () => void) => fn() }; other.on(() => a.set(a() + 1));', []],
    ['const local = (fn: () => void) => fn(); local(() => a.set(a() + 1));', []],
    ['effect(() => new Map([[1, 2]]).set(1, 2));', []]
  ])('leaves out what gives the same value again, and what does not depend on the signal: %s', (code, reported) => {
    expect(report('const a = signal(1), b = signal(1), list = signal<unknown[]>([]), rows = [a], user = signal({ n: 1 }), one = 1; ' + code)).toEqual(reported);
  });

  it.each([
    'effect(() => { const p = a(); a.set(p + 1); });',
    'effect(() => { const p = a(), next = p + 1; a.set(next); });',
    'effect(() => { const p = a(); a.set(p + a()); });',
    'effect(() => { const p = a(); a.set(p * p); });',
    'effect(() => { const p = list(); list.set([...p, b()]); });',
    'effect(() => { const p = a() as number; a.set(p! + 1); });',
    'effect(() => { const s = user(); user.set({ ...s, page: b() }); });',
    'effect(() => { const s = user(); if (s.page < 9) { user.set({ ...s, page: s.page + 1 }); } });',
    'effect(() => { const s = user(); if (s.page < 9) { user.set({ ...s, [`n${s}`]: 1 }); } });',
    'effect(() => { const p = a(); if (p < 9) { user.set({ page: 1 }); a.set(p + 1); } });'
  ])('reports a value that reaches the write through a constant, with no suggestion: %s', code => {
    const { messages, suggestions } = lint('no-self-write', CONSTANTS + code);
    expect(messages).toHaveLength(1);
    expect(messages[0][1]).toContain('into a constant to write it');
    expect(suggestions).toEqual([]);
  });

  it.each([
    'effect(() => { const p = untracked(() => a()); a.set(p + 1); });',
    'const p = a(); effect(() => { b(); a.set(p + 1); });',
    'const next = a() + 1; effect(() => { a(); a.set(next); });',
    'effect(async () => { await wait(); const p = a(); a.set(p + 1); });',
    'effect(async () => { const left = a(); if (left <= 0) { return; } await wait(); a.set(left - 1); });',
    'effect(async () => { const p = a(); await wait(p); if (p < 10) { a.set(p + 1); } });',
    'effect(() => { const i = a(); a.set(i % b()); });',
    'effect(() => { const flags = a(), next = 1 | flags; a.set(next); });',
    'effect(() => { const p = a(), max = b(); if (p > max) { a.set(max); } });',
    'effect(() => { const p = a(); a.set(Math.min(p, 9)); });',
    'effect(() => { const s = user(); if (s.page !== b()) { user.set({ ...s, page: b() }); } });',
    'effect(() => { if (user().page !== b()) { user.set({ ...user(), page: b() }); } });',
    'effect(() => { const p: number = p + 1; a.set(p + 1); });',
    'effect(() => { const x: number = y + y, y: number = x + x; a.set(x + 1); });'
  ])('leaves out a constant the effect does not depend on, and one giving the same value again: %s', code => {
    expect(report(CONSTANTS + code)).toEqual([]);
  });

  it.each([
    ['const previous = 5, previous2 = 1; effect(() => a.set(a() + previous * previous2));', 'const previous = 5, previous2 = 1; effect(() => a.update(previous3 => previous3 + previous * previous2));'],
    ['effect(() => user.set({ ...user(), n: 2 } as { n: number }));', 'effect(() => user.update(previous => ({ ...previous, n: 2 } as { n: number })));'],
    ['effect(() => maybe?.set(maybe()! + 1));', 'effect(() => maybe?.update(previous => previous! + 1));'],
    ['effect(() => a[\'set\'](a() + 1));', 'effect(() => a[\'update\'](previous => previous + 1));']
  ])('suggests a code that compiles and does the same: %s', (code, suggested) => {
    const declared = 'const a = signal(1), user = signal({ n: 1 }), maybe = a as Writable<number> | undefined; ';
    expect(lint('no-self-write', declared + code).suggestions).toEqual([declared + suggested]);
  });

  it('suggests update(), which reads the previous value', () => {
    expect(lint('no-self-write', 'const a = signal(1); effect(() => a.set(a() * a()));').suggestions).toEqual(['const a = signal(1); effect(() => a.update(previous => previous * previous));']);
    expect(lint('no-self-write', 'const user = signal({ n: 1 }); effect(() => user.set({ ...user(), n: 2 }));').suggestions)
      .toEqual(['const user = signal({ n: 1 }); effect(() => user.update(previous => ({ ...previous, n: 2 })));']);
  });

  it('suggests nothing for a value that waits, which the function of update cannot', () => {
    const { messages, suggestions } = lint('no-self-write', 'const a = signal(1), b = signal(1); effect(async () => { a.set((b() ? await b() : 1) + a()); });');
    expect(messages).toHaveLength(1);
    expect(suggestions).toEqual([]);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['effect(async () => { const n = a(); await n; a.set(a() + 1); });', ['a.set(a() + 1)']],
    ['effect(async () => { a(); if (b()) { await 1; } a.set(a() + 1); });', ['a.set(a() + 1)']],
    ['effect(async () => { a(); await 1; a.update(value => value + 1); });', ['a.update(value => value + 1)']],
    ['effect(async () => { const p = a(); await wait(p); a.set(p + 1); });', ['a.set(p + 1)']],
    ['effect(async () => { const p = a(); await wait(p); a.update(value => value + p); });', ['a.update(value => value + p)']],
    ['effect(async () => { const p = a(), next = p + 1; await wait(p); a.update(() => next); });', ['a.update(() => next)']],
    ['effect(async () => { a.set(a() + await b()); });', ['a.set(a() + await b())']],
    ['const stop = effect(async () => { a(); await 1; a.set(a() + 1); }); if (stop) { stop(); }', ['a.set(a() + 1)']],
    [`effect(async () => { const c0 = a(); ${Array.from({ length: 40 }, (_, i) => `const c${i + 1} = c${i} + c${i};`).join(' ')} await 1; a.set(a() + 1); });`, ['a.set(a() + 1)']]
  ])('reports what the effect read before an await and writes after, which runs it without end: %s', (code, reported) => {
    const { messages, suggestions } = lint('no-self-write', CONSTANTS + code);
    expect(messages.map(([text]) => text)).toEqual(reported);
    expect(messages[0][1]).toContain('without end');
    expect(suggestions).toEqual([]);
  });
});
