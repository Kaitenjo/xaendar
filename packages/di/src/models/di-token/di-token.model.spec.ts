import { describe, expect, it } from 'vitest';
import { DIToken } from './di-token.model';

describe('DIToken', () => {
  it('holds its description and its factory', () => {
    const factory = (): string => '/api';
    const token = new DIToken('API_URL', { factory });
    expect(token.description).toBe('API_URL');
    expect(token.factory).toBe(factory);
    expect(new DIToken('THEME').factory).toBeUndefined();
  });

  it('is named by its description', () => {
    expect(String(new DIToken('API_URL'))).toBe('DIToken(API_URL)');
  });
});
