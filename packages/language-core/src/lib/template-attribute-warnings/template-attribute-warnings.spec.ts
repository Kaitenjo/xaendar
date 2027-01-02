import { type ComponentOrDirectiveMetadata, parseTemplate } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import { getTemplateLintWarnings } from '../template-lint-warnings/template-lint-warnings';

const card = { type: 'component', className: 'UserCard', selector: 'user-card', properties: new Map(['userName', 'side', 'className', 'variable', 'maxLength', 'tabIndex'].map(name => [name, {}])) } as unknown as ComponentOrDirectiveMetadata;

/**
 * Gives the warnings of a template as the text they are reported on and their message.
 */
const warn = (source: string) => getTemplateLintWarnings(parseTemplate(source), [card]).map(({ span, message }) => [source.slice(span.start, span.end), message]);

describe('checkAttributeNames', () => {
  it('warns about an attribute of a component resembling an input, in a branch too', () => {
    expect(warn('<user-card user-name="{ name() }" @if (a) { usrName="b" } />')).toEqual([
      ['user-name', '"user-name" is not an input of UserCard. Did you mean "userName"? To write the attribute, use attr.user-name.'],
      ['usrName', '"usrName" is not an input of UserCard. Did you mean "userName"? To write the attribute, use attr.usrName.']
    ]);
  });

  it('warns about an attribute of some elements of HTML written for the input it differs from by the case', () => {
    expect(warn('<user-card maxlength="3" tabindex="0" />')).toEqual([['maxlength', '"maxlength" is not an input of UserCard. Did you mean "maxLength"? To write the attribute, use attr.maxlength.']]);
  });

  it('leaves the other attributes of a component to the stylesheets', () => {
    expect(warn('<user-card className="a" size="s" class="a" variant="b" data-side="c" aria-label="d" attr.user-name="e" tone="f" /><other-card user-name="a" titel="b" />')).toEqual([]);
  });

  it('warns about a mistyped attribute of an HTML element', () => {
    expect(warn('<input placehodler="x" readony />')).toEqual([
      ['placehodler', '"placehodler" is no attribute of <input>. Did you mean "placeholder"? To keep the name, use attr.placehodler.'],
      ['readony', expect.stringContaining('Did you mean "readonly"?')]
    ]);
    expect(warn('<p titel="a" tab-index="0"></p><form acceptCharset="utf-8"></form>').map(([, message]) => /mean "(.*)"/.exec(message)![1])).toEqual(['title', 'tabindex', 'accept-charset']);
  });

  it('leaves alone the names of HTML, in any case and on any element, and the ones resembling none of the element', () => {
    expect(warn('<div tabIndex="0" colspan="2" row="1" lane="2" titel tile="b" valign="top" attr.clas="a" title.x="b" date-time="c" on-screen="d" data-titel="e" state="f" stale="g" glass="h"></div>')).toEqual([]);
  });

  it.each([
    ['className="a"', 'className', '"className" is no attribute of HTML: write class.'],
    ['innerHTML="{ a }"', 'innerHTML', '"innerHTML" is no attribute of HTML: write @@innerHtml(html="{ … }") of @xaendar/directives.'],
    ['onClick="a()"', 'onClick', '"onClick" is no listener: write (click)="…".'],
    ['onDoubleClick="a()"', 'onDoubleClick', expect.stringContaining('write (dblclick)="…".')],
    ['v-on:click.stop="a"', 'v-on:click.stop', '"v-on:click.stop" is written as in Vue: write (click)="…".'],
    [':title="a"', ':title', '":title" is written as in Vue: write title="{ … }".'],
    ['v-bind:title="a"', 'v-bind:title', expect.stringContaining('write title="{ … }".')],
    ['v-if="a"', 'v-if', '"v-if" is a directive of Vue, which does nothing here: write a block, @if (condition) { … }.'],
    ['v-show="a"', 'v-show', expect.stringContaining('write hidden="{ !condition }".')],
    ['ng-hide="a"', 'ng-hide', expect.stringContaining('write hidden="{ condition }".')],
    ['ng-repeat="a"', 'ng-repeat', '"ng-repeat" is a directive of Angular, which does nothing here: write a block, @for (item of items(); track item.id) { … }.'],
    ['ngModel', 'ngModel', expect.stringContaining('@@fieldValue')]
  ])('tells what to write in place of %s', (attribute, name, message) => {
    expect(warn(`<p ${attribute}></p>`)).toEqual([[name, message]]);
  });

  it('leaves to the type-check a value bound to an event handler, and alone a name kept with attr. and a mark for a stylesheet', () => {
    expect(warn('<p onClick="{ a }" attr.v-if="b" v-align="c"></p><p onclick="c()"></p>')).toEqual([]);
  });
});
