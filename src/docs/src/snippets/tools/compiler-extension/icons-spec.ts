import { checkModuleWith, checkWith } from '@xaendar/compiler/testing';
import { describe, expect, it } from 'vitest';
import icons from './icons';

/**
 * The package of the directive, as a project installs it.
 */
const files = {
  'node_modules/@acme/icons/package.json': '{ "name": "@acme/icons", "types": "./index.ts" }',
  'node_modules/@acme/icons/index.ts': `
    import { Directive, Property, type InputSignal } from '@xaendar/core';

    export type IconName = 'cart' | 'search' | 'trash' | 'bin';

    @Directive({ selector: 'icon' })
    export class IconDirective {
      @Property.required() accessor name!: InputSignal<IconName>;
    }
  `
};

/**
 * Checks a template using the directive, and gives each problem with the text it is on.
 */
const check = async (content: string, members?: string) => {
  const template = `@import { IconDirective } from '@acme/icons';\n${content}`;
  const { diagnostics } = await checkWith([icons], template, { files, members });
  return diagnostics.map(({ severity, message, span }) => [severity, message, template.slice(span?.start, span?.end)]);
};

describe('@acme/icons', () => {
  it('writes the type error of a name as one sentence, for a static value and for an expression', async () => {
    const message = 'No icon is named "crat": the icons are cart, search, trash';

    expect(await check('<i @@icon(name="crat")></i>')).toEqual([['error', message, 'crat']]);
    expect(await check('<i @@icon(name="{ icon }")></i>', 'icon: \'cart\' | \'crat\' = \'cart\';')).toEqual([['error', message, 'icon']]);
  });

  it('warns about a deprecated icon, which its type accepts', async () => {
    expect(await check('<i @@icon(name="bin")></i>')).toEqual([['warning', 'The icon "bin" is deprecated: write "trash"', 'bin']]);
    expect(await check('<i @@icon(name="cart")></i>')).toEqual([]);
  });

  it('shows the drawing of an icon in the editor', async () => {
    const { directiveArguments: [{ argument, entries }], context } = await checkWith([icons], '@import { IconDirective } from \'@acme/icons\';\n<i @@icon(name="cart")></i>', { files });

    expect(entries[0].directive.editor?.hover?.(argument, { ...context, offset: argument.valueSpan!.start })?.contents).toContain('cart.svg');
  });

  it('warns about an icon a module adds twice', () => {
    const code = 'import { addIcon } from \'@acme/icons\';\naddIcon(\'logo\', a);\naddIcon(\'logo\', b);\naddIcon(name, c);';

    expect(checkModuleWith([icons], { code, fileName: '/src/icons.ts' })).toEqual([
      { extension: '@acme/icons', message: 'The icon "logo" is added twice: this one replaces the first', severity: 'warning', span: { start: code.lastIndexOf('\'logo\''), end: code.lastIndexOf('\'logo\'') + 6 } }
    ]);
    // A module importing nothing of the package is not checked
    expect(checkModuleWith([icons], { code: code.slice(code.indexOf('\n')), fileName: '/src/icons.ts' })).toEqual([]);
  });
});
