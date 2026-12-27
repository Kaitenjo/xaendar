import { describe, expect, it } from 'vitest';
import { runtimeBootstrapTs } from './runtime-bootstrap-ts';

describe('runtimeBootstrapTs()', () => {
  it('starts the language of the page before importing the routes and the components, and the router on the paths of the languages', () => {
    const content = runtimeBootstrapTs('my-app-root', true, true);

    expect(content).toContain('import catalogs from \'virtual:xaendar-i18n\';');
    const steps = [
      'await startI18n(catalogs);',
      'await import(\'./app.routes\')',
      'provideRouter(routes, withBases(catalogs.bases!, setLocale))',
      'await import(\'./my-app-root/my-app-root.xd.component\');',
      'defineRouterOutlet();'
    ].map(step => content.indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual(steps.toSorted((a, b) => a - b));
  });

  it('is the same whether the pages of a project with a router are rendered on the server or not', () => {
    expect(runtimeBootstrapTs('my-app-root', true, false)).toBe(runtimeBootstrapTs('my-app-root', true, true));
  });

  it('reads the language the server wrote on the page in a project without a router', () => {
    const content = runtimeBootstrapTs('my-app-root', false, true);

    expect(content).toContain('await startI18n(catalogs);\nawait import(\'./my-app-root/my-app-root.xd.component\');');
    expect(content).not.toContain('@xaendar/router');
    expect(content).not.toContain('localStorage');
  });

  it('reads the language remembered, else the ones of the browser, in a project rendering in the browser only', () => {
    expect(runtimeBootstrapTs('my-app-root', false, false)).toContain('await startI18n(catalogs, { locale: [localStorage.getItem(\'locale\'), ...navigator.languages] });');
  });
});
