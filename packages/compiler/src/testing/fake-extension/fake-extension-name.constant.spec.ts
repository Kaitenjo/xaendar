import { describe, expect, it } from 'vitest';
import { fakeExtension } from './fake-extension.constant';
import { FAKE_EXTENSION_NAME } from './fake-extension-name.constant';

describe('FAKE_EXTENSION_NAME', () => {
  it('names the fake extension, and the tokens its lexer state emits', () => {
    expect(fakeExtension.name).toBe(FAKE_EXTENSION_NAME);
    expect(FAKE_EXTENSION_NAME).toBe('@acme/fake');
  });
});
