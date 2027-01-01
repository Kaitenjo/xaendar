import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-nested-effect', `const count = signal(0);\n${code}`).messages.map(([text]) => text);

describe('no-nested-effect', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => { effect(() => {}); });', ['effect']],
    ['effect(function () { run(() => {}); });', ['run']],
    ['effect(() => effect(() => {}));', ['effect']],
    ['effect(() => { return effect(() => {}); });', ['effect']],
    ['effect(() => { watch(count, () => {}, { owner: null }); });', ['watch']],
    ['class A extends CustomElement { onInit() { this.effect(() => { this.effect(() => {}); }); } }', ['this.effect']],
    ['class A extends CustomDirective { onInit() { this.effect(() => { watch(count, () => {}, { owner: this }); }); } }', ['watch']],
    ['function start(owner?: EffectOwner) { effect(() => { owner?.effect(() => {}); }); }', ['owner?.effect']],
    ['watch(count, () => { effect(() => {}); }, { owner: null });', ['effect']],
    ['watch([count], () => { watch(count, () => {}, { owner: null }); }, { owner: null });', ['watch']],
    ['effect(() => { untracked(() => { effect(() => {}); }); });', ['effect']],
    ['effect(() => { untracked(() => effect(() => {})); });', ['effect']],
    ['effect(() => untracked(() => effect(() => {})));', ['effect']],
    ['effect(() => { if (count()) { effect(() => {}); } });', ['effect']],
    ['effect(() => { count() && effect(() => {}); });', ['effect']],
    ['effect(() => { count() ? effect(() => {}) : void effect(() => {}); });', ['effect', 'effect']],
    ['effect(() => { effect(() => {})!; });', ['effect']],
    ['effect(() => { for (const _ of [1]) { effect(() => {}); } });', ['effect']],
    ['effect(() => { [1].forEach(() => effect(() => {})); });', ['effect']],
    ['effect(() => { [1].map(() => { return effect(() => {}); }); });', ['effect']],
    ['effect(async () => { await 1; effect(() => {}); });', ['effect']],
    ['effect(() => { effect(() => { effect(() => {}); }); });', ['effect', 'effect']],
    ['import * as reactivity from \'@xaendar/reactivity\'; reactivity.effect(() => { reactivity.effect(() => {}); });', ['reactivity.effect']]
  ])('reports what each run creates and nothing stops: %s', (code, reported) => {
    expect(report(code)).toEqual(reported);
  });

  it.each([
    'effect(() => { count(); }); effect(() => { count(); });',
    'watch(count, (_value, _previous, onCleanup) => { onCleanup(effect(() => {})); }, { owner: null });',
    'watch(count, (_value, _previous, onCleanup) => onCleanup(watch(count, () => {}, { owner: null })), { owner: null });',
    'let stop: (() => void) | undefined; effect(() => { stop?.(); stop = effect(() => {}); });',
    'effect(() => { const stop = effect(() => {}); stop(); });',
    'effect(() => { effect(() => {})(); });',
    'effect(() => { const stops = [1].map(() => effect(() => {})); stops.forEach(stop => stop()); });',
    'effect(() => { const stop = untracked(() => effect(() => {})); stop(); });',
    'effect(() => { addEventListener(\'click\', () => { effect(() => {}); }); });',
    'effect(() => { fetch(\'/\').then(() => { effect(() => {}); }); });',
    'effect(() => { const start = () => { effect(() => {}); }; addEventListener(\'click\', start); });',
    'const start = () => {}; effect(start); watch(count, start, { owner: null }); untracked(() => { effect(() => {}); });'
  ])('accepts %s', code => {
    expect(report(code)).toEqual([]);
  });

  it('says how to write it', () => {
    expect(lint('no-nested-effect', 'effect(() => { effect(() => {}); });').messages).toEqual([
      ['effect', 'Each run creates another effect, and the ones of the earlier runs still run. Read the signals in one effect, or create it in the callback of a watch and give what stops it to onCleanup.']
    ]);
  });
});
