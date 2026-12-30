import { extractComponentsMetadataFromSourceFile } from '@xaendar/compiler';
import MagicString from 'magic-string';
import { createSourceFile, ScriptKind, ScriptTarget } from 'typescript';
import { describe, expect, it } from 'vitest';
import { removeTemplateOptions } from './template-options.utils';

const CORE = 'import { CustomElement, WebComponent } from \'@xaendar/core\';\n';

/**
 * Removes the options from a transpiled file.
 *
 * @param source - The source of the file, whose components are read.
 * @param code - The code of the file, as Babel writes it.
 * @returns The code without the options.
 */
async function remove(source: string, code: string): Promise<string> {
  const metadatas = await extractComponentsMetadataFromSourceFile(createSourceFile('/src/a.xd.component.ts', source, ScriptTarget.Latest, true), {});
  const magicString = new MagicString(code);
  removeTemplateOptions(magicString, createSourceFile('/src/a.xd.component.ts', code, ScriptTarget.Latest, true, ScriptKind.JS), metadatas!.values());
  return magicString.toString();
}

describe('removeTemplateOptions()', () => {
  it('removes the paths of the template and of the stylesheets, wherever they are among the options', async () => {
    const source = `${CORE}@WebComponent({ selector: 'a-a', templateUrl: './a.html' })\nexport class A extends CustomElement {}`;

    expect(await remove(source, 'f([WebComponent({ selector: "a-a", styleUrl: ["./a.css", "./b.css"], templateUrl: "./a.html" })]);')).toBe('f([WebComponent({ selector: "a-a", })]);');
    expect(await remove(source, 'f([WebComponent({ templateUrl: "./a.html", "styleUrl": "./a.css", selector: "a-a" })]);')).toBe('f([WebComponent({ selector: "a-a" })]);');
    expect(await remove(source, 'f([WebComponent({ selector: "a-a", templateUrl: "./a.html", })]);')).toBe('f([WebComponent({ selector: "a-a", })]);');
  });

  it('finds the decorator under the name it is imported with, for every component of the file', async () => {
    const source = `import { CustomElement, WebComponent as Component } from '@xaendar/core';\nimport * as core from '@xaendar/core';
@Component({ selector: 'a-a', templateUrl: './a.html' }) export class A extends CustomElement {}
@core.WebComponent({ selector: 'b-b', templateUrl: './b.html' }) export class B extends CustomElement {}`;

    expect(await remove(source, 'f([Component({ templateUrl: "./a.html", selector: "a-a" })]); f([core.WebComponent({ templateUrl: "./b.html", selector: "b-b" })]);'))
      .toBe('f([Component({ selector: "a-a" })]); f([core.WebComponent({ selector: "b-b" })]);');
  });

  it('leaves everything else as it is', async () => {
    const source = `${CORE}@WebComponent({ selector: 'a-a', templateUrl: './a.html' })\nexport class A extends CustomElement {}`;
    const code = 'const page = { templateUrl: "./a.html" }; load({ templateUrl: "./a.html" }); f([WebComponent({ ...page, ["styleUrl"]: 1 }), WebComponent(), WebComponent(page)]);';

    expect(await remove(source, code)).toBe(code);
  });
});
