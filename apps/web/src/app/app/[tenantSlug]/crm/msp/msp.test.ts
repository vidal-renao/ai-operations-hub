import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import { amountToMinor, formatMspMoney, minorToAmount } from './money-input';
import {
  saveContractAction,
  saveQuoteAction,
  saveQuotePricingAction,
  setQuoteStatusAction,
  setMspCurrencyAction,
} from './actions';
import NewContractPage from './contracts/new/page';
import ContractDetailPage from './contracts/[id]/page';
import ContractsPage from './contracts/page';
import NewQuotePage from './quotes/new/page';
import QuoteDetailPage from './quotes/[id]/page';
import SettingsPage from './settings/page';

const mocks = vi.hoisted(() => ({
  getMspCaller: vi.fn(),
  settingsGet: vi.fn(),
  setCurrency: vi.fn(),
  contractList: vi.fn(),
  contractGet: vi.fn(),
  contractCreate: vi.fn(),
  contractUpdate: vi.fn(),
  quoteList: vi.fn(),
  quoteGet: vi.fn(),
  quoteCreate: vi.fn(),
  quoteUpdate: vi.fn(),
  setPricing: vi.fn(),
  setStatus: vi.fn(),
  accountOptions: vi.fn(),
  accountGet: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('./data', () => ({ getMspCaller: mocks.getMspCaller }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error('not-found');
  },
}));
vi.mock('@/lib/i18n', () => ({
  getTranslations: async () => (key: string) => key,
  getMessages: async () => ({
    pricing: { title: 'Pricing', mode: 'Method', manual: 'Manual total', lines: 'Lines' },
  }),
}));

const id = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
const session = {
  actorId: 'actor-id',
  tenantId: 'tenant-id',
  tenantSlug: 'it-demo',
  permissions: ['crm.record.manage'],
};
const contract = {
  id,
  accountId,
  title: 'Support contract',
  notes: null,
  startsAt: null,
  renewsAt: '2027-01-01T09:00:00.000Z',
  slaMode: 'business_hours',
  responseLowMinutes: null,
  responseMediumMinutes: 60,
  responseHighMinutes: 30,
  responseCriticalMinutes: 15,
};
const quote = {
  id,
  accountId,
  title: 'Support quote',
  notes: 'Recorded notes',
  currency: 'CHF',
  status: 'draft',
  pricingMode: 'manual',
  totalMinor: '1234',
  lines: [],
};
const caller = {
  settings: { get: mocks.settingsGet, setCurrency: mocks.setCurrency },
  contracts: {
    list: mocks.contractList,
    get: mocks.contractGet,
    create: mocks.contractCreate,
    update: mocks.contractUpdate,
  },
  quotes: {
    list: mocks.quoteList,
    get: mocks.quoteGet,
    create: mocks.quoteCreate,
    update: mocks.quoteUpdate,
    setPricing: mocks.setPricing,
    setStatus: mocks.setStatus,
  },
};
const crm = { accounts: { options: mocks.accountOptions, get: mocks.accountGet } };
const params = () => Promise.resolve({ tenantSlug: 'it-demo' });
const detailParams = () => Promise.resolve({ tenantSlug: 'it-demo', id });

function form(): FormData {
  const data = new FormData();
  Object.entries({
    tenantSlug: 'it-demo',
    id: '',
    accountId,
    title: 'Support',
    notes: '',
    currency: 'CHF',
    pricingMode: 'manual',
    manualAmount: '12,34',
    startsAt: '',
    renewsAt: '',
    slaMode: 'record_only',
    responseLowMinutes: '',
    responseMediumMinutes: '',
    responseHighMinutes: '',
    responseCriticalMinutes: '',
  }).forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.getMspCaller.mockResolvedValue({ session, caller, crm });
  mocks.settingsGet.mockResolvedValue({ currency: 'CHF' });
  mocks.setCurrency.mockResolvedValue({ currency: 'CHF' });
  mocks.contractList.mockResolvedValue([]);
  mocks.contractGet.mockResolvedValue(contract);
  mocks.contractCreate.mockResolvedValue(contract);
  mocks.contractUpdate.mockResolvedValue(contract);
  mocks.quoteList.mockResolvedValue([]);
  mocks.quoteGet.mockResolvedValue(quote);
  mocks.quoteCreate.mockResolvedValue(quote);
  mocks.quoteUpdate.mockResolvedValue(quote);
  mocks.setPricing.mockResolvedValue(quote);
  mocks.setStatus.mockResolvedValue(quote);
  mocks.accountOptions.mockResolvedValue([{ id: accountId, name: 'Customer' }]);
  mocks.accountGet.mockResolvedValue({ id: accountId, name: 'Customer' });
});
afterEach(() => vi.unstubAllGlobals());

describe('MSP exact monetary input and display', () => {
  it('converts the largest supported CHF total without losing integer precision', () => {
    expect(amountToMinor('999999999999999999.99', 'CHF')).toBe('99999999999999999999');
    expect(formatMspMoney('99999999999999999999', 'CHF')).toBe('CHF 999999999999999999.99');
  });

  it.each([
    ['12,34', 'CHF', '1234'],
    ['12.34', 'CHF', '1234'],
    ['123', 'JPY', '123'],
    ['1.234', 'KWD', '1234'],
  ])('converts decimal input %s in %s exactly', (value, currency, expected) =>
    expect(amountToMinor(value, currency)).toBe(expected),
  );

  it('renders minor units with the currency scale', () => {
    expect(minorToAmount('5', 'CHF')).toBe('0.05');
    expect(minorToAmount('5', 'JPY')).toBe('5');
  });

  it.each(['1e2', '-1', '1,234.56', '1.001', '9'.repeat(30)])(
    'rejects invalid or excessive precision %s',
    (value) => {
      expect(() => amountToMinor(value, 'CHF')).toThrow(RangeError);
    },
  );
});

describe('MSP page access and display', () => {
  it('requires management before loading a new contract form', async () => {
    mocks.getMspCaller.mockRejectedValue(new Error('not-found'));
    await expect(
      NewContractPage({ params: params(), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('not-found');
    expect(mocks.getMspCaller).toHaveBeenCalledWith('it-demo', 'crm.record.manage');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
  });

  it('shows read-only contract targets without edit forms or measured SLA metrics', async () => {
    mocks.getMspCaller.mockResolvedValue({
      session: { ...session, permissions: ['crm.record.view'] },
      caller,
      crm,
    });
    const html = renderToStaticMarkup(
      await ContractDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('Support contract');
    expect(html).toContain('msp.sla.business_hours');
    expect(html).toContain('15');
    expect(html).not.toContain('<form');
    expect(html).not.toContain('breach');
  });

  it('requires a configured currency before rendering a quote creation form', async () => {
    mocks.settingsGet.mockResolvedValue(null);
    const html = renderToStaticMarkup(
      await NewQuotePage({ params: params(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('msp.currency_required');
    expect(html).toContain('/crm/msp/settings');
    expect(html).not.toContain('<form');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
  });

  it('allows a manager to edit an accepted quote while displaying its recorded status', async () => {
    mocks.quoteGet.mockResolvedValue({ ...quote, status: 'accepted' });
    const html = renderToStaticMarkup(
      await QuoteDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('msp.status.accepted');
    expect(html).toContain('name="manualAmount"');
    expect(html).toContain('name="title"');
    expect(html).not.toContain('name="status"');
  });

  it('does not expose quote mutation forms to a read-only user', async () => {
    mocks.getMspCaller.mockResolvedValue({
      session: { ...session, permissions: ['crm.record.view'] },
      caller,
      crm,
    });
    const html = renderToStaticMarkup(
      await QuoteDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('CHF 12.34');
    expect(html).toContain('Recorded notes');
    expect(html).not.toContain('<form');
  });

  it('keeps currency settings read-only without manage permission', async () => {
    mocks.getMspCaller.mockResolvedValue({
      session: { ...session, permissions: ['crm.record.view'] },
      caller,
      crm,
    });
    const html = renderToStaticMarkup(
      await SettingsPage({ params: params(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('CHF');
    expect(html).not.toContain('<form');
  });

  it('rejects repeated pagination before loading contract records', async () => {
    await expect(
      ContractsPage({ params: params(), searchParams: Promise.resolve({ page: ['1', '2'] }) }),
    ).rejects.toThrow('not-found');
    expect(mocks.contractList).not.toHaveBeenCalled();
  });

  it('hides the new contract form when IT/MSP is unavailable', async () => {
    mocks.settingsGet.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(
      NewContractPage({ params: params(), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('not-found');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
  });
});

describe('MSP server action contracts', () => {
  it('checks management and tenant authorization before quote mutations', async () => {
    mocks.getMspCaller.mockRejectedValue(new Error('redirect:/login'));
    await expect(saveQuoteAction(form())).rejects.toThrow('redirect:/login');
    expect(mocks.getMspCaller).toHaveBeenCalledWith('it-demo', 'crm.record.manage');
    expect(mocks.quoteCreate).not.toHaveBeenCalled();
  });

  it('passes recorded SLA mode and optional target values to contract creation', async () => {
    const data = form();
    data.set('responseCriticalMinutes', '15');
    data.set('renewsAt', '2027-01-01T09:00:00.000Z');
    await expect(saveContractAction(data)).rejects.toThrow(
      `redirect:/app/it-demo/crm/msp/contracts/${id}`,
    );
    expect(mocks.contractCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId,
        slaMode: 'record_only',
        responseCriticalMinutes: 15,
        responseLowMinutes: null,
        startsAt: null,
        renewsAt: '2027-01-01T09:00:00.000Z',
      }),
    );
  });

  it('creates a manual quote with exact minor units and the expected displayed currency', async () => {
    await expect(saveQuoteAction(form())).rejects.toThrow(
      `redirect:/app/it-demo/crm/msp/quotes/${id}`,
    );
    expect(mocks.quoteCreate).toHaveBeenCalledWith({
      tenantSlug: 'it-demo',
      accountId,
      title: 'Support',
      notes: null,
      pricingMode: 'manual',
      manualTotalMinor: '1234',
      lines: [],
      expectedCurrency: 'CHF',
    });
  });

  it('converts quote line input while preserving decimal quantity', async () => {
    const data = form();
    data.set('pricingMode', 'lines');
    data.append('description', 'Service');
    data.append('quantity', '1,5');
    data.append('unitPrice', '10,00');
    await expect(saveQuoteAction(data)).rejects.toThrow(
      `redirect:/app/it-demo/crm/msp/quotes/${id}`,
    );
    expect(mocks.quoteCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        pricingMode: 'lines',
        lines: [{ description: 'Service', quantity: '1.5', unitPriceMinor: '1000' }],
      }),
    );
    expect(mocks.quoteCreate.mock.calls[0]![0]).not.toHaveProperty('manualTotalMinor');
  });

  it('uses the quote snapshot currency when editing prices after company currency changes', async () => {
    mocks.settingsGet.mockResolvedValue({ currency: 'JPY' });
    const data = form();
    data.set('id', id);
    await expect(saveQuotePricingAction(data)).rejects.toThrow(
      `redirect:/app/it-demo/crm/msp/quotes/${id}`,
    );
    expect(mocks.setPricing).toHaveBeenCalledWith({
      tenantSlug: 'it-demo',
      id,
      pricingMode: 'manual',
      manualTotalMinor: '1234',
      lines: [],
    });
    expect(mocks.settingsGet).not.toHaveBeenCalled();
  });

  it('maps stale currency or pricing validation errors to a safe form error', async () => {
    mocks.quoteCreate.mockRejectedValue(
      new TRPCError({ code: 'BAD_REQUEST', message: 'Company currency changed' }),
    );
    await expect(saveQuoteAction(form())).rejects.toThrow(
      'redirect:/app/it-demo/crm/msp/quotes/new?error=invalid',
    );
  });

  it('rejects incomplete line arrays before creating a quote', async () => {
    const data = form();
    data.set('pricingMode', 'lines');
    data.append('description', 'Service');
    await expect(saveQuoteAction(data)).rejects.toThrow(
      'redirect:/app/it-demo/crm/msp/quotes/new?error=invalid',
    );
    expect(mocks.quoteCreate).not.toHaveBeenCalled();
  });

  it('passes explicit status transitions to the API', async () => {
    const data = form();
    data.set('id', id);
    data.set('status', 'accepted');
    await expect(setQuoteStatusAction(data)).rejects.toThrow(
      `redirect:/app/it-demo/crm/msp/quotes/${id}`,
    );
    expect(mocks.setStatus).toHaveBeenCalledWith({ tenantSlug: 'it-demo', id, status: 'accepted' });
  });

  it('normalizes currency codes and leaves API validation authoritative', async () => {
    const data = form();
    data.set('currency', 'chf');
    await expect(setMspCurrencyAction(data)).rejects.toThrow(
      'redirect:/app/it-demo/crm/msp/settings',
    );
    expect(mocks.setCurrency).toHaveBeenCalledWith({ tenantSlug: 'it-demo', currency: 'CHF' });
  });
});
