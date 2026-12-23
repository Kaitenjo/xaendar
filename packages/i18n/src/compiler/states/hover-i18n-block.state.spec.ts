import { parseTemplate } from '@xaendar/compiler';
import { ASTNodeType, createRegistry, type ExtensionNode } from '@xaendar/compiler/extension';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';
import { defineI18nBlock } from './define-i18n-block.state';
import { hoverI18nBlock } from './hover-i18n-block.state';

const registry = createRegistry([i18nExtension]);
const root = mkdtempSync(join(tmpdir(), 'xd-hover-block-'));
mkdirSync(join(root, 'src'), { recursive: true });
mkdirSync(join(root, 'locale'));
writeFileSync(join(root, 'xaendar.json'), JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/it.json' } } }));
writeFileSync(join(root, 'locale', 'messages.en.json'), '{\n  "cart": "x"\n}\n');
writeFileSync(join(root, 'locale', 'it.json'), '{\n  "cart": "{count, plural, one {# articolo} other {{count} articoli}}"\n}\n');
const templatePath = join(root, 'src', 'cart.xd.component.html');

const TEMPLATE = '@plural (count(), \'items@@cart\') { @one { One } @other { { count() } items } }';

/**
 * Finds the block of a template, with the context of the offset of a text.
 */
const at = (text: string) => {
  const node = parseTemplate(TEMPLATE, registry).find((candidate): candidate is ExtensionNode => candidate.type === ASTNodeType.Extension)!;
  return { node, context: { templatePath, source: TEMPLATE, offset: TEMPLATE.indexOf(text) + 1, registry } };
};

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('hoverI18nBlock', () => {
  it('describes the message of the block on its keyword and its parameters', () => {
    const { node, context } = at('plural');
    const hover = hoverI18nBlock(node, context);

    expect(hover?.span).toEqual({ start: 0, end: TEMPLATE.indexOf(') {') });
    expect(hover?.contents).toContain('**Message** `cart`, a plural');
    expect(hover?.contents).toContain('{count, plural, one {One} other {{count} items}}');
    expect(hover?.contents).toContain('| `it` | `{count, plural, one {# articolo} other {{count} articoli}}` |');
    expect(hoverI18nBlock(node, at('items@@').context)?.span).toEqual(hover?.span);
  });

  it('shows nothing in the branches of the block', () => {
    const { node, context } = at('One }');

    expect(hoverI18nBlock(node, context)).toBeUndefined();
  });
});

describe('defineI18nBlock', () => {
  it('leads from the head to the keys of the message in the catalogs', () => {
    const { node, context } = at('plural');

    expect(defineI18nBlock(node, context)?.map(({ fileName }) => fileName)).toEqual([join(root, 'locale', 'messages.en.json'), join(root, 'locale', 'it.json')]);
  });

  it('leads nowhere from the branches, or without an i18n section', () => {
    const inside = at('One }');
    const alone = at('plural');

    expect(defineI18nBlock(inside.node, inside.context)).toBeUndefined();
    expect(defineI18nBlock(alone.node, { ...alone.context, templatePath: join(tmpdir(), 'xd-no-project-here', 'a.xd.component.html') })).toBeUndefined();
  });
});
