import { describe, it, expect } from 'vitest';
import { classifyRun, type ReapCandidate } from './reaper';

const NOW = 1_800_000_000_000;
const TIMEOUT = 10 * 60 * 1000; // 10 min

function run(over: Partial<ReapCandidate>): ReapCandidate {
  return { status: 'running', startedAt: new Date(NOW - TIMEOUT - 1), attempts: 1, maxAttempts: 3, ...over };
}

describe('classifyRun', () => {
  it('requeue: stale run with attempts remaining', () => {
    expect(classifyRun(run({ attempts: 1, maxAttempts: 3 }), NOW, TIMEOUT)).toBe('requeue');
  });

  it('fail: stale run with attempts exhausted', () => {
    expect(classifyRun(run({ attempts: 3, maxAttempts: 3 }), NOW, TIMEOUT)).toBe('fail');
  });

  it('skip: fresh run still inside the visibility window', () => {
    expect(classifyRun(run({ startedAt: new Date(NOW - 1000) }), NOW, TIMEOUT)).toBe('skip');
  });

  it('skip: run just under the timeout is still fresh', () => {
    expect(classifyRun(run({ startedAt: new Date(NOW - TIMEOUT + 1) }), NOW, TIMEOUT)).toBe('skip');
  });

  it('reap: run at/over the timeout is stale (age >= timeout)', () => {
    expect(classifyRun(run({ startedAt: new Date(NOW - TIMEOUT), attempts: 1 }), NOW, TIMEOUT)).toBe('requeue');
  });

  it('skip: not in running state', () => {
    expect(classifyRun(run({ status: 'succeeded' }), NOW, TIMEOUT)).toBe('skip');
    expect(classifyRun(run({ status: 'queued' }), NOW, TIMEOUT)).toBe('skip');
  });

  it('skip: running but no startedAt (defensive)', () => {
    expect(classifyRun(run({ startedAt: null }), NOW, TIMEOUT)).toBe('skip');
  });
});
