import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-read-after-await', code).messages.map(([text]) => text);

describe('no-read-after-await', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['effect(async () => { a(); await 1; b(); });', ['b()']],
    ['effect(async () => { await 1; b.get(); });', ['b.get()']],
    ['effect(async () => { if (a()) { await 1; } b(); });', ['b()']],
    ['effect(async () => { await 1; [1].forEach(() => b()); });', ['b()']],
    ['effect(async () => { for await (const x of [1]) { a(); } b(); });', ['a()', 'b()']],
    ['effect(async () => { rows[0](); await 1; rows[0](); });', ['rows[0]()']],
    ['computed(async () => { await 1; return a(); });', ['a()']],
    ['resource(async () => { await 1; return a(); }, async () => { await 1; return b(); });', ['a()']],
    ['watch([a, async () => { await 1; return b(); }], () => undefined);', ['b()']]
  ])('reports what is read after an await: %s', (code, reported) => {
    expect(report('const a = signal(1), b = signal(2), rows = [a]; ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['effect(async () => { if (a()) { await 1; return; } b(); });', []],
    ['effect(async () => { a(); await 1; a(); });', []],
    ['effect(() => { return; a(); });', []],
    ['effect(async () => { await fetch(String(a())); });', []],
    ['effect(async () => { while (a()) { await 1; } });', []],
    ['effect(async () => { await 1; untracked(() => b()); untracked(b); });', []],
    ['effect(async () => { await 1; setTimeout(() => b()); });', []],
    ['effect(async () => { [1].forEach(() => a()); await 1; b.set(1); });', []],
    ['fromAsyncIterable(() => { a(); return (async function* () { yield 1; })(); });', []],
    ['fromAsyncIterable(async function* () { yield untracked(a); });', []],
    ['async function load() { await 1; a(); } load();', []],
    ['effect(load); async function load() { await 1; a(); }', []]
  ])('leaves out the reads that are tracked, and the ones meant not to be: %s', (code, reported) => {
    expect(report('const a = signal(1), b = signal(2), rows = [a]; ' + code)).toEqual(reported);
  });

  it('reports every read in the body of a generator, which runs once the function has returned', () => {
    const { messages } = lint('no-read-after-await', 'const a = signal(1); fromAsyncIterable(async function* () { yield a(); yield* [1].map(() => a()); });');
    expect(messages.map(([text]) => text)).toEqual(['a()', 'a()']);
    messages.forEach(([, message]) => expect(message).toContain('() => generate(a())'));
  });
});
