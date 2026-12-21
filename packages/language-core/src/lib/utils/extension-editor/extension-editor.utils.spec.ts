import { createRegistry, defineExtension, type ExtensionNode } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFixtureProject } from '../../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../../types/fixture-project.type';
import { askExtensions, callExtension, findExtensionNodes } from './extension-editor.utils';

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
    expect(inner[0].context).toEqual({ templatePath: analysis!.templatePath, source: SOURCE, offset: SOURCE.indexOf('inner'), branch: undefined });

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
