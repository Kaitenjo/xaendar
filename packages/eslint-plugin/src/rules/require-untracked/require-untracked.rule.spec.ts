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
    ['effect(() => { body.dispatchEvent(new Event(\'x\')); });', ['body.dispatchEvent(new Event(\'x\'))']],
    ['effect(() => { body.append(document.createElement(\'x-row\')); });', ['document.createElement(\'x-row\')']],
    ['effect(() => { body.innerHTML = \'<x-row></x-row>\'; });', ['body.innerHTML = \'<x-row></x-row>\'']]
  ])('reports the code of others an effect runs: %s', (code, reported) => {
    expect(report('const body = document.body; ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => out.dispatch(a()));', []],
    ['effect(() => { const value = a(); untracked(() => body.dispatchEvent(new CustomEvent(\'x\', { detail: value }))); });', []],
    ['body.dispatchEvent(new Event(\'x\'));', []],
    ['effect(() => { document.createElement(\'div\'); });', []],
    ['effect(() => { document.createElement(tag); });', []],
    ['effect(() => { body.innerHTML = \'<b>a-b</b>\'; });', []],
    ['effect(() => { body.focus(); });', []],
    ['effect(() => body.addEventListener(\'x\', () => body.dispatchEvent(new Event(\'y\'))));', []]
  ])('leaves out what is untracked, and what runs no code: %s', (code, reported) => {
    expect(report('declare const out: Output<number>; const a = signal(1), body = document.body, tag = \'x-row\'; ' + code)).toEqual(reported);
  });
});
