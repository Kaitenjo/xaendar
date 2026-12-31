import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-unsafe-html', code).messages.map(([text]) => text);

describe('no-unsafe-html', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['body.innerHTML = html;', ['html']],
    ['body[\'outerHTML\'] = html;', ['html']],
    ['body.innerHTML += `<b>${html}</b>`;', ['`<b>${html}</b>`']],
    ['body.insertAdjacentHTML(\'beforeend\', \'<b>\' + html);', ['\'<b>\' + html']],
    ['document.createRange().createContextualFragment(html);', ['html']],
    ['document.write(html);', ['html']],
    ['document.writeln(\'<b>\', html, \'</b>\', body.title);', ['html', 'body.title']],
    ['document.write(...[html]);', ['...[html]']],
    ['window.open()?.document.write(html);', ['html']],
    ['(document as Document | null)?.write(html);', ['html']],
    ['document.createElement(\'iframe\').setAttribute(\'srcdoc\', html);', ['html']],
    ['const name = \'SrcDoc\'; body.querySelector(\'iframe\')!.setAttribute(name, `<b>${html}`);', ['`<b>${html}`']],
    ['class Frame extends HTMLElement { public show(): void { this.setAttribute(\'srcdoc\', html); } }', ['html']],
    ['trustHtml(html);', ['html']],
    ['body.innerHTML = body.title || \'\';', ['body.title || \'\'']],
    ['body.innerHTML = body.hidden ? html : \'\';', ['body.hidden ? html : \'\'']],
    ['const read = () => html; body.innerHTML = read();', ['read()']],
    ['let text = \'<b>\'; text += html; body.innerHTML = text;', ['text']],
    ['const text = html; body.innerHTML = text;', ['text']],
    ['const text: string = text + html; body.innerHTML = text;', ['text']],
    ['const text = html, count = (text && 1) as number; body.innerHTML = count + text;', ['count + text']]
  ])('reports a text that may hold anything: %s', (code, reported) => {
    expect(report('declare const html: string; const body = document.body; ' + code)).toEqual(reported);
  });

  it.each([
    'sanitizeRichText', 'escapeHtml', 'escapeHTML', 'htmlEscape', 'HTMLEscape', 'escape_html', '_escape', 'lib.escape', 'lib.sanitize', 'sanitizeHtmlFile'
  ])('takes %s for a function cleaning the text', name => {
    expect(report(`declare const html: string, lib: any, ${name.replace('lib.', '')}: any; document.body.innerHTML = ${name}(html);`)).toEqual([]);
  });

  it.each([
    'unescapeHtml', 'htmlUnescape', 'unEscapeHtml', 'un_escape', 'lib.unescape', 'unsanitized', 'noEscape', 'skipSanitizer', 'not_sanitized', 'escapeMarkdown', 'escapeRegExp', 'escapeStringRegexp', 'sanitizeUrl', 'sanitizeURL',
    'sanitizeFileName', 'sanitizeFilename', 'CSS.escape', 'window.CSS.escape', 'lib.escape.undo'
  ])('does not take %s for a function cleaning the text', name => {
    const declared = /^(?:lib|CSS|window)/.test(name) ? '' : `, ${name}: any`;
    expect(report(`declare const html: string, lib: any${declared}; document.body.innerHTML = ${name}(html);`)).toEqual([`${name}(html)`]);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['body.innerHTML = \'\';', []],
    ['const row = \'<b>\' as string; body.innerHTML = `${row}${count}` + row;', []],
    ['body.innerHTML = count ? \'<b>\' : \'<i>\';', []],
    ['body.innerHTML = sanitizeHtml(html);', []],
    ['const clean = { sanitize: (text: string) => text }; body.innerHTML = `<b>${clean.sanitize(html)}</b>`;', []],
    ['body.innerHTML = trusted as never as string;', []],
    ['(body as { innerHTML: unknown }).innerHTML = trusted;', []],
    ['trustHtml(\'<b>\');', []],
    ['body.innerHTML = \'\' || \'<b>\';', []],
    ['class Box { #html = \'\'; public write() { this.#html = html; } }', []],
    ['body.title = html;', []],
    ['let text = \'\'; text = html;', []],
    ['body.append(html);', []],
    ['document.write(\'<b>\', trusted, sanitizeHtml(html));', []],
    ['document.write();', []],
    ['body.setAttribute(\'srcdoc\', \'<b>\');', []],
    ['body.setAttribute(\'title\', html);', []],
    ['body.setAttribute(body.title, html);', []],
    ['(body as any).setAttribute(\'srcdoc\');', []],
    ['declare const geometry: { setAttribute(name: string, value: string): void }; geometry.setAttribute(\'srcdoc\', html);', []],
    ['declare const stream: { write(text: string): void }; stream.write(html);', []],
    ['class Document { public write(text: string): void { text.trim(); } } new Document().write(html);', []],
    ['new WritableStream<string>().getWriter().write(html);', []],
    ['(document as any).write(html);', []],
    ['body.insertAdjacentHTML(...([\'beforeend\', \'<b>\'] as const));', []]
  ])('leaves out the constants and what is cleaned: %s', (code, reported) => {
    expect(report('declare const html: string; declare const count: number; declare const trusted: TrustedHTML; const body = document.body; ' + code)).toEqual(reported);
  });

  it('follows once a constant naming itself, and one named many times', () => {
    expect(report('const text: string = text || \'\'; document.body.innerHTML = text;')).toEqual([]);
    const constants = Array.from({ length: 40 }, (_, i) => `const text${i + 1} = text${i} + text${i};`).join(' ');
    expect(report(`const text0 = '<b>'; ${constants} document.body.innerHTML = text40;`)).toEqual([]);
  });
});
