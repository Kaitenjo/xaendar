/**
 * The selector of the component whose template is the example of the README that uses the others.
 */
const PARENT = 'readme-example';

/**
 * Turns the examples of a README into the files of an application, so that building and testing it tries them. The
 * component of the README is in the files that the comment on the first line of each block names; the template using it,
 * which names none, becomes the one of a component written here, with the method its listener calls. A spec clicks the
 * button and reads what the README says changes.
 *
 * @param readme - The text of the README.
 * @returns The content of each file, by its path from the folder of the sources of the application.
 * @throws {Error} If the README no longer has the class and the template of a component, and a template using it.
 */
export function createReadmeFiles(readme: string): Record<string, string> {
  const blocks = Array.from(readme.matchAll(/^```(?:ts|html)\n([^]*?)^```$/gm), ([, code]) => code!);
  const named = blocks.flatMap(code => {
    const name = /^(?:\/\/|<!--) (counter\.xd\.component\.(?:ts|html))\b/.exec(code)?.[1];
    return name ? [[name, code] as const] : [];
  });
  const parent = blocks.find(code => code.startsWith('@import '));
  if (named.length !== 2 || !parent) {
    throw new Error('README.md must show counter.xd.component.ts, counter.xd.component.html and a template importing them: change createReadmeFiles() with its examples');
  }

  return {
    ...Object.fromEntries(named.map(([name, code]) => [`${PARENT}/counter/${name}`, code])),
    [`${PARENT}/counter/counter.xd.component.css`]: '.even { font-weight: bold; }\n',
    [`${PARENT}/${PARENT}.xd.component.css`]: ':host { display: block; }\n',
    [`${PARENT}/${PARENT}.xd.component.html`]: parent,
    [`${PARENT}/${PARENT}.xd.component.ts`]: `import { CustomElement, WebComponent } from '@xaendar/core';

@WebComponent({
  selector: '${PARENT}',
  styleUrl: './${PARENT}.xd.component.css',
  templateUrl: './${PARENT}.xd.component.html'
})
export class ReadmeExampleComponent extends CustomElement {
  public readonly logged: number[] = [];

  public log(count: number): void {
    this.logged.push(count);
  }
}
`,
    [`${PARENT}/${PARENT}.xd.component.spec.ts`]: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, expect, it } from 'vitest';
import { ReadmeExampleComponent } from './${PARENT}.xd.component';

afterEach(() => destroyFixtures());

it('does what the README says', async () => {
  const fixture = createFixture(ReadmeExampleComponent);
  const counter = fixture.query('my-counter')!.shadowRoot!;
  const [text, button] = [counter.querySelector('p')!, counter.querySelector('button')!];
  expect(button.textContent).toBe('Add 2');
  for (let click = 0; click < 5; click++) {
    button.click();
  }

  await fixture.whenStable();
  expect(fixture.element.logged).toEqual([2, 4, 6, 8, 10]);
  expect(text.textContent).toBe('You clicked 10 times.');
  expect(text.className).toBe('even');
  expect(counter.querySelectorAll('p')).toHaveLength(2);
});
`
  };
}
