import { beforeEach, describe, expect, it } from 'vitest';
import { clearTransformRegistry, findFailedComponents, isTransformedFile, registerTransformedFile, setFailedComponent } from './transform-registry';

beforeEach(() => {
  clearTransformRegistry();
});

describe('transform-registry', () => {
  it('tells the files an environment transformed, registered once or more', () => {
    registerTransformedFile('client', '/src/main.ts');
    registerTransformedFile('client', '/src/main.ts');
    registerTransformedFile('client', '/src/app.xd.component.ts');

    expect(isTransformedFile('client', '/src/main.ts')).toBe(true);
    expect(isTransformedFile('client', '/src/app.xd.component.ts')).toBe(true);
    expect(isTransformedFile('client', '/src/entry-server.ts')).toBe(false);
  });

  it('keeps the files of each environment apart', () => {
    registerTransformedFile('ssr', '/src/entry-server.ts');

    expect(isTransformedFile('ssr', '/src/entry-server.ts')).toBe(true);
    expect(isTransformedFile('client', '/src/entry-server.ts')).toBe(false);
  });

  it('gives the files of the components an environment could not compile, until every environment compiles them', () => {
    setFailedComponent('client', '/src/a.xd.component.ts', false);
    expect(findFailedComponents()).toEqual(new Set());

    setFailedComponent('client', '/src/a.xd.component.ts', true);
    setFailedComponent('ssr', '/src/a.xd.component.ts', true);
    setFailedComponent('client', '/src/b.xd.component.ts', true);
    setFailedComponent('client', '/src/a.xd.component.ts', false);
    expect(findFailedComponents()).toEqual(new Set(['/src/a.xd.component.ts', '/src/b.xd.component.ts']));

    setFailedComponent('ssr', '/src/a.xd.component.ts', false);
    expect(findFailedComponents()).toEqual(new Set(['/src/b.xd.component.ts']));
  });

  it('forgets every file once cleared', () => {
    registerTransformedFile('client', '/src/main.ts');
    setFailedComponent('client', '/src/a.xd.component.ts', true);

    clearTransformRegistry();

    expect(findFailedComponents()).toEqual(new Set());
    expect(isTransformedFile('client', '/src/main.ts')).toBe(false);
  });
});
