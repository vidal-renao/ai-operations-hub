import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  withTimeout, CircuitBreaker, LlmTimeoutError, LlmCircuitOpenError,
} from './llm-guard';

afterEach(() => {
  vi.useRealTimers();
});

describe('withTimeout', () => {
  it('resolves when the call finishes inside the window', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 1000, 'fast')).resolves.toBe('ok');
  });

  it('rejects with LlmTimeoutError when the call hangs', async () => {
    vi.useFakeTimers();
    const hang = new Promise<never>(() => {});
    const p = withTimeout(hang, 30_000, 'classify:node-1');
    const assertion = expect(p).rejects.toThrow(LlmTimeoutError);
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });
});

describe('CircuitBreaker', () => {
  const failing = (): Promise<never> => Promise.reject(new Error('provider down'));

  it('passes results through while closed', async () => {
    const breaker = new CircuitBreaker(5, 60_000);
    await expect(breaker.exec(() => Promise.resolve(42))).resolves.toBe(42);
  });

  it('opens after N consecutive failures and fails fast', async () => {
    let nowMs = 0;
    const breaker = new CircuitBreaker(5, 60_000, () => nowMs);

    for (let i = 0; i < 5; i++) {
      await expect(breaker.exec(failing)).rejects.toThrow('provider down');
    }
    // Circuit open: the underlying call is not even attempted.
    const spy = vi.fn(failing);
    await expect(breaker.exec(spy)).rejects.toThrow(LlmCircuitOpenError);
    expect(spy).not.toHaveBeenCalled();

    // After cooldown it lets a probe call through again.
    nowMs = 60_001;
    await expect(breaker.exec(() => Promise.resolve('recovered'))).resolves.toBe('recovered');
  });

  it('a success resets the consecutive-failure counter', async () => {
    const breaker = new CircuitBreaker(3, 60_000, () => 0);
    await expect(breaker.exec(failing)).rejects.toThrow('provider down');
    await expect(breaker.exec(failing)).rejects.toThrow('provider down');
    await expect(breaker.exec(() => Promise.resolve('ok'))).resolves.toBe('ok');
    // Two more failures do NOT open the circuit (counter was reset).
    await expect(breaker.exec(failing)).rejects.toThrow('provider down');
    await expect(breaker.exec(failing)).rejects.toThrow('provider down');
    await expect(breaker.exec(() => Promise.resolve('still closed'))).resolves.toBe('still closed');
  });
});
