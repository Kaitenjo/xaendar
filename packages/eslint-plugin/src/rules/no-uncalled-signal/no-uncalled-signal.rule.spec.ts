import type { CreateProgramOptions } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Whether the programs tell none of their options, as when a `tsconfig.json` leaves them out.
 */
const options = vi.hoisted(() => ({ hidden: false }));

vi.mock('typescript', async importOriginal => {
  const typescript = await importOriginal<typeof import('typescript')>();
  return {
    ...typescript,
    createProgram: (...args: [CreateProgramOptions]) => {
      const program = typescript.createProgram(...args);
      if (options.hidden) {
        // The types are made with the options, before they are hidden
        program.getTypeChecker();
        program.getCompilerOptions = () => ({});
      }

      return program;
    }
  };
});

/**
 * The signals the code of the specs reads.
 */
const PREAMBLE = 'const count = signal(1), maybe = count as Writable<number> | undefined, items = signal([1]), maybeItems = items as Writable<number[]> | undefined, user = signal({ name: \'a\' }); let text = \'\'; ';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-uncalled-signal', code).messages.map(([text]) => text);

describe('no-uncalled-signal', () => {
  it.each([
    ['`${count}`;', '`${count()}`;'],
    ['text = count + text;', 'text = count() + text;'],
    ['text = text + count!;', 'text = text + count!();'],
    ['`${count as Writable<number>}`;', '`${(count as Writable<number>)()}`;'],
    ['text = (count satisfies Writable<number>) + text;', 'text = ((count satisfies Writable<number>)()) + text;'],
    ['text += count;', 'text += count();'],
    ['String(count);', 'String(count());'],
    ['`${items.length} rows`;', '`${items().length} rows`;'],
    ['text = \'\' + user.name;', 'text = \'\' + user().name;'],
    ['String(items![\'length\']);', 'String(items!()[\'length\']);'],
    ['`${(items as Writable<number[]>).length}`;', '`${((items as Writable<number[]>)()).length}`;'],
    ['`${maybeItems?.length}`;', '`${maybeItems?.length}`;'],
    ['`${maybe}`;', '`${maybe}`;'],
    ['`${text ? count : count}`;', '`${text ? count : count}`;']
  ])('reports %s, fixed when one call is enough', (code, fixed) => {
    const result = lint('no-uncalled-signal', PREAMBLE + code);
    expect(result.messages).toHaveLength(1);
    expect(result.fixed).toBe(PREAMBLE + fixed);
  });

  it.each([
    ['if (count) { /**/ }', 'if (count()) { /**/ }'],
    ['while (count) { /**/ }', 'while (count()) { /**/ }'],
    ['do { /**/ } while (count);', 'do { /**/ } while (count());'],
    ['for (; count;) { /**/ }', 'for (; count();) { /**/ }'],
    ['text = count ? \'a\' : \'b\';', 'text = count() ? \'a\' : \'b\';'],
    ['!count;', '!count();'],
    ['!items.length;', '!items().length;'],
    ['text = user.name ? \'a\' : \'b\';', 'text = user().name ? \'a\' : \'b\';'],
    ['count && text;', 'count() && text;'],
    ['class Panel extends CustomElement { @Property(0) public accessor open!: InputSignal<number>; public read() { return this.open ? 1 : 2; } }', 'class Panel extends CustomElement { @Property(0) public accessor open!: InputSignal<number>; public read() { return this.open() ? 1 : 2; } }'],
    ['const record: Record<\'a\', Writable<number>> = { a: count }; if (record.a) { /**/ }', 'const record: Record<\'a\', Writable<number>> = { a: count }; if (record.a()) { /**/ }'],
    ['const all = { count }; if (all[\'count\']) { /**/ }', 'const all = { count }; if (all[\'count\']()) { /**/ }'],
    ['const same = count; if (same) { /**/ }', 'const same = count; if (same()) { /**/ }'],
    ['let own = signal(0); if (own) { /**/ }', 'let own = signal(0); if (own()) { /**/ }'],
    ['const { count: same } = { count }; if (same) { /**/ }', 'const { count: same } = { count }; if (same()) { /**/ }'],
    ['declare const given: Writable<number>; if (given) { /**/ }', 'declare const given: Writable<number>; if (given()) { /**/ }'],
    ['[count].filter(item => !item);', '[count].filter(item => !item());'],
    ['class Lazy { private _count!: Writable<number>; public text() { return `${this._count}`; } }', 'class Lazy { private _count!: Writable<number>; public text() { return `${this._count()}`; } }']
  ])('reports %s, with the call as a suggestion', (code, suggested) => {
    const result = lint('no-uncalled-signal', PREAMBLE + code);
    expect(result.messages).toHaveLength(1);
    expect(result.fixed).toBe(PREAMBLE + code);
    expect(result.suggestions).toEqual([PREAMBLE + suggested]);
  });

  it.each<[code: string]>([
    ['class Lazy { private _count!: Writable<number>; public get() { return this._count || signal(1); } }'],
    ['class Lazy { #count!: Writable<number>; public get() { if (!this.#count) { this.#count = signal(1); } return this.#count; } }'],
    ['class Lazy { public count!: Writable<number>; public get() { const { count } = this; return count ? 1 : 2; } }'],
    ['let later: Writable<number>; const read = () => { if (!later) { later = signal(1); } return later(); };'],
    ['declare const find: () => Writable<number>; let found = find(); if (!found) { found = signal(1); }'],
    ['const get = (given: Writable<number>) => { if (!given) { given = signal(1); } return given; };'],
    ['const cache = new Map<string, Writable<number>>(), cached = cache.get(\'a\')!; if (!cached) { cache.set(\'a\', signal(1)); }'],
    ['const cached = JSON.parse(text) as Writable<number>; if (cached) { /**/ }']
  ])('leaves out a condition on a signal that may not be there yet: %s', code => {
    expect(report(PREAMBLE + code)).toEqual([]);
  });

  it.each<[code: string]>([
    ['const cache: Record<string, Writable<number>> = {}; if (!cache[\'a\']) { cache[\'a\'] = signal(1); }'],
    ['const cache: Record<string, Writable<number>> = {}; if (!cache.a) { cache.a = signal(1); }'],
    ['const cache: Record<string, Writable<number>> = {}; if (!cache[text]) { cache[text] = signal(1); }'],
    ['const cache: Record<string, Writable<number>> = {}, { a } = cache; if (a) { /**/ }'],
    ['const rows: Writable<number>[] = [], row = rows[3]; if (row) { /**/ }'],
    ['const rows: Writable<number>[] = [], [row] = rows; if (row) { /**/ }']
  ])('leaves out a condition on what an index gives, when its type does not say it may be missing: %s', code => {
    expect(lint('no-uncalled-signal', PREAMBLE + code, { noUncheckedIndexedAccess: false }).messages).toEqual([]);
  });

  it('names the signal whose length, or name, is read, and what to write', () => {
    expect(lint('no-uncalled-signal', `${PREAMBLE}\`\${items.length}\`; !user.name; if (maybeItems?.length) { /**/ }`).messages).toEqual([
      ['items.length', 'items is a signal, whose length is the one of a function: call it to read its value, items().length.'],
      ['user.name', 'user is a signal, whose name is the one of a function: call it to read its value, user().name.'],
      ['maybeItems?.length', 'maybeItems is a signal, whose length is the one of a function: call it to read its value, maybeItems?.().length.']
    ]);
  });

  it('follows a constant naming itself once', () => {
    expect(report('const same: Writable<number> = same; if (same) { /**/ }')).toEqual(['same']);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['`${count()}`;', []],
    ['if (maybe) { /**/ }', []],
    ['const own = { name: count }; `${items().length}${text.length}${own.name()}`;', []],
    ['declare const store: Writable<number> & { name: Writable<string> }; `${store.name()}`;', []],
    ['for (;;) { break; }', []],
    ['maybe ?? count;', []],
    ['String.raw`${count}`;', []],
    ['String();', []],
    ['computed(count);', []],
    ['text = text + \'a\';', []]
  ])('leaves out what is read, and what takes the signal itself: %s', (code, reported) => {
    expect(report(PREAMBLE + code)).toEqual(reported);
  });

  it('says nothing of a condition when the types do not tell what may be missing', () => {
    expect(lint('no-uncalled-signal', `${PREAMBLE}if (count) { text = \`\${count}\`; }`, { strictNullChecks: false }).messages.map(([text]) => text)).toEqual(['count']);
  });

  it('asks the types whether they tell what may be missing, not the options, whose default depends on the version of TypeScript', () => {
    options.hidden = true;
    try {
      expect(lint('no-uncalled-signal', `${PREAMBLE}if (count) { text = \`\${count}\`; }`, { strictNullChecks: false }).messages.map(([text]) => text)).toEqual(['count']);
    } finally {
      options.hidden = false;
    }
  });
});
