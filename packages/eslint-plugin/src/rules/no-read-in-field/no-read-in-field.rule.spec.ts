import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-read-in-field', code).messages.map(([text]) => text);

describe('no-read-in-field', () => {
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
});
