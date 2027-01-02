import { describe, expect, it } from 'vitest';
import type { XliffUnit } from '../../types/xliff-unit.type';
import { fromXliff, toXliff } from './xliff.utils';

const OPTIONS = { sourceLocale: 'en', targetLocale: 'it' };

/**
 * Writes the units and reads them back.
 */
function roundTrip(units: readonly XliffUnit[]): readonly XliffUnit[] {
  return fromXliff(toXliff(units, OPTIONS)).units;
}

/**
 * Wraps units written by hand in an XLIFF 2.0 file.
 */
function file(units: string, attributes = 'version="2.0" srcLang="en" trgLang="it"'): string {
  return `<?xml version="1.0"?><xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" ${attributes}><file id="f1">${units}</file></xliff>`;
}

describe('toXliff', () => {
  it('writes a message with its inline codes, its translation and its notes', () => {
    expect(toXliff([{
      id: 'home.greeting',
      source: 'Hello, {user_name}! <1>Open</1><2/> \\{x\\}',
      target: 'Ciao, {user_name}! <1>Apri</1><2/>',
      description: 'Shown <after> the login',
      meaning: 'title',
      locations: ['src/home.xd.component.html:3', 'src/app.ts:10']
    }], { ...OPTIONS, original: 'locale/messages.en.json' })).toBe([
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="it">',
      '  <file id="f1" original="locale/messages.en.json">',
      '    <unit id="home.greeting">',
      '      <notes>',
      '        <note category="description">Shown &lt;after&gt; the login</note>',
      '        <note category="meaning">title</note>',
      '        <note category="location">src/home.xd.component.html:3</note>',
      '        <note category="location">src/app.ts:10</note>',
      '      </notes>',
      '      <segment state="translated">',
      '        <source xml:space="preserve">Hello, <ph id="user_name" equiv="user_name" disp="{user_name}"/>! <pc id="1" dispStart="&lt;1>" dispEnd="&lt;/1>">Open</pc><ph id="2" equiv="2" disp="&lt;2/>" type="other" subType="xd:element"/> {x}</source>',
      '        <target xml:space="preserve">Ciao, <ph id="user_name" equiv="user_name" disp="{user_name}"/>! <pc id="1" dispStart="&lt;1>" dispEnd="&lt;/1>">Apri</pc><ph id="2" equiv="2" disp="&lt;2/>" type="other" subType="xd:element"/></target>',
      '      </segment>',
      '    </unit>',
      '  </file>',
      '</xliff>',
      ''
    ].join('\n'));
  });

  it('shows the expression and the tag behind each placeholder, whose names it reads back', () => {
    const unit: XliffUnit = { id: 'paid', source: 'Paid {paid} {paid}<1/> <2>invoice</2> {other}', target: '<2>fattura</2><1/> {paid} {other}' };
    const xml = toXliff([{
      ...unit,
      placeholders: [
        { name: 'paid', kind: 'interpolation', expression: 'formatCurrency(\n  paid, \'EUR\')' },
        { name: '1', kind: 'element', tag: 'br', empty: true },
        { name: '2', kind: 'element', tag: 'a', empty: false }
      ]
    }], OPTIONS);

    expect(xml).toContain('Paid <ph id="paid" equiv="paid" disp="{formatCurrency( paid, \'EUR\')}"/> <ph id="paid.copy2" copyOf="paid" equiv="paid" disp="{formatCurrency( paid, \'EUR\')}"/><ph id="1" equiv="1" disp="&lt;br/>" type="other" subType="xd:element"/> <pc id="2" dispStart="&lt;a>" dispEnd="&lt;/a>">invoice</pc> <ph id="other" equiv="other" disp="{other}"/>');
    expect(xml).toContain('<pc id="2" dispStart="&lt;a>" dispEnd="&lt;/a>">fattura</pc>');
    expect(xml).not.toContain('<notes>');
    expect(fromXliff(xml).units).toEqual([unit]);
  });

  it('lists in a note what the placeholders of a plural or a select stand for', () => {
    const unit: XliffUnit = { id: 'cart', source: '{count, plural, one {<1>One</1>} other {{count} items}}', description: 'The cart' };
    const xml = toXliff([{
      ...unit,
      placeholders: [
        { name: 'count', kind: 'interpolation', expression: 'items().length < 9' },
        { name: '1', kind: 'element', tag: 'b', empty: false }
      ]
    }], OPTIONS);

    expect(xml).toContain('<note category="placeholders">{count}: items().length &lt; 9\n&lt;e1&gt;: &lt;b&gt;</note>');
    expect(fromXliff(xml).units).toEqual([unit]);
  });

  it('writes a message with no translation as initial, with no target and no notes', () => {
    const xml = toXliff([{ id: 'a', source: 'A' }, { id: 'b', source: 'B', target: '' }], OPTIONS);

    expect(xml).toContain('<segment state="initial">');
    expect(xml).not.toContain('<target');
    expect(xml).not.toContain('<notes>');
    expect(xml).not.toContain('original');
  });

  it('writes a placeholder written again as a copy of the first', () => {
    expect(toXliff([{ id: 'a', source: '{n} and {n} and {n}' }], OPTIONS)).toContain('<ph id="n" equiv="n" disp="{n}"/> and <ph id="n.copy2" copyOf="n" equiv="n" disp="{n}"/> and <ph id="n.copy3" copyOf="n" equiv="n" disp="{n}"/>');
  });

  it('writes no id twice, whatever the placeholders are called', () => {
    const source = '{a} {a} {a_copy2} {a.copy2} <1>x</1>';
    const xml = toXliff([{ id: 'u', source }], OPTIONS);

    expect([...xml.matchAll(/<p[hc] id="([^"]*)"/g)].map(([, id]) => id)).toEqual(['a', 'a.copy2', 'a_copy2', 'a_x2E_copy2', '1']);
    expect(fromXliff(xml).units).toEqual([{ id: 'u', source }]);
  });

  it('writes the ids of the placeholders with the characters every tool accepts, and reads their names back', () => {
    const source = 'Row {$index} {$index} {prénom} {_x24_} {_x24$} {user_name} {𠮷}';
    const xml = toXliff([{ id: 'a', source }], OPTIONS);

    expect(xml).toContain('<ph id="_x24_index" equiv="$index" disp="{$index}"/> <ph id="_x24_index.copy2" copyOf="_x24_index" equiv="$index" disp="{$index}"/> <ph id="pr_xE9_nom" equiv="prénom" disp="{prénom}"/>');
    for (const [, id] of xml.matchAll(/ (?:id|copyOf)="([^"]*)"/g)) {
      expect(id).toMatch(/^[\w.:-]+$/);
    }
    expect(fromXliff(xml).units).toEqual([{ id: 'a', source }]);
    expect(fromXliff(file('<unit id="a"><segment><source><ph id="$index"/><ph id="_xFFFFFF_"/></source></segment></unit>')).units[0].source).toBe('{$index}{_xFFFFFF_}');
  });

  it('writes a plural or a select as the ICU text of a unit of type xd:icu', () => {
    const xml = toXliff([{ id: 'cart', source: '{n, plural, one {<1>One</1> \\{x\\}} other {{n} items}}', target: '{n, plural, one {Uno} other {{n} C# d\'uso}}' }], OPTIONS);

    expect(xml).toContain('<unit id="cart" type="xd:icu">');
    expect(xml).toContain('<source xml:space="preserve">{n, plural, one {&lt;e1&gt;One&lt;/e1&gt; \'{\'x\'}\'} other {{n} items}}</source>');
    expect(xml).toContain('<target xml:space="preserve">{n, plural, one {Uno} other {{n} C\'#\' d\'\'uso}}</target>');
  });

  it('keeps a message that is not in the format of the catalogs as text, and does not read its target', () => {
    const xml = toXliff([{ id: 'a', source: 'a {b', target: 'c {d' }], OPTIONS);

    expect(xml).toContain('type="xd:icu"');
    expect(xml).toContain('<target xml:space="preserve">c {d</target>');
  });

  it('writes the characters of the text XML cannot hold as <cp/>, and escapes the attributes', () => {
    const xml = toXliff([{ id: 'a"b', source: 'a\u0001\r<b>' }], { sourceLocale: 'en"', targetLocale: 'it' });

    expect(xml).toContain('srcLang="en&quot;"');
    expect(xml).toContain('<unit id="a&quot;b" type="xd:icu">');
    expect(xml).toContain('a<cp hex="0001"/>&#13;');
  });

  it('throws for a target that is not in the format of the catalogs, or holds a plural its source has not', () => {
    expect(() => toXliff([{ id: 'a', source: 'A', target: 'B {' }], OPTIONS)).toThrow('The message "a" is not valid');
    expect(() => toXliff([{ id: 'a', source: 'A', target: '{n, select, x {X} other {Y}}' }], OPTIONS)).toThrow('The target of "a" holds a select its source has not');
  });
});

describe('fromXliff', () => {
  it('reads the languages and the units', () => {
    expect(fromXliff(file('<unit id="a"><segment><source>Hello</source><target>Ciao</target></segment></unit>'))).toEqual({
      sourceLocale: 'en',
      targetLocale: 'it',
      units: [{ id: 'a', source: 'Hello', target: 'Ciao' }],
      problems: []
    });
  });

  it('skips what a file holds besides units, groups and files', () => {
    const xml = '<xliff version="2.0" srcLang="en"><file id="1"><skeleton href="a"/><notes><note>N</note></notes><unit id="a"><segment><source>A</source></segment></unit></file></xliff>';

    expect(fromXliff(xml).units).toEqual([{ id: 'a', source: 'A' }]);
  });

  it('reads a file with no trgLang, a unit with no target, and the units of the files and the groups, in order', () => {
    const xml = '<xliff version="2.1" srcLang="en"><file id="1"><unit id="a"><segment><source>A</source></segment></unit><group id="g"><unit id="b"><segment><source>B</source></segment></unit></group><unit id="c"><segment><source>C</source></segment></unit></file><file id="2"><unit id="d"><segment><source>D</source></segment></unit></file></xliff>';

    expect(fromXliff(xml)).toEqual({
      sourceLocale: 'en',
      targetLocale: undefined,
      units: ['a', 'b', 'c', 'd'].map(id => ({ id, source: id.toUpperCase() })),
      problems: []
    });
  });

  it('reads the inline codes of a tool: the ids of the copies, mrk, cp, and the escapes of the text', () => {
    const xml = file('<unit id="a"><segment><source>Hi <ph id="1" equiv="n"/> {x}</source><target>Ciao <mrk id="m" type="term"><pc id="2">a <ph id="x" copyOf="n"/> &lt;<cp hex="0001"/></pc></mrk> <ph id="p" subType="xd:element"/></target></segment></unit>');

    expect(fromXliff(xml).units).toEqual([{ id: 'a', source: 'Hi {1} \\{x\\}', target: 'Ciao <2>a {n} \\<\u0001</2> <p/>' }]);
  });

  it('reads the notes, the unknown categories and the elements of other modules skipped', () => {
    const xml = file('<unit id="a"><notes><note category="description">D</note><note category="meaning">M</note><note category="location">f:1</note><note category="location">g:2</note><note category="other">O</note><note>N</note></notes><mtc:matches xmlns:mtc="x"><mtc:match><source>X</source></mtc:match></mtc:matches><segment><source>A</source></segment></unit>');

    expect(fromXliff(xml).units).toEqual([{ id: 'a', source: 'A', description: 'D', meaning: 'M', locations: ['f:1', 'g:2'] }]);
  });

  it('joins the segments of a unit, with a target only when every one has it', () => {
    const both = file('<unit id="a"><segment><source>A </source><target>X </target></segment><segment><source>B</source><target>Y</target></segment></unit>');
    const one = file('<unit id="a"><segment><source>A </source><target>X </target></segment><segment><source>B</source></segment></unit>');

    expect(fromXliff(both).units).toEqual([{ id: 'a', source: 'A B', target: 'X Y' }]);
    expect(fromXliff(one).units).toEqual([{ id: 'a', source: 'A B' }]);
  });

  it('joins the ignorables between the segments, whose source is the target they have not', () => {
    const xml = file('<unit id="a"><ignorable/><segment><source>One.</source><target>Uno.</target></segment><ignorable><source> </source></ignorable><segment><source>Two.</source><target>Due.</target></segment><ignorable><source>\n</source><target>!</target></ignorable></unit>');

    expect(fromXliff(xml).units).toEqual([{ id: 'a', source: 'One. Two.\n', target: 'Uno. Due.!' }]);
  });

  it('writes the targets in their order, the sources in the one of the file', () => {
    const xml = file('<unit id="a"><segment><source>One.</source><target order="3">Primo.</target></segment><ignorable><source> </source></ignorable><segment><source>Two.</source><target order="1">Secondo.</target></segment></unit>');

    expect(fromXliff(xml).units).toEqual([{ id: 'a', source: 'One. Two.', target: 'Secondo. Primo.' }]);
  });

  it('reads the elements and the annotations a tool split between the segments', () => {
    const xml = file('<unit id="a"><segment><source>Now <sc id="1"/>read. <sc id="s" copyOf="_x24_x"/><sm id="m"/>It</source></segment><segment><source><mrk id="n"> is</mrk><ec startRef="s"/><em startRef="m"/> short.<ec startRef="1"/></source></segment></unit>');

    expect(fromXliff(xml)).toMatchObject({ units: [{ id: 'a', source: 'Now <1>read. <$x>It is</$x> short.</1>' }], problems: [] });
  });

  it('reads the text of a unit of type xd:icu by the rules of ICU, <cp/> included, once its segments are joined', () => {
    const xml = file(`<unit id="a" type="xd:icu"><segment><source>{n, plural, one {a '{x}' &lt;1&gt;} other {d'</source></segment><segment><source><sm id="m"/>'b <mrk id="k">#</mrk> <cp hex="1F600"/>}}</source></segment></unit>`);

    expect(fromXliff(xml).units[0].source).toBe("{n, plural, one {a \\{x\\} <1>} other {d'b {n} 😀}}");
  });

  it('reads back what toXliff wrote, whatever the message', () => {
    const units: XliffUnit[] = [
      { id: 'plain', source: 'Hello', target: 'Ciao' },
      { id: 'untranslated', source: 'Only the source' },
      { id: 'escapes', source: 'a \\\\ \\{ \\} \\< > & " \' b', target: 'c \\\\ \\{ \\} \\< > & " \' d' },
      { id: 'arguments', source: 'Hi {user_name}, {n} and {n}', target: '{n} {n} {user_name} {n}', description: 'D <&>', meaning: 'M' },
      { id: 'elements', source: '<1>a <2>b</2> {x}</1><3/> c', target: '<3/><1><2>b</2> a {x}</1>' },
      { id: 'whitespace', source: '  a \n\t b\r\n ', target: ' \n x ' },
      { id: 'controls', source: 'a\u0001\u0008\uFFFEb 😀', target: '\u0002' },
      { id: 'plural', source: '{n, plural, =0 {none} one {\\{x\\} <1>one</1>} other {{n} items, <1>{t}</1>}}', target: '{n, plural, one {\\<uno} other {{n} articoli}}', locations: ['a.html:1'] },
      { id: 'select', source: '{g, select, female {She} other {They}}', target: '{g, select, other {Loro}}' },
      { id: 'invalid-source', source: 'a {b', target: 'c }' },
      { id: 'empty', source: '' }
    ];

    expect(roundTrip(units)).toEqual(units);
  });

  it('refuses a file that is not XLIFF 2.0, naming what is wrong', () => {
    expect(() => fromXliff('<a/>')).toThrow('Not an XLIFF file: the root element is <a>, not <xliff>');
    expect(() => fromXliff('<xliff version="1.2"><file/></xliff>')).toThrow('Not an XLIFF 2.0 file: its version is "1.2". Export the file as XLIFF 2.0');
    expect(() => fromXliff('<xliff/>')).toThrow('its version is missing');
    expect(() => fromXliff('<xliff version="2.0"/>')).toThrow('has no srcLang');
    expect(() => fromXliff('<xliff version="2.0" srcLang="en"')).toThrow('Invalid XML');
  });

  it('refuses a document type declaration, so that no entity is ever expanded', () => {
    expect(() => fromXliff('<!DOCTYPE xliff [<!ENTITY x SYSTEM "file:///etc/passwd">]><xliff version="2.0" srcLang="en"><file id="f"><unit id="a"><segment><source>&x;</source></segment></unit></file></xliff>')).toThrow('a document type declaration or an entity declaration is not allowed');
  });

  it('leaves out a unit that cannot be read, telling why, and reads the others', () => {
    const problemOf = (unit: string): string => {
      const { units, problems } = fromXliff(file(`${unit}<unit id="good"><segment><source>A</source></segment></unit>`));
      expect(units).toEqual([{ id: 'good', source: 'A' }]);
      expect(problems).toHaveLength(1);
      return problems[0];
    };
    const problemOfSource = (source: string, attributes = ''): string => problemOf(`<unit id="a"${attributes}><segment><source>${source}</source></segment></unit>`);

    expect(problemOf('<unit><segment><source>A</source></segment></unit>')).toContain('A <unit> of the XLIFF file has no id');
    expect(problemOf('<unit id="a"/>')).toContain('The unit "a" of the XLIFF file has no <source>');
    expect(problemOf('<unit id="a"><segment/></unit>')).toContain('The unit "a" of the XLIFF file has no <source>');
    expect(problemOf('<unit id="a"><ignorable><source> </source></ignorable></unit>')).toContain('The unit "a" of the XLIFF file has no <source>');
    expect(problemOfSource('<ph/>')).toContain('A <ph> in the source of the unit "a" has no id');
    expect(problemOfSource('<sc/>')).toContain('A <sc> in the source of the unit "a" has no id');
    expect(problemOfSource('<ec isolated="yes" id="1"/>')).toContain('An <ec> in the source of the unit "a" ends no <sc> of the unit');
    expect(problemOfSource('<fs:b/>')).toContain('The source of the unit "a" holds <fs:b>, which a message has no place for');
    expect(problemOfSource('A<cp/>')).toContain('A <cp> in the source of the unit "a" has no valid hex');
    expect(problemOfSource('A<cp hex="110000"/>')).toContain('has no valid hex');
    expect(problemOfSource('<ph id="x"/>', ' type="xd:icu"')).toContain('holds <ph>, but the message is an ICU message');
  });
});
