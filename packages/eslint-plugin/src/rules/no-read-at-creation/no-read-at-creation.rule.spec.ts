import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-read-at-creation', code).messages.map(([text]) => text);

/**
 * A component with inputs, for its constructor and its methods.
 */
const PANEL = 'class Panel extends CustomElement { @Property(0) public accessor price!: InputSignal<number>; public checked!: ModelSignal<boolean>; public own = signal(1); public double = 0;';

describe('no-read-at-creation', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['public double = this.price() * 2; }', ['this.price()']],
    ['public own = signal(this.price()); }', ['this.price()']],
    ['public list = [1].map(n => n * this.price()); }', ['this.price()']],
    ['public value = (() => this.price())(); }', ['this.price()']],
    ['public accessor double = this.price.get() * 2; }', ['this.price.get()']]
  ])('reports a field computed once from a signal: %s', (code, reported) => {
    expect(report('class Panel extends CustomElement { public price!: InputSignal<number>; ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['public double = computed(() => this.price() * 2); }', []],
    ['public read = () => this.price(); }', []],
    ['public start = untracked(() => this.price()); }', []],
    ['public static shared = signal(1)(); }', []],
    ['public later!: number; }', []],
    ['public double(): number { return this.price() * 2; } }', []],
    ['public other = Math.random(); }', []]
  ])('leaves out what follows the signal, and what is meant to be read once: %s', (code, reported) => {
    expect(report('class Panel extends CustomElement { public price!: InputSignal<number>; ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: string]>([
    ['this.double = this.price() * 2;', 'this.price()'],
    ['this.double = this.price!() * 2;', 'this.price!()'],
    ['if (this.checked()) { this.double = 1; }', 'this.checked()'],
    ['this.double = [1].map(n => n * this.price.get())[0];', 'this.price.get()']
  ])('reports an input read in the constructor, before it is given: %s', (code, reported) => {
    const { messages } = lint('no-read-at-creation', `${PANEL} constructor() { super(); ${code} } }`);
    expect(messages).toEqual([[reported, expect.stringContaining('before the inputs are given')]]);
  });

  it.each([
    'constructor() { super(); this.double = this.own(); }',
    'constructor() { super(); this.double = untracked(() => this.price()); }',
    'constructor() { super(); this.effect(() => { this.double = this.price(); }); this.addEventListener(\'click\', () => this.price()); }',
    'constructor() { super(); this.checked.set(true); this.double = this.checked() ? 1 : 2; }',
    'constructor(other: Panel) { super(); this.double = other.price(); }',
    'constructor(); constructor(double?: number) { super(); this.double = double ?? 0; }',
    'public onInit(): void { this.double = this.price(); }'
  ])('leaves out the other signals of a constructor, and an input read later: %s', code => {
    expect(report(`${PANEL} ${code} }`)).toEqual([]);
  });
});
