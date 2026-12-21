import { beforeEach, describe, expect, it } from 'vitest';
import { clearTransformRegistry, isTransformedFile, registerTransformedFile } from './transform-registry';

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

  it('forgets every file once cleared', () => {
    registerTransformedFile('client', '/src/main.ts');

    clearTransformRegistry();

    expect(isTransformedFile('client', '/src/main.ts')).toBe(false);
  });
});
