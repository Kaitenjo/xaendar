import { createRegistry, defineExtension, type ExtensionNode, type ExtensionSemanticToken } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuditExtension } from '../testing/audit-extension/audit-extension.utils';
import { COUNTER_FIXTURE, createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import { getTemplateSemanticTokens, TEMPLATE_SEMANTIC_TOKEN_MODIFIERS, TEMPLATE_SEMANTIC_TOKEN_TYPES } from './template-semantic-tokens';

const TIMEOUT = 60_000;
let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
});

afterAll(() => {
  project.dispose();
});

describe('getTemplateSemanticTokens', () => {
  it('declares the legend of the tokens', () => {
    expect(TEMPLATE_SEMANTIC_TOKEN_TYPES).toEqual(['property', 'event', 'decorator', 'variable', 'function']);
    expect(TEMPLATE_SEMANTIC_TOKEN_MODIFIERS).toEqual(['readonly']);
  });

  it('colors the inputs and outputs of the components, the directives and the variables of the template, leaving the tag names to the grammar', async () => {
    const source = [
      '@import { Child } from \'./child\';',
      '@import { Tooltip, Media } from \'./directives\';',
      '<my-child label="{title}" class="a" (picked)="select($event)" (click)="select(1)" @@tooltip(text="a" (shown)="select(2)") *media(query="q")></my-child>',
      '<span title="x" (click)="select(2)" />',
      '@for (item of items; track item.id; i = $index) { { i } { item.item } { ({ item: 1 }).item } }',
      '<my-child label="a" />',
      '@for (3) { { $index } }'
    ].join('\n');
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['label', 'property'],
      ['picked', 'event'],
      ['$event', 'variable', 'readonly'],
      ['tooltip', 'decorator'],
      ['text', 'property'],
      ['shown', 'event'],
      ['media', 'decorator'],
      ['query', 'property'],
      ['item', 'variable', 'readonly'],
      ['item', 'variable', 'readonly'],
      ['i', 'variable', 'readonly'],
      ['i', 'variable', 'readonly'],
      ['item', 'variable', 'readonly'],
      ['label', 'property'],
      ['$index', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the name and the signal of a two-way binding once, leaving its listener out', async () => {
    project.write(COUNTER_FIXTURE.path, COUNTER_FIXTURE.text);
    const source = '@import { Counter } from \'./counter\';\n@for (item of items; track item.id) { <my-counter [(value)]="item.id" /> }';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['item', 'variable', 'readonly'],
      ['item', 'variable', 'readonly'],
      ['value', 'property'],
      ['item', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the error of a @catch where declared and where read', async () => {
    const source = '@try { } @catch (failure) { { failure } }';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [span.start, source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      [17, 'failure', 'variable', 'readonly'],
      [30, 'failure', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the error of an @error where declared and where read', async () => {
    const source = '@defer (idle) { } @error (failure) { { failure } } @defer (idle) { }';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['failure', 'variable', 'readonly'],
      ['failure', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the error of the @error of an @await where declared and where read', async () => {
    const source = '@await (user) { } @error (failure) { { failure } } @await (user) { }';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).filter(({ type }) => type === 'variable').map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['failure', 'variable', 'readonly'],
      ['failure', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the element refs where declared and where read, the head of a handler called on one included', async () => {
    const source = [
      '<button (click)="dialog.showModal()" (focus)="select(field)" (blur)="dialog!.close()">{ field.value }</button>',
      '<input #field />',
      '<dialog #dialog></dialog>'
    ].join('\n');
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['dialog', 'variable', 'readonly'],
      ['field', 'variable', 'readonly'],
      ['dialog', 'variable', 'readonly'],
      ['field', 'variable', 'readonly'],
      ['field', 'variable', 'readonly'],
      ['dialog', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the head of a handler where it is written, the event of the handler included, and none of a handler starting with an operator', async () => {
    const source = [
      '<button (click)="$event!.preventDefault()" (focus)="$event.stopPropagation()" (blur)="select($event.timeStamp)" (keyup)="/*open*/dialog.showModal()" (keydown)="!dialog.close()">a</button>',
      '<dialog #dialog></dialog>'
    ].join('\n');
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [span.start, source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      [source.indexOf('$event!'), '$event', 'variable', 'readonly'],
      [source.indexOf('$event.stop'), '$event', 'variable', 'readonly'],
      [source.indexOf('$event.timeStamp'), '$event', 'variable', 'readonly'],
      [source.indexOf('dialog.showModal'), 'dialog', 'variable', 'readonly'],
      [source.indexOf('#dialog') + 1, 'dialog', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('colors the name of a template where declared and where rendered, and its parameters where declared and where read', async () => {
    const source = '@render row(title)\n<template row(label: string, shown = !label)>{ label }</template>';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['row', 'function'],
      ['row', 'function'],
      ['label', 'variable', 'readonly'],
      ['shown', 'variable', 'readonly'],
      ['label', 'variable', 'readonly'],
      ['label', 'variable', 'readonly']
    ]);
  }, TIMEOUT);

  it('leaves out the types of the casts, which read no variable', async () => {
    const source = '@let label = title;\n<p>{ format(title as label) }</p>';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span }) => source.slice(span.start, span.end))).toEqual(['label']);
  }, TIMEOUT);

  it('colors the @let where declared and where read', async () => {
    const source = '@let label = title;\n@let shout = label + \'!\';\n<p>{ shout }</p>';
    const { analysis } = await project.analyze(source);

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['label', 'variable', 'readonly'],
      ['shout', 'variable', 'readonly'],
      ['label', 'variable', 'readonly'],
      ['shout', 'variable', 'readonly']
    ]);
  }, TIMEOUT);
});

describe('getTemplateSemanticTokens of the syntax of a compiler extension', () => {
  it('colors what the blocks of an extension hold, the variables they declare for their content included', async () => {
    const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child label="{loud}"></my-child> } @other { none }';
    const { analysis } = await project.analyze(source, createRegistry([fakeExtension]));

    expect(getTemplateSemanticTokens(analysis!).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers])).toEqual([
      ['label', 'property'],
      ['loud', 'variable', 'readonly']
    ]);
  }, TIMEOUT);
});

describe('getTemplateSemanticTokens with the tokens of a compiler extension', () => {
  const source = '@shout (title) { inner } @other { none }';
  const analyzeWith = async (semanticTokens: (node: ExtensionNode) => readonly ExtensionSemanticToken[] | undefined) =>
    (await project.analyze(source, createRegistry([defineExtension({ ...fakeExtension, editor: { semanticTokens } })]))).analysis!;
  const described = (analysis: Awaited<ReturnType<typeof analyzeWith>>, report?: () => void) => getTemplateSemanticTokens(analysis, report).map(({ span, type, modifiers }) => [source.slice(span.start, span.end), type, ...modifiers]);

  it('adds what the extension colors in its nodes, sorted with the others', async () => {
    const analysis = await analyzeWith(node => [
      { span: { start: node.span.start, end: node.span.start + 6 }, type: 'decorator' },
      { span: { start: source.indexOf('@other'), end: source.indexOf('@other') + 6 }, type: 'function', modifiers: ['readonly'] }
    ]);

    expect(described(analysis)).toEqual([['@shout', 'decorator'], ['@other', 'function', 'readonly']]);
  }, TIMEOUT);

  it('leaves out and reports the tokens out of the legend and the empty ones', async () => {
    const report = vi.fn();
    const analysis = await analyzeWith(() => [
      { span: { start: 0, end: 6 }, type: 'keyword' as never },
      { span: { start: 0, end: 6 }, type: 'variable', modifiers: ['deprecated' as never] },
      { span: { start: 3, end: 3 }, type: 'variable' },
      { span: { start: 0, end: 6 }, type: 'variable' }
    ]);

    expect(described(analysis, report)).toEqual([['@shout', 'variable']]);
    expect(report).toHaveBeenCalledTimes(3);
    expect(report.mock.calls[0]).toEqual([expect.objectContaining({ message: expect.stringContaining('not in the legend') }), '@acme/fake', 'editor.semanticTokens']);
  }, TIMEOUT);

  it('reports the error of an extension and colors the rest, as without it', async () => {
    const report = vi.fn();
    const analysis = await analyzeWith(() => { throw new Error('broken'); });

    expect(described(analysis, report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/fake', 'editor.semanticTokens');
  }, TIMEOUT);

  it('accepts an extension answering nothing, or giving the editor no function for the tokens', async () => {
    expect(described(await analyzeWith(() => undefined))).toEqual([]);
    expect(getTemplateSemanticTokens((await project.analyze(source, createRegistry([fakeExtension]))).analysis!)).toEqual([]);
  }, TIMEOUT);
});

describe('getTemplateSemanticTokens with the tokens of the elements of a compiler extension', () => {
  const source = '<b audit="save">x</b><i>y</i>';
  const analyzeWith = async (semanticTokens: (element: unknown) => readonly ExtensionSemanticToken[] | undefined) =>
    (await project.analyze(source, createRegistry([createAuditExtension({ element: { semanticTokens } })]))).analysis!;

  it('adds what the extension colors in the elements holding its data', async () => {
    const analysis = await analyzeWith(() => [{ span: { start: 3, end: 8 }, type: 'decorator' }, { span: { start: 9, end: 15 }, type: 'variable', modifiers: ['readonly'] }]);

    expect(getTemplateSemanticTokens(analysis)).toEqual([
      { span: { start: 3, end: 8 }, type: 'decorator', modifiers: [] },
      { span: { start: 9, end: 15 }, type: 'variable', modifiers: ['readonly'] }
    ]);
  }, TIMEOUT);

  it('reports the error of an extension and the tokens out of the legend, colors the rest, and accepts an extension giving none', async () => {
    const report = vi.fn();

    expect(getTemplateSemanticTokens(await analyzeWith(() => { throw new Error('broken'); }), report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.element.semanticTokens');
    expect(getTemplateSemanticTokens(await analyzeWith(() => [{ span: { start: 3, end: 3 }, type: 'decorator' }, { span: { start: 3, end: 5 }, type: 'keyword' as 'decorator' }]), report)).toEqual([]);
    expect(report).toHaveBeenCalledTimes(3);
    expect(report.mock.calls[2][2]).toBe('editor.element.semanticTokens');
    expect(getTemplateSemanticTokens(await analyzeWith(() => undefined))).toEqual([]);
    expect(getTemplateSemanticTokens((await project.analyze(source, createRegistry([createAuditExtension({})]))).analysis!)).toEqual([]);
  }, TIMEOUT);
});
