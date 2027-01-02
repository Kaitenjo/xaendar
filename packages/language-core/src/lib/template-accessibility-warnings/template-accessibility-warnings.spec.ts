import { createRegistry, parseTemplate } from '@xaendar/compiler';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { describe, expect, it } from 'vitest';
import { getAccessibilityWarnings } from './template-accessibility-warnings';

const registry = createRegistry([i18nExtension]);

/**
 * Gives the warnings of a template as the text they are reported on and their message.
 */
const warn = (source: string) => getAccessibilityWarnings(parseTemplate(source, registry), registry).map(({ span, message }) => [source.slice(span.start, span.end), message]);

/**
 * The end of the message on a click the keyboard cannot make.
 */
const UNREACHABLE = 'is out of reach of the keyboard: put a <button>';

describe('getAccessibilityWarnings', () => {
  it('gives the warnings in the order of the template', () => {
    expect(warn('<h2><img src="a.png" /></h2><button></button><img src="b.png" />').map(([text]) => text)).toEqual(['img', 'button', 'img']);
  });

  it.each([
    ['<img src="a.png" />', 'img', '<img> has no alt: a screen reader may read the name of its file. Describe the picture, alt="…", or write alt="" when it is decorative.'],
    ['<map name="a"><area href="/x" /></map>', 'area', '<area> has no alt: write where its link leads, alt="…".'],
    ['<input type="image" src="a.png" />', 'input', '<input type="image"> has no alt: write what it does, alt="…".'],
    ['<iframe src="/map"></iframe>', 'iframe', '<iframe> has no title: a screen reader cannot tell what it holds. Write title="…", or aria-hidden="true" when there is nothing to read.'],
    ['<iframe src="/map" title=""></iframe>', 'iframe', expect.stringContaining('has no title')],
    ['<a (click)="f()">Go</a>', 'a', '<a> without href is no link, and the keyboard does not reach it: write where it leads, href="…", or a <button> for an action.'],
    ['<a href="#">Go</a>', 'href="#"', 'href="#" leads nowhere: write the address of the link, "#top" for the top of the page, or a <button> for an action.'],
    ['<a href="javascript:void(0)">Go</a>', 'href="javascript:void(0)"', expect.stringContaining('leads nowhere')],
    ['<button type="button"><svg><path d="M0 0" /></svg></button>', 'button', '<button> has no text a screen reader can read: write one in it, or aria-label="…".'],
    ['<button type="button"><span aria-hidden="true">x</span> &nbsp;</button>', 'button', expect.stringContaining('has no text')],
    ['<button type="button" id="a"></button>', 'button', expect.stringContaining('has no text')],
    ['<a href="/x"><img src="x.png" alt="" /></a>', 'a', expect.stringContaining('<a> has no text')],
    ['<label>Name</label>', 'label', '<label> names no field: put the field inside it, or write its id, for="…".'],
    ['<h2></h2>', 'h2', '<h2> is empty, and a screen reader announces a heading without text: write its text, or take it away.'],
    ['<p tabindex="3">a</p>', 'tabindex="3"', 'tabindex="3" comes before everything else of the page, out of its order: write tabindex="0", or tabindex="{ 3 }" when it is meant.']
  ])('warns about %s', (source, text, message) => {
    expect(warn(source)).toEqual([[text, message]]);
  });

  it.each([
    '<img src="a.png" alt="" /><img src="a.png" alt="{ t() }" /><img src="a.png" aria-hidden="true" /><img src="a.png" title="x" /><img src="a.png" role="presentation" /><img src="a.png" @if (a) { alt="x" } />',
    '<img src="a.png" @@alt /><img src="a.png" *alt /><img is="my-img" src="a.png" /><my-img src="a.png" />',
    '<div aria-hidden="{ a }"><img src="a.png" /></div><div hidden><p><img src="a.png" /></p></div><area shape="default" /><input type="text" /><iframe title="{ t() }"></iframe>',
    '<a name="a"></a><a id="a"></a><a role="link" (click)="f()">a</a><a aria-current="page">a</a><a href="{ b }">a</a><a href="#top">a</a><svg><a (click)="f()"><text>a</text></a></svg>',
    '<ul tabindex="0" (keydown)="k()"><li><a (click)="f()">a</a></li></ul><app-tree><a (click)="f()">a</a></app-tree>',
    '<button>{ t() }</button><button><app-icon /></button><button>@if (a) { x }</button><button>@render t()</button><button><slot></slot></button><button title="x"><svg /></button>',
    '<button><svg><title>x</title></svg></button><button><img src="a.png" alt="x" /></button><button><i @@icon></i></button><button><svg aria-label="x" /></button><button>@plural (n) { @other { x } }</button>',
    '<label htmlFor="a">x</label><select><button><selectedcontent></selectedcontent></button></select>',
    '<label for="a">x</label><button id="a"></button><label>x <button></button></label><button @if (a) { aria-label="x" }></button><button @@tip></button>',
    '<label>x <input /></label><label>x @if (a) { <select></select> }</label><label>x <app-field /></label><label>x @render f()</label><label id="a">x</label><app-field><label>x</label></app-field>',
    '<h2>x</h2><h2><app-title /></h2><h2 aria-label="x"></h2><h2 role="presentation"></h2><p tabindex="0">a</p><p tabindex="-1">a</p><p tabindex="{ 3 }">a</p>'
  ])('says nothing of %s', source => {
    expect(warn(source)).toEqual([]);
  });

  it('warns about a picture without alt, not about the button it names', () => {
    expect(warn('<button><img src="a.png" /></button>').map(([text]) => text)).toEqual(['img']);
  });

  it('warns about what a hidden element shows at times', () => {
    expect(warn('<div hidden="{ a }"><img src="a.png" /></div><div hidden="until-found"><img src="a.png" /></div>')).toHaveLength(2);
  });
});

describe('getAccessibilityWarnings of the clicks', () => {
  it('warns about a click the keyboard cannot make', () => {
    expect(warn('<li (click)="f()">a</li>')).toEqual([['click', `(click) on <li> ${UNREACHABLE} inside it.`]]);
    expect(warn('<div tabindex="0" @if (a) { (dblclick)="f()" }>a</div>')).toEqual([['dblclick', `(dblclick) on <div> ${UNREACHABLE} inside it, or write role="presentation" when another control does the same.`]]);
    expect(warn('<img src="a.png" alt="a" (click)="f()" />')).toEqual([['click', `(click) on <img> ${UNREACHABLE} around it.`]]);
    expect(warn('<div contenteditable="false" (click)="f()">a</div>')).toHaveLength(1);
    expect(warn('<section role="region" (click)="f()"><p>a</p></section>')).toHaveLength(1);
  });

  it.each([
    '<button (click)="f()">a</button><dialog (click)="f()"><p>a</p></dialog><canvas (click)="f()"></canvas><app-row (click)="f()" /><slot (click)="f()"></slot>',
    '<div role="button" tabindex="0" (click)="f()">a</div><div role="{ r }" (click)="f()">a</div><div role="presentation" (click)="f()"></div><div aria-hidden="true" (click)="f()"></div>',
    '<div tabindex="0" (click)="f()" (keydown.enter)="f()">a</div><ul tabindex="0" (keydown)="k()"><li (click)="f()">a</li></ul><li @@row (click)="f()">a</li><ul @@rovingFocus><li (click)="f()">a</li></ul>',
    '<li (click)="f()"><p><button>a</button></p></li><ul (click)="f()"><li><app-row /></li></ul><div (click)="f()"><slot></slot></div><div (click)="f()">@render row()</div>',
    '<div popover (click)="f()">a</div><div contenteditable (click)="f()">a</div><div contenteditable="{ e() }" (click)="f()">a</div>',
    '<div (click)="$event.stopPropagation()">a</div><svg><g (click)="f()"></g></svg><div (mouseenter)="f()">a</div>'
  ])('says nothing of %s', source => {
    expect(warn(source)).toEqual([]);
  });

  it('checks the HTML of a <foreignObject>', () => {
    expect(warn('<svg><foreignObject><div (click)="f()">a</div></foreignObject></svg>')).toHaveLength(1);
  });
});

describe('getAccessibilityWarnings of ARIA', () => {
  it.each([
    ['aria-labeledby="a"', 'aria-labeledby', '"aria-labeledby" is no attribute of ARIA: a screen reader ignores it. Did you mean "aria-labelledby"?'],
    ['aria-tooltip="a"', 'aria-tooltip', '"aria-tooltip" is no attribute of ARIA: a screen reader ignores it.'],
    ['aria-expanded="yes"', 'yes', '"yes" is no value of aria-expanded: write true or false.'],
    ['aria-hidden', 'aria-hidden', '"" is no value of aria-hidden: write true or false.'],
    ['aria-live="loud"', 'loud', '"loud" is no value of aria-live: write off, polite or assertive.'],
    ['aria-relevant="text more"', 'text more', '"text more" is no value of aria-relevant: write additions, removals, text or all.'],
    ['aria-level="high"', 'high', '"high" is no value of aria-level: write a number.'],
    ['role="buton"', 'buton', '"buton" is no role of ARIA: a screen reader ignores it. Did you mean "button"?'],
    ['role="checkbox"', 'checkbox', 'role="checkbox" needs aria-checked, which a screen reader reads with it: write it, or use <input type="checkbox">.'],
    ['role="combobox"', 'combobox', 'role="combobox" needs aria-expanded, which a screen reader reads with it: write it.']
  ])('warns about %s', (attribute, text, message) => {
    expect(warn(`<div ${attribute}>a</div>`)).toEqual([[text, message]]);
  });

  it('warns about a field or a button written as a combobox without its state', () => {
    expect(warn('<input role="combobox" /><button role="combobox">a</button>')).toHaveLength(2);
  });

  it.each([
    '<div aria-expanded="{ a }" aria-label="" aria-level="2" aria-hidden="False" aria-relevant="additions text" attr.aria-foo="a">a</div><my-card aria-foo="a" role="b" />',
    '<div role="doc-note">a</div><div role="graphics-symbol img">a</div><span role="text">a</span><div role="{ r }">a</div><div role>a</div>',
    '<input role="combobox" list="a" /><button role="combobox" popovertarget="a">a</button><select role="combobox"></select>',
    '<div role="slider" @if (a) { aria-valuenow="1" }>a</div><div role="checkbox" @@check>a</div><input type="checkbox" role="switch" /><h3 role="heading">a</h3><div role="switch checkbox">a</div>'
  ])('says nothing of %s', source => {
    expect(warn(source)).toEqual([]);
  });
});
