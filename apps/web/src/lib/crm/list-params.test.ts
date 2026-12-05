import { describe, it, expect } from 'vitest';
import { parseListParams, listHref, totalPages, outOfRangeRedirectPage } from './list-params.js';

const ACC = '00000000-0000-4000-8000-0000000000a1';

describe('parseListParams — malformed values are ignored, never an error (FR-CRM-06 AC1)', () => {
  it('defaults', () => {
    expect(parseListParams({})).toEqual({ page: 1 });
  });

  it.each(['-1', '0', 'abc', '1.5', '', '10001', ' ', '1e2'])('page=%j falls back to 1', (p) => {
    expect(parseListParams({ page: p }).page).toBe(1);
  });

  it('accepts a valid page', () => {
    expect(parseListParams({ page: '3' }).page).toBe(3);
  });

  it('stage outside the enum is dropped; valid stage kept', () => {
    expect(parseListParams({ stage: 'x' }).stage).toBeUndefined();
    expect(parseListParams({ stage: 'won' }).stage).toBe('won');
  });

  it('accountId must be a uuid', () => {
    expect(parseListParams({ accountId: 'nope' }).accountId).toBeUndefined();
    expect(parseListParams({ accountId: ACC }).accountId).toBe(ACC);
  });

  it('search is trimmed; blank or over 100 chars is dropped', () => {
    expect(parseListParams({ search: '  ada ' }).search).toBe('ada');
    expect(parseListParams({ search: '   ' }).search).toBeUndefined();
    expect(parseListParams({ search: 'x'.repeat(101) }).search).toBeUndefined();
  });

  it('repeated params take the first value', () => {
    expect(parseListParams({ page: ['2', '5'], stage: ['lead', 'won'] })).toEqual({ page: 2, stage: 'lead' });
  });
});

describe('listHref', () => {
  it('omits empty params and page 1', () => {
    expect(listHref('/app/t/crm/deals', { page: 1 })).toBe('/app/t/crm/deals');
  });

  it('serializes and URL-encodes, with overrides (and page reset by caller)', () => {
    expect(listHref('/p', { page: 2, stage: 'won', search: 'a b&c' }, { page: 3 }))
      .toBe('/p?page=3&stage=won&search=a+b%26c');
    expect(listHref('/p', { page: 2, stage: 'won' }, { stage: undefined, page: 1 })).toBe('/p');
  });
});

describe('totalPages', () => {
  it('is at least 1 and rounds up', () => {
    expect(totalPages(0, 25)).toBe(1);
    expect(totalPages(25, 25)).toBe(1);
    expect(totalPages(26, 25)).toBe(2);
  });
});

describe('outOfRangeRedirectPage (F1: ?page=50 beyond the last page)', () => {
  it('redirects to the last valid page when items are empty but total > 0', () => {
    expect(outOfRangeRedirectPage({ page: 50, pageSize: 25, total: 60, itemCount: 0 })).toBe(3);
  });

  it('does not redirect when the page has items', () => {
    expect(outOfRangeRedirectPage({ page: 3, pageSize: 25, total: 60, itemCount: 10 })).toBeNull();
  });

  it('does not redirect page 1 with total 0 (genuinely empty list)', () => {
    expect(outOfRangeRedirectPage({ page: 1, pageSize: 25, total: 0, itemCount: 0 })).toBeNull();
  });

  it('does not redirect page > 1 when total is 0 (nothing valid to go to; empty state)', () => {
    expect(outOfRangeRedirectPage({ page: 5, pageSize: 25, total: 0, itemCount: 0 })).toBeNull();
  });

  it('never targets the current page (no redirect loop)', () => {
    expect(outOfRangeRedirectPage({ page: 1, pageSize: 25, total: 5, itemCount: 0 })).toBeNull();
  });

  it('clamps exactly at the boundary', () => {
    expect(outOfRangeRedirectPage({ page: 3, pageSize: 25, total: 50, itemCount: 0 })).toBe(2);
  });
});
