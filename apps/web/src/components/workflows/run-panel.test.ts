import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunPanel } from './run-panel';

const mocks = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock('@tanstack/react-query', () => ({ useQuery: mocks.useQuery, useMutation: () => ({ mutate: () => {}, isPending: false }) }));
vi.mock('@/lib/trpc/client', () => ({ trpc: { workflow: {
  run: { mutationOptions: () => ({}) }, getRun: { queryOptions: () => ({}) }, listRuns: { queryOptions: () => ({}) },
} } }));

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal('React', React); });
afterEach(() => vi.unstubAllGlobals());

describe('Workflow run panel safe historical feedback', () => {
  it('uses translated failure labels even if cached run errors contain provider text', () => {
    mocks.useQuery.mockReturnValueOnce({ data: {
      status: 'failed', error: 'private@example.invalid secret-token',
      steps: [{ nodeId: 'ai', nodeType: 'ai', name: 'Classify', status: 'error', error: 'Bearer secret-token' }],
    } }).mockReturnValueOnce({ data: [] });
    const html = renderToStaticMarkup(React.createElement(RunPanel, {
      tenantSlug: 'hotel-a', workflowId: 'workflow-id', t: (key) => key,
    }));
    expect(html).toContain('runs.failure');
    expect(html).toContain('runs.step_failure');
    expect(html).toContain('runs.status.failed');
    expect(html).not.toContain('secret-token');
    expect(html).not.toContain('private@example.invalid');
  });
});
