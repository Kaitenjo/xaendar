import { createRegistry, defineExtension, type ElementNode, type ExtensionNode } from '@xaendar/compiler';
import { DiagnosticCategory } from 'typescript';
import { fakeExtension } from '@xaendar/compiler/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFixtureProject } from '../../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../../types/fixture-project.type';
import { createAuditExtension } from '../../testing/audit-extension/audit-extension.utils';
import { askExtensionElements, askExtensions, callExtension, findExtensionElements, findExtensionNodes, getExtensionDiagnostics } from './extension-editor.utils';

const TIMEOUT = 60_000;
const SOURCE = '@shout (title) { @shout (title) { inner } @other { tail } } @other { none }';
let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
});

afterAll(() => {
  project.dispose();
});

describe('findExtensionNodes', () => {
  it('finds the nodes of the extensions holding an offset, the innermost first, with the block of the node holding it', async () => {
    const { analysis } = await project.analyze(SOURCE, createRegistry([fakeExtension]));

    const inner = findExtensionNodes(analysis!, SOURCE.indexOf('inner'));
    expect(inner.map(({ node }) => node.span.start)).toEqual([SOURCE.indexOf('@shout', 1), 0]);
    expect(inner[0].context).toEqual({ templatePath: analysis!.templatePath, source: SOURCE, offset: SOURCE.indexOf('inner'), registry: analysis!.registry, branch: undefined });

    const tail = findExtensionNodes(analysis!, SOURCE.indexOf('tail'));
    expect(tail[0].context.branch?.kind).toBe('other');
    expect(tail.map(({ node }) => node.kind)).toEqual(['shout', 'shout']);
    expect(findExtensionNodes(analysis!, SOURCE.length + 1)).toEqual([]);
  }, TIMEOUT);

  it('finds none in a project without extensions', async () => {
    const { analysis } = await project.analyze('<b>{ title }</b>');

    expect(findExtensionNodes(analysis!, 1)).toEqual([]);
    expect(findExtensionNodes({ ...analysis!, registry: createRegistry([]) }, 1)).toEqual([]);
  }, TIMEOUT);
});

describe('askExtensions', () => {
  it('asks the innermost node first and returns the first answer', async () => {
    const hover = vi.fn((node: ExtensionNode) => node.span.start === 0 ? { contents: 'outer', span: node.span } : undefined);
    const registry = createRegistry([defineExtension({ ...fakeExtension, editor: { hover } })]);
    const { analysis } = await project.analyze(SOURCE, registry);

    const answer = askExtensions(analysis!, SOURCE.indexOf('inner'), 'editor.hover', (editor, node, context) => editor.hover?.(node, context));

    expect(answer?.contents).toBe('outer');
    expect(hover).toHaveBeenCalledTimes(2);
    expect(hover.mock.calls[0][0].span.start).toBe(SOURCE.indexOf('@shout', 1));
  }, TIMEOUT);

  it('skips an extension giving nothing for the editor, and the nodes no function answers for', async () => {
    const registry = createRegistry([fakeExtension]);
    const { analysis } = await project.analyze(SOURCE, registry);

    expect(askExtensions(analysis!, SOURCE.indexOf('inner'), 'editor.hover', (editor, node, context) => editor.hover?.(node, context))).toBeUndefined();
  }, TIMEOUT);

  it('skips an extension giving the editor nothing at all', async () => {
    const registry = createRegistry([defineExtension({ ...fakeExtension, editor: undefined })]);
    const { analysis } = await project.analyze(SOURCE, registry);

    expect(askExtensions(analysis!, SOURCE.indexOf('inner'), 'editor.hover', () => ({ contents: 'never' }))).toBeUndefined();
  }, TIMEOUT);

  it('reports the error of a function that throws and goes on with the next node', async () => {
    const hover = vi.fn((node: ExtensionNode) => {
      if (node.span.start !== 0) {
        throw new Error('broken');
      }

      return { contents: 'outer', span: node.span };
    });
    const registry = createRegistry([defineExtension({ ...fakeExtension, editor: { hover } })]);
    const { analysis } = await project.analyze(SOURCE, registry);
    const report = vi.fn();

    expect(askExtensions(analysis!, SOURCE.indexOf('inner'), 'editor.hover', (editor, node, context) => editor.hover?.(node, context), report)?.contents).toBe('outer');
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/fake', 'editor.hover');
  }, TIMEOUT);
});

describe('callExtension', () => {
  it('returns what the call returns, and reports and swallows what it throws', () => {
    const report = vi.fn();

    expect(callExtension('a', 'editor.hover', () => 1, report)).toBe(1);
    expect(callExtension('a', 'editor.hover', () => { throw new Error('x'); }, report)).toBeUndefined();
    expect(callExtension('a', 'editor.hover', () => { throw new Error('x'); })).toBeUndefined();
    expect(report).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledWith(new Error('x'), 'a', 'editor.hover');
  });
});

describe('findExtensionElements', () => {
  const template = '<b audit="a"><i audit="b">inner</i></b><u>plain</u>';

  it('finds the elements holding data of the extensions that hold an offset, the innermost first, with the place', async () => {
    const registry = createRegistry([createAuditExtension()]);
    const { analysis } = await project.analyze(template, registry);

    const inner = findExtensionElements(analysis!, template.indexOf('inner'));
    expect(inner.map(({ element }) => element.tagName)).toEqual(['i', 'b']);
    expect(inner[0].context).toEqual({ templatePath: analysis!.templatePath, source: template, offset: template.indexOf('inner'), registry });
    expect(findExtensionElements(analysis!, template.indexOf('plain'))).toEqual([]);
    expect(findExtensionElements(analysis!, template.length + 5)).toEqual([]);
  }, TIMEOUT);

  it('finds none in a project without extensions', async () => {
    const { analysis } = await project.analyze('<b>x</b>');

    expect(findExtensionElements(analysis!, 1)).toEqual([]);
    expect(findExtensionElements({ ...analysis!, registry: createRegistry([]) }, 1)).toEqual([]);
  }, TIMEOUT);
});

describe('askExtensionElements', () => {
  const template = '<b audit="a"><i audit="b">inner</i></b>';

  it('asks the innermost element first and returns the first answer', async () => {
    const hover = vi.fn((element: ElementNode) => element.tagName === 'b' ? { contents: 'outer', span: element.span } : undefined);
    const { analysis } = await project.analyze(template, createRegistry([createAuditExtension({ element: { hover } })]));

    const answer = askExtensionElements(analysis!, template.indexOf('inner'), 'editor.element.hover', (editor, element, context) => editor.element?.hover?.(element, context));

    expect(answer?.contents).toBe('outer');
    expect(hover).toHaveBeenCalledTimes(2);
    expect(hover.mock.calls[0][0].tagName).toBe('i');
  }, TIMEOUT);

  it('skips an extension giving the editor nothing, and reports the error of a function that throws', async () => {
    const report = vi.fn();
    const none = (await project.analyze(template, createRegistry([createAuditExtension()]))).analysis!;
    const failing = (await project.analyze(template, createRegistry([createAuditExtension({ element: { hover: () => { throw new Error('broken'); } } })]))).analysis!;
    const ask = (analysis: typeof none) => askExtensionElements(analysis, template.indexOf('inner'), 'editor.element.hover', (editor, element, context) => editor.element?.hover?.(element, context), report);

    expect(ask(none)).toBeUndefined();
    expect(ask(failing)).toBeUndefined();
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.element.hover');
  }, TIMEOUT);
});

describe('getExtensionDiagnostics', () => {
  it('collects the problems of the extensions with the template they are given, as errors and warnings', async () => {
    const diagnostics = vi.fn(({ templatePath, ast }: { templatePath: string, ast: readonly unknown[] }) => [
      { span: { start: 0, end: 1 }, message: `error ${templatePath === project.path('src/app.html')} ${ast.length}`, severity: 'error' as const },
      { span: { start: 1, end: 2 }, message: 'warning', severity: 'warning' as const }
    ]);
    const { analysis } = await project.analyze('<b>x</b>', createRegistry([createAuditExtension({ diagnostics })]));

    expect(getExtensionDiagnostics(analysis!)).toEqual([
      { span: { start: 0, end: 1 }, message: 'error true 1', category: DiagnosticCategory.Error },
      { span: { start: 1, end: 2 }, message: 'warning', category: DiagnosticCategory.Warning }
    ]);
    expect(diagnostics.mock.calls[0][0]).toEqual(expect.objectContaining({ source: '<b>x</b>', registry: analysis!.registry }));
  }, TIMEOUT);

  it('reports the error of an extension and collects nothing of it, as of one with no function or none at all', async () => {
    const report = vi.fn();
    const failing = (await project.analyze('<b>x</b>', createRegistry([createAuditExtension({ diagnostics: () => { throw new Error('broken'); } })]))).analysis!;
    const bare = (await project.analyze('<b>x</b>', createRegistry([createAuditExtension({})]))).analysis!;
    const noEditor = (await project.analyze('<b>x</b>', createRegistry([createAuditExtension()]))).analysis!;
    const silent = (await project.analyze('<b>x</b>', createRegistry([createAuditExtension({ diagnostics: () => undefined })]))).analysis!;

    expect(getExtensionDiagnostics(failing, report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.diagnostics');
    expect(getExtensionDiagnostics(bare)).toEqual([]);
    expect(getExtensionDiagnostics(noEditor)).toEqual([]);
    expect(getExtensionDiagnostics(silent)).toEqual([]);
    expect(getExtensionDiagnostics((await project.analyze('<b>x</b>')).analysis!)).toEqual([]);
  }, TIMEOUT);
});
