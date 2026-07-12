import { describe, it, expect, vi, afterEach } from 'vitest';
import { log, logError, newTraceId } from './log';

afterEach(() => vi.restoreAllMocks());

describe('structured logger (FR-HARD-04)', () => {
  it('emits one-line JSON with the canonical shape', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    log('info', 'hello', { traceId: 't1', tenantId: 'ten1' });
    expect(spy).toHaveBeenCalledOnce();
    const parsed = JSON.parse(spy.mock.calls[0]![0] as string);
    expect(parsed).toMatchObject({ level: 'info', src: 'web', msg: 'hello', traceId: 't1', tenantId: 'ten1' });
    expect(typeof parsed.ts).toBe('string');
  });

  it('routes errors to console.error and serializes the Error (message + stack, bounded)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logError('boom', { traceId: 'abc', err: new Error('kaboom') });
    const parsed = JSON.parse(spy.mock.calls[0]![0] as string);
    expect(parsed.level).toBe('error');
    expect(parsed.err.message).toBe('kaboom');
    expect(parsed.err.name).toBe('Error');
    expect(typeof parsed.err.stack).toBe('string');
  });

  it('omits err when none is given', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    log('info', 'noerr');
    const parsed = JSON.parse(spy.mock.calls[0]![0] as string);
    expect('err' in parsed).toBe(false);
  });

  it('newTraceId returns a non-empty unique string', () => {
    const a = newTraceId();
    const b = newTraceId();
    expect(a).toBeTruthy();
    expect(a).not.toBe(b);
  });
});
