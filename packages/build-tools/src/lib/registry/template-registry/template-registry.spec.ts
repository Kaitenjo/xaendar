import { beforeEach, describe, expect, it } from 'vitest';
import { clearTemplateRegistry, findComponentPathsForTemplate, findFailedTemplateModules, registerTemplatePath, removeComponentPath, setFailedTemplateModule } from './template-registry';

beforeEach(() => {
  clearTemplateRegistry();
});

describe('template-registry', () => {
  it('maps a template to every component declaring it', () => {
    registerTemplatePath('/src/card.html', '/src/a.xd.component.ts');
    registerTemplatePath('/src/card.html', '/src/b.xd.component.ts');
    registerTemplatePath('/src/card.html', '/src/a.xd.component.ts');

    expect(findComponentPathsForTemplate('/src/card.html')).toEqual(new Set(['/src/a.xd.component.ts', '/src/b.xd.component.ts']));
    expect(findComponentPathsForTemplate('/src/other.html')).toBeUndefined();
  });

  it('removes a component, dropping the templates no other component declares', () => {
    registerTemplatePath('/src/card.html', '/src/a.xd.component.ts');
    registerTemplatePath('/src/a.html', '/src/a.xd.component.ts');
    registerTemplatePath('/src/card.html', '/src/b.xd.component.ts');

    removeComponentPath('/src/a.xd.component.ts');

    expect(findComponentPathsForTemplate('/src/card.html')).toEqual(new Set(['/src/b.xd.component.ts']));
    expect(findComponentPathsForTemplate('/src/a.html')).toBeUndefined();
  });

  it('ignores components without registered templates', () => {
    registerTemplatePath('/src/card.html', '/src/a.xd.component.ts');

    removeComponentPath('/src/unknown.xd.component.ts');

    expect(findComponentPathsForTemplate('/src/card.html')).toEqual(new Set(['/src/a.xd.component.ts']));
  });

  it('gives the template modules an environment failed to load, until every environment loads them', () => {
    setFailedTemplateModule('client', 'card', undefined);
    expect(findFailedTemplateModules(() => true)).toEqual(new Map());

    setFailedTemplateModule('client', 'card', '/src/card.html');
    setFailedTemplateModule('ssr', 'card', '/src/card.html');
    setFailedTemplateModule('client', 'tabs', '/src/tabs.html');
    setFailedTemplateModule('client', 'card', undefined);
    expect(findFailedTemplateModules(() => true)).toEqual(new Map([['tabs', '/src/tabs.html'], ['card', '/src/card.html']]));

    setFailedTemplateModule('ssr', 'card', undefined);
    expect(findFailedTemplateModules(() => true)).toEqual(new Map([['tabs', '/src/tabs.html']]));
  });

  it('resets every mapping', () => {
    registerTemplatePath('/src/card.html', '/src/a.xd.component.ts');
    setFailedTemplateModule('client', 'card', '/src/card.html');

    clearTemplateRegistry();

    expect(findFailedTemplateModules(() => true)).toEqual(new Map());
    expect(findComponentPathsForTemplate('/src/card.html')).toBeUndefined();
  });
});
