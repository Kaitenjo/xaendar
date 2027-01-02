import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import type { Span } from '../../../types/span.type';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { checkNesting } from './nesting.utils';

/**
 * Checks a template, returning for each error the text of the template it points to and its message.
 */
const check = (template: string) => checkNesting(parseTemplate(template)).map(({ message, cause }) => [template.slice((cause as Span).start, (cause as Span).end), message]);

/**
 * The elements the comparison with the parsers writes in one another.
 */
const TAGS = 'a abbr address article aside b blockquote button canvas caption code col colgroup dd details dialog div dl dt em fieldset figcaption figure footer form h1 h2 h6 header hgroup hr img input label legend li main menu nav object ol optgroup option p pre search section select slot span summary table tbody td tfoot th thead tr ul x-c'.split(' ');

/**
 * The parts of a table.
 */
const PARTS = 'caption col colgroup tbody td tfoot th thead tr';

/**
 * What the parsers of Chromium, Firefox and WebKit do not keep right inside each element, `others` for the elements with
 * no line of their own: read from a declarative shadow root of a page with a doctype, each pair written as the server
 * writes it.
 */
const LOST: Readonly<Record<string, string>> = {
  a: `a ${PARTS}`,
  button: `button ${PARTS}`,
  dd: `dd dt ${PARTS}`,
  dt: `dd dt ${PARTS}`,
  h1: `h1 h2 h6 ${PARTS}`,
  h6: `h1 h2 h6 ${PARTS}`,
  li: `li ${PARTS}`,
  option: `optgroup option ${PARTS}`,
  p: `address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h6 header hgroup hr li main menu nav ol p pre search section summary table ul ${PARTS}`,
  select: `input select ${PARTS}`,
  table: TAGS.filter(tag => !['caption', 'colgroup', 'tbody', 'tfoot', 'thead'].includes(tag)).join(' '),
  tbody: TAGS.filter(tag => tag !== 'tr').join(' '),
  tr: TAGS.filter(tag => tag !== 'td' && tag !== 'th').join(' '),
  colgroup: TAGS.filter(tag => tag !== 'col').join(' '),
  others: PARTS
};

/**
 * The elements without content, which hold nothing.
 */
const VOID = new Set(['col', 'hr', 'img', 'input']);

describe('checkNesting', () => {
  it.each(TAGS.filter(tag => !VOID.has(tag)))('refuses in <%s> what the parsers of the browsers do not keep there, and nothing else', parent => {
    const same: Readonly<Record<string, string>> = { h2: 'h1', thead: 'tbody', tfoot: 'tbody' };
    const lost = new Set((LOST[same[parent] ?? parent] ?? LOST.others).split(' '));
    const refused = TAGS.filter(child => check(`<${parent}><${child}${VOID.has(child) ? ' />' : `></${child}>`}</${parent}>`).length);

    expect(refused).toEqual(TAGS.filter(child => lost.has(child)));
  });

  it.each([
    ['<table><tr></tr></table>', 'tr', '<tr> cannot be written right inside <table>: the browser moves it. Write it inside a <tbody>'],
    ['<table><tbody><td></td></tbody></table>', 'td', '<td> cannot be written right inside <tbody>: the browser moves it. Write it inside a <tr>'],
    ['<div><tr></tr></div>', 'tr', '<tr> cannot be written right inside <div>: the browser does not keep it there. Write it inside a <tbody>'],
    ['<table><div></div></table>', 'div', '<div> cannot be written right inside <table>: the browser moves it out of the table. Write it inside a <td>, or before the <table>'],
    ['<tr><b></b></tr>', 'b', '<b> cannot be written right inside <tr>: the browser moves it out of the table. Write it inside a <td>'],
    ['<tr><x-cell></x-cell></tr>', 'x-cell', '<x-cell> cannot be written right inside <tr>: the browser moves it out of the table. Write it inside a <td>'],
    ['<tr>{ a }</tr>', 'a', 'A text cannot be written right inside <tr>: the browser moves it out of the table. Write it inside a <td>'],
    ['<tbody>Empty</tbody>', 'Empty', 'A text cannot be written right inside <tbody>: the browser moves it out of the table. Write it inside a <td> of a <tr>'],
    ['<p><div></div></p>', 'div', '<div> cannot be written inside <p>: the browser closes the <p> before it. Write a <div> in place of the <p>'],
    ['<a><b><a></a></b></a>', 'a', '<a> cannot be written inside <a>: the browser closes the <a> before it. Write one after the other'],
    ['<select><input /></select>', 'input', '<input> cannot be written inside <select>: the browser closes the <select> before it. Write it beside the <select>'],
    ['<li><div><li></li></div></li>', 'li', '<li> cannot be written inside <li>: the browser closes the <li> before it. Write it inside a <ul> or an <ol> of its own'],
    ['<dt><dd></dd></dt>', 'dd', '<dd> cannot be written inside <dt>: the browser closes the <dt> before it. Write it inside a <dl> of its own'],
    ['<h1><h2></h2></h1>', 'h2', '<h2> cannot be written inside <h1>: the browser closes the <h1> before it. Write one after the other'],
    ['<option><option></option></option>', 'option', '<option> cannot be written inside <option>: the browser closes the <option> before it. Write one after the other']
  ])('says what to write in place of %s, on the name of the element', (template, written, message) => {
    expect(check(template)).toEqual([[written, message]]);
  });

  it.each([
    ['a table with its parts', '<table><caption>x</caption><colgroup><col /></colgroup><thead><tr><th>x</th></tr></thead><tbody>@for (r of rows; track r) { <tr><td><div>{ r }</div></td></tr> } @empty { <tr><td>-</td></tr> }</tbody></table>'],
    ['what a table may hold', '<table> <template><div></div></template> <tbody><input type="HIDDEN" /></tbody></table>'],
    ['the top of a template, whose place is not known', '<tr><td>x</td></tr>'],
    ['the template a component places', '<table><tbody><template row()><tr></tr></template></tbody></table><p><template cell()><div></div></template></p>'],
    ['what a <button> or a cell stop', '<p><button><div></div></button></p><li><ul><li></li></ul></li><a><select></select></a>'],
    ['the HTML of an SVG, and its own elements', '<p><svg><title>x</title><foreignObject><div></div></foreignObject><a><a></a></a></svg></p>'],
    ['the headings with something between', '<h1><span><h2></h2></span></h1>'],
    ['what the server does not write', '<p>@client { <div></div> } @defer { <div></div> } @loading { <div></div> } @error (e) { <div></div> }</p>']
  ])('accepts %s', (_description, template) => {
    expect(check(template)).toEqual([]);
  });

  it.each([
    ['a @placeholder of a @client', '<p>@client { } @placeholder { <div></div> }</p>'],
    ['a @placeholder of a @defer', '<p>@defer { } @placeholder { <div></div> }</p>'],
    ['the branches of an @if', '<p>@if (a) { <b></b> } @else if (b) { <i></i> } @else { <div></div> }</p>'],
    ['a @case', '<p>@switch (a) { @case (1) { <div></div> } }</p>'],
    ['the content given to a component', '<p><x-a><div></div></x-a></p>'],
    ['a <template> of its own', '<template row()><p><div></div></p></template>'],
    ['the HTML of an SVG', '<svg><foreignObject><p><div></div></p></foreignObject></svg>']
  ])('looks into %s', (_description, template) => {
    expect(check(template).map(([written]) => written)).toEqual(['div']);
  });

  it.each([
    ['<select><optgroup><hr /></optgroup></select>', ['hr']],
    ['<select><optgroup><optgroup></optgroup></optgroup></select>', ['optgroup']],
    ['<select><li><option></option></li></select>', ['option']],
    ['<ruby><rt><rp></rp></rt></ruby>', ['rp']],
    ['<ruby><p><rt></rt></p></ruby>', ['rt']],
    ['<ruby><optgroup><rt></rt></optgroup></ruby>', ['rt']],
    ['<select><optgroup><option></option></optgroup><hr /></select>', []],
    ['<select><div><option></option></div></select>', []],
    ['<datalist><li><option></option></li></datalist>', []],
    ['<p><rt></rt></p>', []]
  ])('refuses a part of a <select> or of a <ruby> only where it closes the element it is in: %s', (template, refused) => {
    expect(check(template).map(([written]) => written)).toEqual(refused);
  });

  it('looks into the blocks of the extensions', () => {
    const registry = createRegistry([fakeExtension]);

    expect(checkNesting(parseTemplate('<p>@shout (a) { <div></div> } @other { <div></div> }</p>', registry), registry)).toHaveLength(2);
  });

  it('reports only the outermost element, going on with what it holds and what follows it', () => {
    expect(check('<p><div><ul></ul><table><tr></tr></table></div><hr /></p>').map(([written]) => written)).toEqual(['div', 'tr', 'hr']);
  });
});
