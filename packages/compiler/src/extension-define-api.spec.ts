import { expect, it, vi } from 'vitest';

it('loads no TypeScript, which the language server holds already', async () => {
  vi.doMock('typescript', () => {
    throw new Error('TypeScript is loaded');
  });

  const { defineExtension, EXTENSION_API_VERSION, getTemplateSpan } = await import('./extension-define-api');

  expect(defineExtension({ name: '@acme/links', apiVersion: EXTENSION_API_VERSION })).toMatchObject({ name: '@acme/links' });
  expect(getTemplateSpan).toBeTypeOf('function');
  await expect(import('./extension-api')).rejects.toThrow();
});
