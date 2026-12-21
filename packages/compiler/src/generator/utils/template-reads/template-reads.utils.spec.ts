import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import type { TryNode } from '../../../parser/types/nodes/try-node.type';
import { collectReadNames, readsName } from './template-reads.utils';

const namesIn = (template: string) => [...collectReadNames(parseTemplate(template))].sort();
const catchOf = (template: string) => (parseTemplate(template)[0] as TryNode).catch;

describe('collectReadNames', () => {
  it('lists no name for a content reading none', () => {
    expect(namesIn('<li title="text">text</li>')).toEqual([]);
  });

  it('lists the names the expressions read, not the members nor the keys of the object literals', () => {
    expect(namesIn('<p title="{ label }">{ row.name } { ({ key: value }) }</p>')).toEqual(['label', 'row', 'value']);
  });

  it('lists every identifier of the handlers of the events, of the templates the @render blocks call and of the conditions of the @case', () => {
    expect(namesIn('<b (click)="item.set(1)"></b>')).toEqual(['item', 'set']);
    expect(namesIn('@render row()')).toEqual(['row']);
    expect(namesIn('@switch (kind) { @case (\'x\', odd) { a } @default { b } }')).toEqual(['kind', 'odd', 'x']);
  });

  it('lists the names written with letters beyond ASCII, in the handlers of the events and the conditions of the @case', () => {
    expect(namesIn('<b (click)="élément.set($event.détail)"></b>')).toEqual(['$event', 'set', 'élément']);
    expect(namesIn('@switch (kind) { @case (genre) { a } }')).toEqual(['genre', 'kind']);
  });

  it('lists a name written with a Unicode escape as the name the code reads, in the handlers of the events and the conditions of the @case', () => {
    expect(namesIn('<b (click)="\\u0069tem.set(1)"></b>')).toEqual(['item', 'set']);
    expect(namesIn('<b (click)="handlers[\\u{69}tem.kind](1)"></b>')).toEqual(['handlers', 'item', 'kind']);
    expect(namesIn('@switch (kind) { @case (\\u006Fdd) { a } }')).toEqual(['kind', 'odd']);
  });

  it('lists the names the values of the @case of a switch binding read', () => {
    expect(namesIn('<div @switch (mode()) { @case (\'a\', option) { title="x" } @case (other.kind) { title="y" } @default { id="z" } }></div>')).toEqual(['mode', 'option', 'other']);
  });

  it('lists the names read inside the blocks, at any depth', () => {
    expect(namesIn('@if (shown) { @for (item of items(); track item.id) { { failure } } }')).toEqual(expect.arrayContaining(['failure', 'item', 'items', 'shown']));
  });
});

describe('readsName', () => {
  it('tells whether the content of a block reads the name the block gives its value', () => {
    expect(readsName(catchOf('@try { a } @catch (failure) { { failure.message } }').children, 'failure')).toBe(true);
    expect(readsName(catchOf('@try { a } @catch (failure) { <b (click)="report(failure)"></b> }').children, 'failure')).toBe(true);
    expect(readsName(catchOf('@try { a } @catch (failure) { @if (shown) { <p title="{ failure }"></p> } }').children, 'failure')).toBe(true);
    expect(readsName(catchOf('@try { a } @catch (failure) { <p>failure</p> { other.failure } }').children, 'failure')).toBe(false);
  });

  it('tells a block giving no name reads none', () => {
    expect(readsName(catchOf('@try { a } @catch { { failure } }').children, undefined)).toBe(false);
  });
});
