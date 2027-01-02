import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import { assertNoTemplateMsg, findTemplateMsg } from './template-msg.utils';

const registry = createRegistry([i18nExtension]);

/**
 * Gives the texts of the template the problems are reported on.
 */
const found = (template: string) => findTemplateMsg(parseTemplate(template, registry), registry).map(({ span }) => template.slice(span.start, span.end));

describe('findTemplateMsg', () => {
  it('finds nothing in a template reading no msg of the package', () => {
    expect(found('<h1>{ msg`Hello` }</h1>')).toEqual([]);
    expect(found('@import { msg } from \'./tags\'\n<h1>{ msg`Hello` }</h1>')).toEqual([]);
    expect(found('@import { formatNumber } from \'@xaendar/i18n\'\n<h1 title="{ msg }">{ formatNumber(total()) }</h1>')).toEqual([]);
    expect(found('@import { * as i18n } from \'@xaendar/i18n\'\n<h1 title="{ other.msg }">{ i18n.formatNumber(total()) }</h1>')).toEqual([]);
  });

  it('finds the msg of every expression, wherever the template writes it', () => {
    const template = `@import { formatNumber, msg } from '@xaendar/i18n'
@let title = msg\`One\`;
<button title="{ msg\`Remove \${name()}\` }" class.on="{ msg }" (click)="save(msg({ id: 'saved' })\`Saved\`)">{ open() ? msg\`Close\` : 'x' }</button>
@if (msg) { <p>{ formatNumber(total()) }</p> }
@plural (msg) { @other { { count() } items } }`;

    expect(findTemplateMsg(parseTemplate(template, registry), registry)).toHaveLength(7);
    expect(found(template)).toEqual(Array.from({ length: 7 }, () => 'msg'));
  });

  it('finds the msg imported under another name, and the one read on the whole package', () => {
    expect(found('@import { msg as t } from \'@xaendar/i18n\'\n<h1>{ t`Hello` } { msg }</h1>')).toEqual(['t']);
    expect(found('@import { * as i18n } from \'@xaendar/i18n\'\n<h1>{ i18n.msg`Hello` }</h1>')).toEqual(['i18n.msg']);
  });

  it('finds msgPlural too, and tells to write a @plural', () => {
    const template = '@import { msgPlural as p } from \'@xaendar/i18n\'\n@import { * as i18n } from \'@xaendar/i18n\'\n<h1 title="{ p(1, { other: `x` }) }">{ i18n.msgPlural(1, { other: `x` }) }</h1>';

    expect(found(template)).toEqual(['p', 'i18n.msgPlural']);
    expect(findTemplateMsg(parseTemplate(template, registry), registry)[0].message).toContain('msgPlural marks a plural of the code, and the ones a template writes are neither extracted nor translated. Write a @plural block');
  });

  it('leaves out a variable of the template with the name of the import', () => {
    expect(found('@import { msg } from \'@xaendar/i18n\'\n@for (msg of messages(); track msg) { <p>{ msg }</p> }\n<p>{ msg`Hello` }</p>')).toEqual(['msg']);
    expect(found('@import { * as i18n } from \'@xaendar/i18n\'\n@for (i18n of messages(); track i18n) { <p>{ i18n.msg }</p> }')).toEqual([]);
  });
});

describe('assertNoTemplateMsg', () => {
  it('throws on the first msg, telling where to write it', () => {
    const template = '@import { msg } from \'@xaendar/i18n\'\n<h1>{ msg`Hello` }</h1><p>{ msg`Bye` }</p>';
    const start = template.indexOf('msg`Hello');

    expect(() => assertNoTemplateMsg(parseTemplate(template, registry), registry)).toThrow(expect.objectContaining({
      message: 'msg marks a message of the code, and the ones a template writes are neither extracted nor translated. Write it in a getter or a method of the component and read that in the template, or mark the text with i18n',
      cause: { start, end: start + 3 }
    }));
  });

  it('accepts a template with no msg', () => {
    expect(() => assertNoTemplateMsg(parseTemplate('<h1 i18n>Hello</h1>', registry), registry)).not.toThrow();
  });
});
