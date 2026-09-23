import { describe, expect, it } from 'vitest';
import { resolveTraceContext } from './trace-context';

describe('W3C trace context', () => {
  it('continues a valid incoming trace and creates a new span id', () => {
    const incoming = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const ctx = resolveTraceContext(incoming);
    expect(ctx.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(ctx.parentSpanId).toBe('00f067aa0ba902b7');
    expect(ctx.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(ctx.traceparent).toMatch(/^00-4bf92f3577b34da6a3ce929d0e0e4736-[0-9a-f]{16}-01$/);
  });

  it('rejects malformed or all-zero incoming ids and starts a fresh trace', () => {
    for (const header of [null, 'bad', '00-00000000000000000000000000000000-0000000000000000-01']) {
      const ctx = resolveTraceContext(header);
      expect(ctx.traceId).toMatch(/^[0-9a-f]{32}$/);
      expect(ctx.traceId).not.toBe('00000000000000000000000000000000');
      expect(ctx.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    }
  });
});
