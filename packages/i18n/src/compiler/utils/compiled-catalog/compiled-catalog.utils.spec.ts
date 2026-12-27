import { describe, expect, it } from 'vitest';
import { parseMessage } from '../message-parser/message-parser.utils';
import { compileCatalog, compileMessage } from './compiled-catalog.utils';

/**
 * Compiles the only translation of a catalog.
 */
const compiled = (text: string) => compileCatalog({ id: text }).id;

describe('the names of a build', () => {
  it('take the place of the ids, a message without one left out', () => {
    expect(compileCatalog({ title: 'Ciao', spaced: ' a  b ', unused: 'x' }, { title: 'k3f', spaced: '9ab' })).toEqual({ k3f: 'Ciao', '9ab': 'a b', '9ab=': ' a  b ' });
  });
});

describe('compileCatalog', () => {
  it('gives a text for a message that is only one, its escapes read', () => {
    expect(compileCatalog({ a: 'Ciao', b: '\\{a\\} l\'ora' })).toEqual({ a: 'Ciao', b: '{a} l\'ora' });
  });

  it('gives the list of its parts for any other message, each kind with its own shape', () => {
    expect(compiled('Ciao, {name}!')).toEqual(['Ciao, ', ['name'], '!']);
    expect(compiled('{name}')).toEqual([['name']]);
    expect(compiled('Apri <1>il <2>{file}</2></1><3/>')).toEqual(['Apri ', [1, ['il ', [2, [['file']]]]], [3]]);
    expect(compiled('{count, plural, =0 {Vuoto} one {Uno} other {{count} cose}}')).toEqual([['count', 0, { '=0': 'Vuoto', one: 'Uno', other: [['count'], ' cose'] }]]);
    expect(compiled('{gender, select, female {Lei} other {Loro}}')).toEqual([['gender', 1, { female: 'Lei', other: 'Loro' }]]);
  });

  it('names an exact value of a plural as its number is written, which the browser looks up, and no key of a select', () => {
    expect(compiled('{n, plural, =1.0 {Uno} =-02 {Due} other {n}}')).toEqual([['n', 0, { '=1': 'Uno', '=-2': 'Due', other: 'n' }]]);
    expect(compiled('{n, select, 1 {Uno} other {n}}')).toEqual([['n', 1, { '1': 'Uno', other: 'n' }]]);
  });

  it('writes the text a template renders, its whitespace collapsed and none at the ends of the message and of its branches', () => {
    expect(compiled('  <1> a \n b </1> c ')).toEqual([[1, ' a b '], ' c']);
    expect(compiled(' {n, plural, one { Uno  solo } other { {n} }} ')).toEqual([['n', 0, { one: 'Uno solo', other: [['n']] }]]);
    // A space that is not ASCII is kept, as HTML does
    expect(compiled('\u00a0a')).toBe('\u00a0a');
    expect(compiled('   ')).toBe('');
  });

  it('writes the text as it is written too, for a msg, when the whitespace of a message of texts and arguments changes', () => {
    expect(compileCatalog({ a: ' Ciao,  {name} ', b: 'Ciao, {name}', c: ' <1>x</1> ' })).toEqual({
      a: ['Ciao, ', ['name']],
      'a=': [' Ciao,  ', ['name'], ' '],
      b: ['Ciao, ', ['name']],
      c: [[1, 'x']]
    });
  });

  it('leaves out an empty translation, which is a missing one', () => {
    expect(compileCatalog({ a: '', b: 'B' })).toEqual({ b: 'B' });
  });

  it('holds any id, the ones of the prototype of an object too, also once written as JSON', () => {
    const catalog = compileCatalog(JSON.parse('{ "__proto__": "a", "constructor": "b" }') as Record<string, string>);

    expect(Object.entries(catalog)).toEqual([['__proto__', 'a'], ['constructor', 'b']]);
    expect(Object.entries(JSON.parse(JSON.stringify(catalog)) as object)).toEqual([['__proto__', 'a'], ['constructor', 'b']]);
  });

  it('fails a key that is no id of a message, which could stand for the exact text of another one', () => {
    expect(() => compileCatalog({ 'pay.fee': 'Costa {fee}', 'pay.fee=': 'Gratis' })).toThrow('"pay.fee=" is not a valid id of a message, which holds letters, digits and _ . : - only: remove it, or write the id its message has in the code');
    expect(() => compileCatalog({ '': '' })).toThrow('"" is not a valid id of a message');
    expect(() => compileCatalog({ 'a\u001b[2J\u009b1m': 'a' })).toThrow('"a\\u001b[2J\\u009b1m" is not a valid id of a message');
  });

  it('fails a translation that is no text, or not written in the format, naming its message', () => {
    expect(() => compileCatalog({ 'home.title': 4 as never })).toThrow('The translation of the message "home.title" is a text: write it as one, "home.title": "Ciao, {name}!"');
    expect(() => compileCatalog({ 'home.title': 'Ciao, {name' })).toThrow('home.title');
    expect(() => compileCatalog({ 'home.title': 'Ciao <b>Ada</b>' })).toThrow('<b> is no element');
  });
});

describe('compileMessage', () => {
  it('gives an empty text for a message of nothing', () => {
    expect(compileMessage([], 'a')).toBe('');
  });

  it('keeps the whitespace when it is asked to', () => {
    expect(compileMessage(parseMessage(' a  b ', 'a'), 'a', true)).toBe(' a  b ');
  });
});
