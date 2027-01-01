import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('require-owner', code).messages.map(([text]) => text);

describe('require-owner', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['class A extends CustomElement { onInit() { effect(() => {}); } }', ['effect']],
    ['class A extends CustomDirective { constructor() { super(); run(() => {}); } }', ['run']],
    ['class A extends CustomElement { stop = effect(() => {}); }', ['effect']],
    ['class A extends CustomElement { accessor stop = effect(() => {}); }', ['effect']],
    ['class A extends CustomElement { get stop() { return [1].map(() => effect(() => {})); } }', ['effect']],
    ['class A extends CustomElement { #stop() { addEventListener(\'x\', () => effect(() => {})); } }', ['effect']],
    ['const A = class extends CustomElement { onInit() { effect(() => {}); } };', ['effect']],
    ['class Base<T> extends CustomElement { value?: T; } class A extends Base<string> { onInit() { effect(() => {}); } }', ['effect']],
    ['class A extends CustomElement { effect(fn: () => void) { return super.effect(fn); } onInit() { effect(() => {}); } }', ['effect']],
    ['import { customElementOf } from \'@xaendar/core\'; class A extends customElementOf(HTMLInputElement) { onInit() { effect(() => {}); } }', ['effect']],
    ['import { FormAssociatedDirective } from \'@xaendar/forms\'; class A extends FormAssociatedDirective { onInit() { effect(() => {}); } }', ['effect']],
    ['class A extends CustomElement { user = resource(() => 1, load, { owner: null }); }', ['null']],
    ['class A extends CustomElement { user = httpResource(() => \'/user\', { \'owner\': null } as const); }', ['null']],
    ['class A extends CustomElement { onInit() { watch(count, () => {}, { ...options, owner: null, immediate: true }); } }', ['null']],
    ['import * as reactivity from \'@xaendar/reactivity\'; class A extends CustomElement { onInit() { reactivity.effect(() => {}); reactivity.watch(count, () => {}, { owner: null }); } }', ['reactivity.effect', 'null']]
  ])('reports what the destruction of the component does not stop: %s', (code, reported) => {
    expect(report(code)).toEqual(reported);
  });

  it.each([
    'effect(() => {}); watch(count, () => {}, { owner: null });',
    'class Store { user = resource(() => 1, load, { owner: null }); stop = effect(() => {}); }',
    'class Store { constructor(readonly owner: EffectOwner) { effect(() => {}); } effect(fn: () => void) { return this.owner.effect(fn); } }',
    'class A extends CustomElement { onInit() { this.effect(() => {}); watch(count, () => {}, { owner: this }); } }',
    'class A extends CustomElement { static stop = effect(() => {}); static start() { effect(() => {}); } static { effect(() => {}); } }',
    'class A extends CustomElement { onInit() { return class { stop = effect(() => {}); }; } }',
    'class A extends CustomElement { onInit() { watch(count, () => {}); watch(count, () => {}, options); watch(count, () => {}, {}); } }',
    'class A extends CustomElement { onInit() { watch(count, () => {}, { owner: null, ...options }); watch(count, () => {}, { [owner]: null }); } }',
    'class A extends CustomElement { onInit() { resource(() => 1, load, { owner: undefined }); untracked(() => 1); } }',
    'class A extends CustomElement { onInit() { const react = (fn: () => void) => fn(); react(() => {}); } }'
  ])('accepts %s', code => {
    expect(report(code)).toEqual([]);
  });

  it('offers the effect of the component, and the component as the owner', () => {
    const { messages, fixed, suggestions } = lint('require-owner', 'class A extends CustomElement { onInit() { effect(() => {}); const load = () => watch(count, () => {}, { owner: null }); } }');
    expect(messages).toEqual([
      ['effect', 'This effect outlives the component or the directive creating it, and goes on running once it is destroyed. Create it with this.effect(…), which the destruction stops.'],
      ['null', 'With owner: null this watch outlives the component or the directive creating it. Give it the owner, owner: this, whose destruction stops it.']
    ]);
    expect(fixed).toContain('{ effect(() => {});');
    expect(suggestions).toEqual([
      'class A extends CustomElement { onInit() { this.effect(() => {}); const load = () => watch(count, () => {}, { owner: null }); } }',
      'class A extends CustomElement { onInit() { effect(() => {}); const load = () => watch(count, () => {}, { owner: this }); } }'
    ]);
  });

  it.each([
    'class A extends CustomElement { onInit() { function start() { effect(() => {}); } start(); } }',
    'class A extends CustomElement { onInit() { addEventListener(\'x\', function () { effect(() => {}); }); } }',
    'class A extends CustomElement { onInit() { return { start() { effect(() => {}); } }; } }'
  ])('offers nothing where this is not the component: %s', code => {
    const { messages, suggestions } = lint('require-owner', code);
    expect(messages).toHaveLength(1);
    expect(suggestions).toEqual([]);
  });
});
