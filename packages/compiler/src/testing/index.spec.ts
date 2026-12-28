import { describe, expect, it } from 'vitest';
import * as testing from '@xaendar/compiler/testing';

describe('@xaendar/compiler/testing', () => {
  it('exports the helpers to specify an extension', () => {
    expect(Object.keys(testing).sort()).toEqual(['checkModuleWith', 'checkWith', 'compileWith', 'fakeExtension']);
  });
});
