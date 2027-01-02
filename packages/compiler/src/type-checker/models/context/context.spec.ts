import { describe, expect, it } from 'vitest';
import { ComponentMetadata } from '../../../types/component-metadata.type';
import { ComponentOrDirectiveMetadata } from '../../../types/component-or-directive-metadata.type';
import type { DirectiveArgumentCheck } from '../../types/directive-argument-check.type';
import { TypeCheckContext } from './context';

const component = { type: 'component', selector: 'my-a' } as unknown as ComponentMetadata;
const directive = { type: 'directive', selector: 'my-a' } as unknown as ComponentOrDirectiveMetadata;

describe('TypeCheckContext', () => {
  it('finds an imported component by its selector', () => {
    const context = new TypeCheckContext();
    context.addImport(directive, component);

    expect(context.getImportBySelector('my-a')).toBe(component);
  });

  it('ignores directives and unknown selectors', () => {
    const context = new TypeCheckContext();
    context.addImport(directive, component);

    expect(context.getImportBySelector('my-c')).toBeUndefined();
    expect(new TypeCheckContext().getImportBySelector('my-a')).toBeUndefined();
  });

  it('finds an imported directive by its selector, ignoring components', () => {
    const context = new TypeCheckContext();
    context.addImport(component, directive);

    expect(context.getDirectiveBySelector('my-a')).toBe(directive);
    expect(context.getDirectiveBySelector('my-c')).toBeUndefined();
    expect(new TypeCheckContext().getDirectiveBySelector('my-a')).toBeUndefined();
  });

  it('inherits the directives of its ancestor scopes', () => {
    const root = new TypeCheckContext();
    root.addImport(directive);

    expect(new TypeCheckContext(new TypeCheckContext(root)).getDirectiveBySelector('my-a')).toBe(directive);
  });

  it('inherits the imports of its ancestor scopes', () => {
    const root = new TypeCheckContext();
    root.addImport(component);
    const child = new TypeCheckContext(new TypeCheckContext(root));
    child.addIdentifier('item');

    expect(child.getImportBySelector('my-a')).toBe(component);
    expect(child.hasIdentifier('item')).toBe(true);
    expect(child.getImportBySelector('my-z')).toBeUndefined();
  });

  it('records the instantiations of the generic components in the outermost scope, for the whole template', () => {
    const root = new TypeCheckContext();
    const nested = new TypeCheckContext(new TypeCheckContext(root));
    nested.addInstantiation(12);

    expect(root.hasInstantiation(12)).toBe(true);
    expect(new TypeCheckContext(root).hasInstantiation(12)).toBe(true);
    expect(nested.hasInstantiation(40)).toBe(false);
  });

  it('records in the outermost scope that the template declares templates, registering their namespace', () => {
    const root = new TypeCheckContext();
    const nested = new TypeCheckContext(new TypeCheckContext(root));
    expect(root.usesTemplateHelpers).toBe(false);

    nested.addUnresolvableIdentifier('row');
    nested.addTemplate('row', 'svg');

    expect(root.usesTemplateHelpers).toBe(true);
    expect(nested.usesTemplateHelpers).toBe(true);
    expect(nested.getTemplateNamespace('row')).toBe('svg');
  });

  it('returns the constant holding the value of a signal narrowed in this scope or in an ancestor one', () => {
    const parent = new TypeCheckContext();
    parent.addNarrowedSignal('user', { value: '__if0_user', reads: 0, lines: [] });
    const child = new TypeCheckContext(new TypeCheckContext(parent));

    expect(child.getNarrowedSignal('user')).toBe('__if0_user');
    expect(parent.getNarrowedSignal('user')).toBe('__if0_user');
    expect(child.getNarrowedSignal('count')).toBeUndefined();
  });

  it('tells that a signal is not narrowed where a closer scope declares a variable named like it', () => {
    const parent = new TypeCheckContext();
    parent.addNarrowedSignal('user', { value: '__if0_user', reads: 0, lines: [] });
    parent.addNarrowedSignal('user.name', { value: '__if0_user·name', reads: 0, lines: [] });
    const loop = new TypeCheckContext(parent);
    loop.addUnresolvableIdentifier('user', 'signal');

    expect(new TypeCheckContext(loop).getNarrowedSignal('user')).toBeUndefined();
    expect(new TypeCheckContext(loop).getNarrowedSignal('user.name')).toBeUndefined();
    expect(parent.getNarrowedSignal('user.name')).toBe('__if0_user·name');
  });

  it('keeps in the outermost scope the calls of the variables of the template', () => {
    const root = new TypeCheckContext();
    const call = { name: 'row', span: { start: 0, end: 3 } };
    new TypeCheckContext(root).recordVariableCall(call);
    root.recordVariableCall(call);

    expect(root.variableCalls).toEqual([call, call]);
  });

  it('forgets the optional constants of a signal read once', () => {
    const context = new TypeCheckContext();
    context.addNarrowedSignal('a', { value: '__if0_a', reads: 1, lines: [] });
    context.addNarrowedSignal('b', { value: '__if0_b', reads: 1, optional: true, lines: [] });
    context.addNarrowedSignal('c', { value: '__if0_c', reads: 1, optional: true, lines: [] });
    new TypeCheckContext(context).getNarrowedSignal('c');

    expect(context.takeNarrowedSignals().map(({ value }) => value)).toEqual(['__if0_a', '__if0_c']);
    expect(context.getNarrowedSignal('b')).toBeUndefined();
  });

  it('defaults the event map to globalThis.HTMLElementEventMap', () => {
    expect(new TypeCheckContext().eventMap).toBe('globalThis.HTMLElementEventMap');
    expect(new TypeCheckContext(new TypeCheckContext()).eventMap).toBe('globalThis.HTMLElementEventMap');
  });

  it('types the events through the event map of the namespace of its closest ancestor scope declaring one', () => {
    const svg = new TypeCheckContext(new TypeCheckContext(), 'svg');

    expect(new TypeCheckContext(new TypeCheckContext(svg)).eventMap).toBe('globalThis.SVGElementEventMap');
    expect(new TypeCheckContext(svg, 'mathml').eventMap).toBe('globalThis.MathMLElementEventMap');
    expect(new TypeCheckContext(svg, 'html').eventMap).toBe('globalThis.HTMLElementEventMap');
  });

  it('keeps the expressions whose values TypeScript accepts whatever they are in the outermost scope', () => {
    const root = new TypeCheckContext();
    const child = new TypeCheckContext(root);
    expect(child.renderedValues).toBeUndefined();

    child.recordRenderedValue({ start: 1, role: 'text' });
    root.recordRenderedValue({ start: 5, role: 'condition' });
    expect(child.renderedValues).toEqual([{ start: 1, role: 'text' }, { start: 5, role: 'condition' }]);
    expect(root.renderedValues).toBe(child.renderedValues);
  });

  it('keeps the arguments of the directives the extensions know in the outermost scope', () => {
    const root = new TypeCheckContext();
    const child = new TypeCheckContext(new TypeCheckContext(root));
    expect(child.directiveArguments).toBeUndefined();

    const [first, second] = [{}, {}] as DirectiveArgumentCheck[];
    child.recordDirectiveArguments([first]);
    root.recordDirectiveArguments([second]);
    expect(child.directiveArguments).toEqual([first, second]);
    expect(root.directiveArguments).toBe(child.directiveArguments);
  });
});
