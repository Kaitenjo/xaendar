import { extractComponentsMetadataFromSourceFile } from '@xaendar/compiler';
import MagicString from 'magic-string';
import { createSourceFile, ScriptTarget } from 'typescript';
import { describe, expect, it } from 'vitest';
import { enableOptionalFeatures } from './optional-features.utils';

/**
 * Gives what is added at the top of the module of components declared with the given options, one component for each.
 *
 * @param options - The options, without the selector and the template.
 * @returns The code added.
 */
async function enable(...options: string[]): Promise<string> {
  const classes = options.map((option, index) => `@WebComponent({ selector: 'a-${index}', templateUrl: './a.html', ${option} })\nexport class A${index} extends CustomElement {}`);
  const source = `import { CustomElement, WebComponent } from '@xaendar/core';\n${classes.join('\n')}`;
  const metadatas = await extractComponentsMetadataFromSourceFile(createSourceFile('/src/a.xd.component.ts', source, ScriptTarget.Latest, true), {});
  const magicString = new MagicString('code;');
  enableOptionalFeatures(magicString, metadatas!.values());
  return magicString.toString().slice(0, -'code;'.length);
}

describe('enableOptionalFeatures()', () => {
  it('installs once what applies the host directives in a module whose components declare some', async () => {
    const installed = 'import { _enableHostDirectives } from \'@xaendar/core\';\n_enableHostDirectives();\n';

    expect(await enable('hostDirectives: [Tip]')).toBe(installed);
    expect(await enable('', 'hostDirectives: [{ directive: Tip }]', 'hostDirectives: [Tip]')).toBe(installed);
  });

  it('adds nothing for components declaring none', async () => {
    expect(await enable('', 'hostDirectives: []')).toBe('');
  });
});
