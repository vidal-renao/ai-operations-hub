const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

function randomHex(bytes: number): string {
  const data = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(data);
  return Array.from(data, (value) => value.toString(16).padStart(2, '0')).join('');
}

export interface TraceContext {
  traceId: string;
  parentSpanId: string | null;
  spanId: string;
  traceFlags: string;
  traceparent: string;
}

export function resolveTraceContext(header: string | null): TraceContext {
  const match = header?.trim().match(TRACEPARENT);
  const incomingTraceId = match?.[1]?.toLowerCase();
  const incomingSpanId = match?.[2]?.toLowerCase();
  const incomingFlags = match?.[3]?.toLowerCase();
  const validTrace = Boolean(incomingTraceId && !/^0+$/.test(incomingTraceId));
  const validSpan = Boolean(incomingSpanId && !/^0+$/.test(incomingSpanId));
  const traceId = validTrace ? incomingTraceId! : randomHex(16);
  const spanId = randomHex(8);
  const flags = incomingFlags ?? '01';
  return {
    traceId,
    parentSpanId: validSpan ? incomingSpanId! : null,
    spanId,
    traceFlags: flags,
    traceparent: `00-${traceId}-${spanId}-${flags}`,
  };
}
