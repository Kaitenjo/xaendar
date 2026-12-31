import { beforeEach, describe, expect, it } from 'vitest';
import { clearStyleDependenciesForComponent, clearStyleRegistry, findComponentPathsForStyleDependency, findFailedStyleModules, registerStyleDependency, setFailedStyleModule } from './style-registry';

beforeEach(() => {
  clearStyleRegistry();
});

describe('style-registry', () => {
  it('maps a style file to every component depending on it', () => {
    registerStyleDependency('/src/shared.css', '/src/a.xd.component.ts');
    registerStyleDependency('/src/shared.css', '/src/b.xd.component.ts');
    registerStyleDependency('/src/shared.css', '/src/a.xd.component.ts');

    expect(findComponentPathsForStyleDependency('/src/shared.css')).toEqual(new Set(['/src/a.xd.component.ts', '/src/b.xd.component.ts']));
    expect(findComponentPathsForStyleDependency('/src/other.css')).toBeUndefined();
  });

  it('clears the style dependencies of a component, dropping files no longer depended on', () => {
    registerStyleDependency('/src/shared.css', '/src/a.xd.component.ts');
    registerStyleDependency('/src/a.css', '/src/a.xd.component.ts');
    registerStyleDependency('/src/shared.css', '/src/b.xd.component.ts');

    clearStyleDependenciesForComponent('/src/a.xd.component.ts');

    expect(findComponentPathsForStyleDependency('/src/shared.css')).toEqual(new Set(['/src/b.xd.component.ts']));
    expect(findComponentPathsForStyleDependency('/src/a.css')).toBeUndefined();
  });

  it('ignores components without registered style dependencies', () => {
    registerStyleDependency('/src/shared.css', '/src/a.xd.component.ts');

    clearStyleDependenciesForComponent('/src/unknown.xd.component.ts');

    expect(findComponentPathsForStyleDependency('/src/shared.css')).toEqual(new Set(['/src/a.xd.component.ts']));
  });

  it('gives the style modules an environment failed to load, forgetting one once every environment loads it', () => {
    setFailedStyleModule('client', 'a', '/src/a.scss');
    setFailedStyleModule('client', 'b', '/src/b.scss');
    setFailedStyleModule('ssr', 'a', '/src/a.scss');
    setFailedStyleModule('client', 'a', undefined);
    setFailedStyleModule('other', 'a', undefined);
    expect(findFailedStyleModules(() => true)).toEqual(new Map([['a', '/src/a.scss'], ['b', '/src/b.scss']]));

    setFailedStyleModule('ssr', 'a', undefined);
    expect(findFailedStyleModules(() => true)).toEqual(new Map([['b', '/src/b.scss']]));
  });

  it('resets every mapping', () => {
    registerStyleDependency('/src/shared.css', '/src/a.xd.component.ts');
    setFailedStyleModule('client', 'a', '/src/a.scss');

    clearStyleRegistry();

    expect(findComponentPathsForStyleDependency('/src/shared.css')).toBeUndefined();
    expect(findFailedStyleModules(() => true)).toEqual(new Map());
  });
});
