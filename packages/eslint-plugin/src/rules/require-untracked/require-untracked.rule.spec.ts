import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('require-untracked', code).messages.map(([text]) => text);

describe('require-untracked', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => out.dispatch(a()));', ['out.dispatch(a())']],
    ['effect(() => { body.dispatchEvent(new Event(\'x\')); });', ['body.dispatchEvent(new Event(\'x\'))']],
    ['effect(() => { body.append(document.createElement(\'x-row\')); });', ['document.createElement(\'x-row\')']],
    ['effect(() => { body.innerHTML = \'<x-row></x-row>\'; });', ['body.innerHTML = \'<x-row></x-row>\'']]
  ])('reports the code of others an effect runs: %s', (code, reported) => {
    expect(report('declare const out: Output<number>; const a = signal(1), body = document.body; ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => { const value = a(); untracked(() => out.dispatch(value)); });', []],
    ['out.dispatch(1);', []],
    ['effect(() => { document.createElement(\'div\'); });', []],
    ['effect(() => { document.createElement(tag); });', []],
    ['effect(() => { body.innerHTML = \'<b>a-b</b>\'; });', []],
    ['effect(() => { const store = { dispatch: (value: number) => value }; store.dispatch(1); });', []],
    ['effect(() => { body.focus(); });', []],
    ['effect(() => body.addEventListener(\'x\', () => out.dispatch(1)));', []]
  ])('leaves out what is untracked, and what runs no code: %s', (code, reported) => {
    expect(report('declare const out: Output<number>; const a = signal(1), body = document.body, tag = \'x-row\'; ' + code)).toEqual(reported);
  });
});
