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
    ['effect(() => { body.innerHTML = \'<x-row></x-row>\'; });', ['body.innerHTML = \'<x-row></x-row>\'']],
    ['effect(() => { document.write(\'<b>\', \'<x-row></x-row>\'); });', ['document.write(\'<b>\', \'<x-row></x-row>\')']],
    ['effect(async () => { body.dispatchEvent(new Event(\'x\')); await 1; });', ['body.dispatchEvent(new Event(\'x\'))']],
    ['effect(async () => { if (body.hidden) { await 1; } body.dispatchEvent(new Event(\'x\')); });', ['body.dispatchEvent(new Event(\'x\'))']],
    ['effect(async () => { if (body.hidden) { await 1; } [1].forEach(() => body.dispatchEvent(new Event(\'x\'))); });', ['body.dispatchEvent(new Event(\'x\'))']],
    ['effect(async () => { while (body.hidden) { body.dispatchEvent(new Event(\'x\')); await 1; } });', ['body.dispatchEvent(new Event(\'x\'))']],
    ['effect(() => { try { body.focus(); } catch { body.dispatchEvent(new Event(\'x\')); } });', ['body.dispatchEvent(new Event(\'x\'))']]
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
    ['effect(async () => { await a(); body.dispatchEvent(new Event(\'x\')); });', []],
    ['effect(async () => { body.dispatchEvent(new CustomEvent(\'x\', { detail: await a() })); });', []],
    ['effect(async () => { if (a()) { await 1; } else { await 2; } body.append(document.createElement(\'x-row\')); });', []],
    ['effect(async () => { try { await load(a()); } catch { body.dispatchEvent(new Event(\'x\')); } body.dispatchEvent(new Event(\'y\')); });', []],
    ['effect(async () => { try { await load(a()); } finally { body.dispatchEvent(new Event(\'x\')); } });', []],
    ['effect(async () => { await 1; [1].forEach(() => { body.innerHTML = \'<x-row></x-row>\'; }); });', []],
    ['effect(async () => { for await (const x of [1]) { body.dispatchEvent(new Event(\'x\')); } body.dispatchEvent(new Event(\'y\')); });', []],
    ['effect(() => body.addEventListener(\'x\', () => body.dispatchEvent(new Event(\'y\'))));', []]
  ])('leaves out what is untracked, and what runs no code: %s', (code, reported) => {
    expect(report('declare const out: Output<number>; declare const load: (value: number) => Promise<void>; const a = signal(1), body = document.body, tag = \'x-row\'; ' + code)).toEqual(reported);
  });
});
