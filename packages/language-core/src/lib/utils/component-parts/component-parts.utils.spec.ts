import { type ComponentOrDirectiveMetadata, createRegistry } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { describe, expect, it, vi } from 'vitest';
import { getComponentParts } from './component-parts.utils';

/**
 * The metadata of a component of the project, declared in `/src/tabs/tabs.ts`.
 */
const component = (templateUrl?: string) => ({ type: 'component', className: 'Tabs', selector: 'x-tabs', modulePath: '/src/tabs/tabs.ts', templateUrl, properties: new Map(), events: new Map() }) as unknown as ComponentOrDirectiveMetadata;

describe('getComponentParts', () => {
  it('reads the parts of the template of a component of the project, again only when its text changes', () => {
    let text = '<button part="tab"></button>';
    const read = vi.fn((fileName: string) => (fileName.replaceAll('\\', '/').endsWith('/src/tabs/tabs.html') ? text : undefined));
    const first = getComponentParts(component('./tabs.html'), read);
    expect(first).toEqual({ names: ['tab'] });
    expect(getComponentParts(component('./tabs.html'), read)).toBe(first);

    text = '<button part="tab" part.selected="{on}"></button>';
    expect(getComponentParts(component('./tabs.html'), read)).toEqual({ names: ['tab', 'selected'] });
  });

  it('reads the parts of a template using the syntax of the compiler extensions, kept apart for each set of extensions', () => {
    const read = (fileName: string) => (fileName.replaceAll('\\', '/').endsWith('/src/tabs/tabs.html') ? '@shout (name()) { <b part="loud"></b> } @other { <i part="quiet"></i> }' : undefined);
    const registry = createRegistry([fakeExtension]);
    const extended = getComponentParts(component('./tabs.html'), read, registry);

    expect(extended).toEqual({ names: ['loud', 'quiet'] });
    expect(getComponentParts(component('./tabs.html'), read, registry)).toBe(extended);
    // The empty registry is no extension: the block is no syntax
    expect(getComponentParts(component('./tabs.html'), read, createRegistry([]))).toBeUndefined();
    expect(getComponentParts(component('./tabs.html'), read)).toBeUndefined();
  });

  it('knows no part of a template that cannot be read or parsed, nor of a directive', () => {
    expect(getComponentParts(component('./missing.html'), () => undefined)).toBeUndefined();
    expect(getComponentParts(component('./broken.html'), () => '<p part.="{a}"></p>')).toBeUndefined();
    expect(getComponentParts({ type: 'directive' } as ComponentOrDirectiveMetadata, () => '')).toBeUndefined();
  });

  it('gives none for a component without template, and the ones of its manifest for a component of a library', () => {
    expect(getComponentParts(component(), () => undefined)).toEqual({ names: [] });

    const parts = { names: ['icon'], open: true } as const;
    expect(getComponentParts({ ...component(), library: {}, parts } as unknown as ComponentOrDirectiveMetadata)).toBe(parts);
    expect(getComponentParts({ ...component(), library: {} } as unknown as ComponentOrDirectiveMetadata)).toBeUndefined();
  });
});
