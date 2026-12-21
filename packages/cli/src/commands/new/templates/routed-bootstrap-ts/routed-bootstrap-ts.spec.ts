import { describe, expect, it } from 'vitest';
import { routedBootstrapTs } from './routed-bootstrap-ts';

describe('routedBootstrapTs()', () => {
  it('starts the router on the routes of the application before importing the root component, then defines the outlet', () => {
    const content = routedBootstrapTs('my-app-root');

    expect(content).toContain('import { routes } from \'./app.routes\';');
    expect(content).toContain('await provideRoot(provideRouter(routes));\nawait import(\'./my-app-root/my-app-root.xd.component\');\ndefineRouterOutlet();');
  });
});
