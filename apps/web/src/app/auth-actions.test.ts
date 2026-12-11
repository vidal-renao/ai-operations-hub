import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const redirect = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const signOutOfEntra = vi.fn<(to: string) => Promise<void>>(async () => undefined);

vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/auth-handlers', () => ({ signOutOfEntra }));

const { signOutAction } = await import('./auth-actions');

describe('signOutAction', () => {
  const original = process.env['AUTH_MODE'];
  beforeEach(() => {
    redirect.mockClear();
    signOutOfEntra.mockClear();
  });
  afterEach(() => {
    if (original === undefined) delete process.env['AUTH_MODE'];
    else process.env['AUTH_MODE'] = original;
  });

  it('demo mode (default): redirects to / and never touches Auth.js', async () => {
    delete process.env['AUTH_MODE'];
    await expect(signOutAction()).rejects.toThrow('NEXT_REDIRECT:/');
    expect(signOutOfEntra).not.toHaveBeenCalled();
  });

  it('entra mode: ends the session and sends the user to /login', async () => {
    process.env['AUTH_MODE'] = 'entra';
    await signOutAction();
    expect(signOutOfEntra).toHaveBeenCalledTimes(1);
    expect(signOutOfEntra).toHaveBeenCalledWith('/login');
    expect(redirect).not.toHaveBeenCalled();
  });

  it('an invalid AUTH_MODE fails closed (throws) instead of silently acting', async () => {
    process.env['AUTH_MODE'] = 'ENTRA-ish';
    await expect(signOutAction()).rejects.toThrow(/Invalid AUTH_MODE/);
    expect(signOutOfEntra).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
