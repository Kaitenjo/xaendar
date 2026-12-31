import { extractComponentsMetadataFromSourceFile } from '@xaendar/compiler';
import MagicString from 'magic-string';
import { createSourceFile, ScriptTarget } from 'typescript';
import { describe, expect, it } from 'vitest';
import { enableOptionalFeatures } from './optional-features.utils';

/**
 * Gives what is added at the top of the module of components declared with the given options, one component for each.
 *
 * @param options - The options, without the selector and the template.
 * @param server - Whether the module is the one of the server.
 * @returns The code added.
 */
async function enable(options: string[], server = false): Promise<string> {
  const classes = options.map((option, index) => `@WebComponent({ selector: 'a-${index}', templateUrl: './a.html', ${option} })\nexport class A${index} extends CustomElement {}`);
  const source = `import { CustomElement, WebComponent } from '@xaendar/core';\n${classes.join('\n')}`;
  const metadatas = await extractComponentsMetadataFromSourceFile(createSourceFile('/src/a.xd.component.ts', source, ScriptTarget.Latest, true), {});
  const magicString = new MagicString('code;');
  enableOptionalFeatures(magicString, metadatas!.values(), server);
  return magicString.toString().slice(0, -'code;'.length);
}

describe('enableOptionalFeatures()', () => {
  it('installs once what applies the host directives in a module whose components declare some', async () => {
    const installed = 'import { _enableHostDirectives } from \'@xaendar/core\';\n_enableHostDirectives();\n';

    expect(await enable(['hostDirectives: [Tip]'])).toBe(installed);
    expect(await enable(['', 'hostDirectives: [{ directive: Tip }]', 'hostDirectives: [Tip]'], true)).toBe(installed);
  });

  it('installs what waits for the trigger of the hydration in the modules of the browser whose components declare one', async () => {
    const installed = 'import { _enableHydrateTriggers } from \'@xaendar/core\';\n_enableHydrateTriggers();\n';

    expect(await enable(['ssr: { hydrate: \'visible\' }'])).toBe(installed);
    expect(await enable(['ssr: { render: false, hydrate: \'idle\' }'])).toBe(installed);
    expect(await enable(['ssr: { hydrate: TRIGGER }'])).toBe(installed);
    expect(await enable(['ssr: { hydrate: \'visible\' }'], true)).toBe('');
    expect(await enable(['ssr: { hydrate: \'visible\' }, hostDirectives: [Tip]'])).toBe('import { _enableHostDirectives, _enableHydrateTriggers } from \'@xaendar/core\';\n_enableHostDirectives();\n_enableHydrateTriggers();\n');
  });

  it('adds nothing for components declaring none', async () => {
    expect(await enable(['', 'hostDirectives: []', 'ssr: { render: false }', 'ssr: { hydrate: \'never\' }', 'ssr: { hydrate: \'load\' }'])).toBe('');
  });
});
