import { afterEach, describe, expect, it, vi } from 'vitest';
import cases from '../../../../../../tests/fixtures/gate-redirects.json';
import { POST } from './route';

afterEach(() => vi.unstubAllEnvs());

function request(key: string, from = '/'): Request {
  return new Request('https://hub.example/api/gate', {
    method: 'POST',
    body: new URLSearchParams({ key, from }),
  });
}

describe('EARS-SEC-001 — gate redirects stay on the application origin', () => {
  it.each(cases)('$name', async ({ from, expected }) => {
    vi.stubEnv('ACCESS_KEY', 'test-access-key');
    const response = await POST(request('test-access-key', from));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`https://hub.example${expected}`);
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
    expect(response.headers.get('set-cookie')).toContain('Secure');
  });

  it('keeps the gate closed when no access key is configured', async () => {
    vi.stubEnv('ACCESS_KEY', '');
    const response = await POST(request('test-access-key'));
    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('rejects an incorrect key without setting a session cookie', async () => {
    vi.stubEnv('ACCESS_KEY', 'test-access-key');
    const response = await POST(request('wrong-key', '/app/novatech-msp/dashboard'));
    const target = new URL(response.headers.get('location')!);
    expect(target.pathname).toBe('/gate');
    expect(target.searchParams.get('error')).toBe('1');
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
