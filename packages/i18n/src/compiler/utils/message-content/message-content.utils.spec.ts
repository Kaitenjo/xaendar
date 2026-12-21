import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import type { MessageOwner } from '../../types/message-owner.type';
import { assertMessageNodes, holdsText } from './message-content.utils';

const registry = createRegistry([i18nExtension]);
const owner: MessageOwner = { name: 'the owner', place: 'a place', advice: 'Do it apart.' };
const nodes = (template: string) => parseTemplate(template, registry);

describe('assertMessageNodes', () => {
  it('accepts text, interpolations and nested unmarked elements', () => {
    expect(() => assertMessageNodes(owner, nodes('a { b() } <b>c <i>{ d }</i></b>'))).not.toThrow();
  });

  it('names the owner of the message in what it rejects, with its place and its advice', () => {
    expect(() => assertMessageNodes(owner, nodes('<b><i i18n>x</i></b>'))).toThrow('<i> cannot be marked with i18n inside the message of the owner');
    expect(() => assertMessageNodes(owner, nodes('<b i18n.title title="x">y</b>'))).toThrow('<b> cannot be marked with i18n inside the message of the owner');
    expect(() => assertMessageNodes(owner, nodes('<b><i *hasRole>x</i></b>'))).toThrow('<i> cannot apply a structural directive inside the message of the owner');
    expect(() => assertMessageNodes(owner, nodes('@if (a) { b }'))).toThrow('cannot be written inside a place. Do it apart.');
  });

  it('tells a @plural and a @select, which are messages of their own', () => {
    expect(() => assertMessageNodes(owner, nodes('@plural (a) { @other { } }'))).toThrow('a @plural cannot be written inside a place. A @plural is a message of its own');
    expect(() => assertMessageNodes(owner, nodes('<b>@select (a) { @other { } }</b>'))).toThrow('a @select cannot be written inside a place');
  });
});

describe('holdsText', () => {
  it('tells a text with a character other than ASCII whitespace, in the elements too', () => {
    expect(holdsText(nodes('<b> </b> a'))).toBe(true);
    expect(holdsText(nodes('<b><i>a</i></b>'))).toBe(true);
    expect(holdsText(nodes('<b> <i> </i></b> { a }'))).toBe(false);
    expect(holdsText(nodes('<b>\u00A0</b>'))).toBe(true);
  });
});
