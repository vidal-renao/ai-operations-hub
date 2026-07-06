import { describe, it, expect } from 'vitest';
import { retryBackoffSeconds, isFinalAttempt } from './retry';

describe('retryBackoffSeconds', () => {
  it('doubles per failed attempt: 60s, 120s, 240s', () => {
    expect(retryBackoffSeconds(1)).toBe(60);
    expect(retryBackoffSeconds(2)).toBe(120);
    expect(retryBackoffSeconds(3)).toBe(240);
  });

  it('caps at 15 minutes', () => {
    expect(retryBackoffSeconds(10)).toBe(15 * 60);
    expect(retryBackoffSeconds(100)).toBe(15 * 60);
  });

  it('tolerates a zero/negative attempt (treated as first)', () => {
    expect(retryBackoffSeconds(0)).toBe(60);
    expect(retryBackoffSeconds(-3)).toBe(60);
  });
});

describe('isFinalAttempt', () => {
  it('run keeps retrying while attempts < maxAttempts', () => {
    expect(isFinalAttempt(1, 3)).toBe(false);
    expect(isFinalAttempt(2, 3)).toBe(false);
  });

  it('run fails permanently at the attempts budget', () => {
    expect(isFinalAttempt(3, 3)).toBe(true);
    expect(isFinalAttempt(4, 3)).toBe(true);
  });
});
