import { type CompilerExtension, createRegistry, type ExtensionDirective, getTemplateSpan } from '@xaendar/compiler';
import { DiagnosticCategory } from 'typescript';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getComponentDiagnostics } from '../../component-diagnostics/component-diagnostics';
import { getTemplateAttributeValueCompletions, getTemplateDirectiveValueCompletions } from '../../template-completions/template-completions';
import { getTemplateDefinition } from '../../template-definition/template-definition';
import { getTemplateDiagnostics } from '../../template-diagnostics/template-diagnostics';
import { getTemplateHover } from '../../template-hover/template-hover';
import { getTemplateSemanticTokens } from '../../template-semantic-tokens/template-semantic-tokens';
import { createFixtureProject } from '../../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../../types/fixture-project.type';

const TIMEOUT = 60_000;
const IMPORTS = '@import { Tooltip, Media } from \'@app/directives\';\n';
const TEMPLATE = `${IMPORTS}<b @@tooltip(text="hello" (shown)="select(1)")>x</b><i @@tooltip(text="{ title + 'end' }")>y</i><u @@media(query="wide")>z</u>`;
const report = vi.fn();
let project: FixtureProject;

/**
 * An extension knowing the directive `Tooltip` of the fixture project.
 */
const knowing = (directive: Partial<ExtensionDirective>, name = 'hints'): CompilerExtension => ({ name, apiVersion: 1, directives: [{ module: '@app/directives', name: 'Tooltip', editor: {}, ...directive }] });
const analyze = async (source: string, ...extensions: CompilerExtension[]) => (await project.analyze(source, createRegistry(extensions))).analysis!;
const at = (text: string, source = TEMPLATE) => source.indexOf(text) + 1;
const spanOf = (text: string, source = TEMPLATE) => ({ start: source.indexOf(text), end: source.indexOf(text) + text.length });
const broken = () => {
  throw new Error('broken');
};

beforeAll(() => {
  project = createFixtureProject();
});

beforeEach(() => {
  report.mockClear();
});

afterAll(() => {
  project.dispose();
});

describe('the arguments of the directives the extensions know', () => {
  it('are hovered: the first extension with an answer shows it, given the project, where the editor has nothing to show', async () => {
    const hover = vi.fn<NonNullable<NonNullable<ExtensionDirective['editor']>['hover']>>(({ name, text }, { offset, templatePath, project: { checker, typescript } }) => text ? { contents: `${name} ${text} ${offset} ${templatePath === project.path('src/app.html')} ${typeof checker.getTypeAtLocation} ${typeof typescript.createSourceFile}`, span: { start: 0, end: 1 } } : undefined);
    const analysis = await analyze(TEMPLATE, knowing({ editor: {} }, 'idle'), knowing({ editor: { hover: broken } }, 'broken'), knowing({ editor: { hover } }));

    expect(getTemplateHover(analysis, at('hello'), report)).toMatchObject({ contents: `text hello ${at('hello')} true function function` });
    expect(report).toHaveBeenCalledExactlyOnceWith(new Error('broken'), 'broken', 'directives.editor.hover');
    // The name of the input and what TypeScript knows of a name of the expression are the ones of the editor
    expect(getTemplateHover(analysis, at('text="hello'))?.contents).toContain('text');
    expect(getTemplateHover(analysis, at('title +'))?.contents).toContain('title');
    expect(hover).toHaveBeenCalledOnce();
    expect(getTemplateHover(analysis, at('\'end'))).toBeUndefined();
    expect(getTemplateHover(analysis, at('wide'))).toBeUndefined();
    expect(hover).toHaveBeenCalledTimes(2);
  }, TIMEOUT);

  it('lead where the extension says, where the editor leads nowhere', async () => {
    const definition = { fileName: '/src/app.routes.ts', span: { start: 3, end: 4 } };
    const analysis = await analyze(TEMPLATE, knowing({ editor: { definition: () => [] } }, 'empty'), knowing({ editor: { definition: ({ text }) => text === undefined ? undefined : [definition] } }));

    expect(getTemplateDefinition(analysis, at('hello'))).toEqual([expect.objectContaining(definition)]);
    expect(getTemplateDefinition(analysis, at('\'end'))).toEqual([]);
    expect(getTemplateDefinition(analysis, at('wide'))).toEqual([]);
  }, TIMEOUT);

  it('are colored by each extension', async () => {
    const analysis = await analyze(TEMPLATE, knowing({ editor: undefined, check: () => undefined }, 'idle'), knowing({ editor: { semanticTokens: broken } }, 'broken'), knowing({ editor: { semanticTokens: ({ valueSpan }) => [{ span: valueSpan!, type: 'function' }] } }));
    const spans = getTemplateSemanticTokens(analysis, report).map(({ span }) => span);

    expect(spans).toEqual(expect.arrayContaining([spanOf('hello'), spanOf('title + \'end\'')]));
    expect(spans).not.toContainEqual(spanOf('wide'));
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledWith(new Error('broken'), 'broken', 'directives.editor.semanticTokens');
  }, TIMEOUT);

  it('are checked: the problems join the ones of the template, and may replace the type errors on the argument', async () => {
    const source = `${IMPORTS}<b @@tooltip(text="{ 3 }")></b><i @@tooltip(text="{ items }")></i>`;
    const check: ExtensionDirective['check'] = ({ expression }, { report: tell }) => {
      const span = getTemplateSpan(expression!)!;
      if (span.start === source.indexOf('3')) {
        tell({ message: 'Not a text', severity: 'error', replacesTypeErrors: true });
      } else {
        tell({ message: 'A list', severity: 'warning', span });
      }
    };
    const result = await project.analyze(source, createRegistry([knowing({ check: broken }, 'broken'), knowing({ check })]));
    const diagnostics = getTemplateDiagnostics(result, report).filter(({ unnecessary }) => !unnecessary);

    expect(diagnostics.map(({ message, span, category }) => [message, source.slice(span.start, span.end), category])).toEqual([
      [expect.stringContaining('does not satisfy the expected type'), 'text="{ items }"', DiagnosticCategory.Error],
      ['Not a text', '3', DiagnosticCategory.Error],
      ['A list', 'items', DiagnosticCategory.Warning]
    ]);
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledWith(new Error('broken'), 'broken', 'directives.check');
    expect(() => getTemplateDiagnostics(result)).not.toThrow();
  }, TIMEOUT);

  it('are checked in the nodes the compiler rejects too', async () => {
    const check = vi.fn();
    const result = await project.analyze(`${IMPORTS}<b @@tooltip(text="a" nope="b")></b>`, createRegistry([knowing({ check })]));

    expect(getTemplateDiagnostics(result).some(({ message }) => message.includes('nope'))).toBe(true);
    expect(check).toHaveBeenCalledOnce();
  }, TIMEOUT);
});

describe('getTemplateDirectiveValueCompletions', () => {
  const registry = createRegistry([
    knowing({ editor: { complete: broken } }, 'broken'),
    knowing({ check: () => undefined, editor: undefined }, 'idle'),
    knowing({
      editor: {
        complete: ({ text, argument, selector, tagName, quote, project: { program } }) => argument === 'text' ? [{ name: `${tagName} ${selector} ${text} ${quote} ${!!program.getSourceFile(project.path('src/app.ts'))}`, detail: 'a text' }] : undefined
      }
    })
  ]);
  const complete = (written: string, used = registry) => {
    const offset = written.indexOf('|');
    return getTemplateDirectiveValueCompletions(project.path('src/app.html'), written.replace('|', ''), offset, used, report);
  };

  it('proposes what the extensions know of the argument being written, in a template that does not compile', async () => {
    const written = `${IMPORTS}<b @@tooltip(text="he|`;

    expect(await complete(written)).toEqual([{ name: 'b tooltip he undefined true', kind: 'string', sortText: '2', detail: 'a text', replacementSpan: { start: written.indexOf('he|'), end: written.indexOf('|') }, snippet: undefined, retrigger: undefined }]);
    expect(report).toHaveBeenCalledExactlyOnceWith(new Error('broken'), 'broken', 'directives.editor.complete');
  }, TIMEOUT);

  it('proposes them in a string of the expression, and for a structural directive', async () => {
    expect((await complete(`${IMPORTS}<b @@tooltip(text="{ title ? 'he| }")>x</b>`))?.[0].name).toBe('b tooltip he \' true');
    expect((await complete(`${IMPORTS}<b *tooltip(text="|")>x</b>`))?.[0].name).toBe('b tooltip  undefined true');
  }, TIMEOUT);

  it('proposes nothing for another argument, another directive or the attribute of an element, nor without extensions knowing one', async () => {
    expect(await complete(`${IMPORTS}<b @@tooltip(other="he|`)).toBeUndefined();
    expect(await complete(`${IMPORTS}<b @@media(query="he|`)).toBeUndefined();
    expect(await complete(`${IMPORTS}<b @@unknown(text="he|`)).toBeUndefined();
    expect(await complete(`${IMPORTS}<b title="he|`)).toBeUndefined();
    expect(await complete(`${IMPORTS}<b @@tooltip(text="he|`, createRegistry([]))).toBeUndefined();
    expect(await getTemplateDirectiveValueCompletions('/a.html', '<b @@tooltip(text="', 19)).toBeUndefined();
  }, TIMEOUT);

  it('leaves the argument of a directive out of what the extensions propose for an attribute', () => {
    const attributes = vi.fn(() => []);
    const source = '<b @@tooltip(text="';

    expect(getTemplateAttributeValueCompletions('/a.html', source, source.length, createRegistry([{ name: 'a', apiVersion: 1, editor: { attributes } }]))).toBeUndefined();
    expect(attributes).not.toHaveBeenCalled();
  });
});

describe('getComponentDiagnostics with the checks of the modules', () => {
  const text = 'import { route } from \'@acme/links\';\nroute();\n';
  const extension = (checkModule: CompilerExtension['checkModule']): CompilerExtension => ({ name: 'links', apiVersion: 1, checkModule, checkModuleImports: ['@acme/links'] });

  it('adds what the extensions find in the file', async () => {
    const registry = createRegistry([extension((_module, { sourceFile, report: tell }) => {
      tell({ message: 'wrong', severity: 'error', span: { start: sourceFile.statements[1].getStart(), end: sourceFile.end } });
      tell({ message: 'odd', severity: 'warning', span: { start: 0, end: 6 } });
    })]);

    expect(await getComponentDiagnostics(project.path('src/plain.xd.component.ts'), text, registry)).toEqual([{ message: 'wrong', span: { start: 37, end: 46 } }, { message: 'odd', span: { start: 0, end: 6 }, warning: true }]);
    expect(await getComponentDiagnostics(project.path('src/plain.xd.component.ts'), 'route();', registry)).toEqual([]);
  }, TIMEOUT);

  it('reports what a check throws and shows the other problems', async () => {
    const registry = createRegistry([extension(broken)]);

    expect(await getComponentDiagnostics(project.path('src/plain.xd.component.ts'), text, registry, report)).toEqual([]);
    expect(report).toHaveBeenCalledExactlyOnceWith(new Error('broken'), 'links', 'checkModule');
    expect(await getComponentDiagnostics(project.path('src/plain.xd.component.ts'), text, registry)).toEqual([]);
  }, TIMEOUT);
});
