import { describe, expect, it } from 'vitest';
import { describeStatus } from './describe-status.utils';

describe('describeStatus', () => {
  it('names the status, its text and the address', () => {
    expect(describeStatus(new Response(null, { status: 404, statusText: 'Not Found' }), '/api/users/7')).toBe('HTTP 404 Not Found for /api/users/7');
  });

  it('leaves out what is empty', () => {
    expect(describeStatus(new Response(null, { status: 500 }), '')).toBe('HTTP 500');
  });
});
