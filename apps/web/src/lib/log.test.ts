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

  it('routes errors to console.error and emits only safe error metadata', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logError('boom', { traceId: 'abc', err: new Error('kaboom') });
    const parsed = JSON.parse(spy.mock.calls[0]![0] as string);
    expect(parsed.level).toBe('error');
    expect(parsed.err).toEqual({ name: 'Error' });
  });

  it('keeps operational error metadata while removing messages, stacks and nested provider data', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = Object.assign(new Error('alice@example.invalid password=secret-password'), {
      name: 'PostgresError', code: '23505',
      detail: 'email=alice@example.invalid', query: 'insert into contacts values (private-record)',
      cause: new Error('Bearer secret-access-token'),
    });
    logError('database operation failed', { traceId: 'trace-1', tenantId: 'tenant-1', path: 'crm.contacts.create', err });
    const line = spy.mock.calls[0]![0] as string;
    expect(JSON.parse(line)).toMatchObject({
      traceId: 'trace-1', tenantId: 'tenant-1', path: 'crm.contacts.create',
      err: { name: 'PostgresError', code: '23505' },
    });
    expect(line).not.toContain('alice@example.invalid');
    expect(line).not.toContain('secret-password');
    expect(line).not.toContain('secret-access-token');
    expect(line).not.toContain('private-record');
    expect(JSON.parse(line).err).not.toHaveProperty('message');
    expect(JSON.parse(line).err).not.toHaveProperty('stack');
  });

  it('reports the SQLSTATE of a wrapped query failure without its SQL or parameters', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('Failed query: select 1 where email = $1\nparams: alice@example.invalid', {
      cause: Object.assign(new Error('duplicate'), { code: '23505' }),
    });
    logError('database operation failed', { err });
    const line = spy.mock.calls[0]![0] as string;
    expect(JSON.parse(line).err).toEqual({ name: 'Error', code: '23505' });
    expect(line).not.toContain('alice@example.invalid');
    expect(line).not.toContain('Failed query');
  });

  it('does not stringify arbitrary thrown values or leak sensitive error names and codes', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const throwing = { toString: () => { throw new Error('must not stringify'); } };
    expect(() => logError('unexpected failure', { err: throwing })).not.toThrow();
    logError('unexpected failure', { err: 'Bearer private-token' });
    logError('unexpected failure', { err: Object.assign(new Error('private-data'), { name: 'private@example.invalid', code: 'private-token' }) });
    for (const [line] of spy.mock.calls) {
      expect(line).not.toContain('private');
      expect(line).not.toContain('Bearer');
    }
  });

  it('retains recognized HTTP status and error kind without raw response bodies', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logError('embedding request failed', {
      err: Object.assign(new Error('provider body with private information'), { name: 'EmbedHttpError', status: 503 }),
    });
    expect(JSON.parse(spy.mock.calls[0]![0] as string).err).toEqual({ name: 'EmbedHttpError', status: 503 });
  });

  it('preserves framework and network codes while keeping large provider errors bounded', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logError('request failed', {
      traceId: 'trace-2', path: 'crm.contacts.create', type: 'mutation',
      err: Object.assign(new Error('private-provider-response'.repeat(1000)), {
        name: 'TRPCError', code: 'INTERNAL_SERVER_ERROR',
      }),
    });
    const line = spy.mock.calls[0]![0] as string;
    expect(line.length).toBeLessThan(500);
    expect(JSON.parse(line)).toMatchObject({
      traceId: 'trace-2', path: 'crm.contacts.create', type: 'mutation',
      err: { name: 'TRPCError', code: 'INTERNAL_SERVER_ERROR' },
    });
    expect(line).not.toContain('private-provider-response');
  });

  it('does not fail logging when diagnostic properties have throwing getters', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('private-provider-response');
    Object.defineProperty(err, 'code', { get: () => { throw new Error('private-getter-error'); } });
    expect(() => logError('request failed', { err })).not.toThrow();
    expect(JSON.parse(spy.mock.calls[0]![0] as string).err).toEqual({ name: 'UnknownError' });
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
