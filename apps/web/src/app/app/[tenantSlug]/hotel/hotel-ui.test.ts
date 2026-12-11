import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import {
  saveGuestAction,
  saveRoomAction,
  saveReservationAction,
  submitReservationAction,
  setHotelSettingsAction,
  saveHotelQuoteAction,
} from './actions';
import GuestsPage from './guests/page';
import RoomsPage from './rooms/page';
import NewGuestPage from './guests/new/page';
import NewReservationPage from './reservations/new/page';
import GuestDetailPage from './guests/[id]/page';
import RoomDetailPage from './rooms/[id]/page';
import ReservationDetailPage from './reservations/[id]/page';
import SettingsPage from './settings/page';

const mocks = vi.hoisted(() => ({
  getHotelCaller: vi.fn(),
  settingsGet: vi.fn(),
  settingsSet: vi.fn(),
  guestsList: vi.fn(),
  guestsGet: vi.fn(),
  guestsOptions: vi.fn(),
  guestsCreate: vi.fn(),
  guestsUpdate: vi.fn(),
  roomsList: vi.fn(),
  roomsGet: vi.fn(),
  roomsOptions: vi.fn(),
  roomsCreate: vi.fn(),
  roomsUpdate: vi.fn(),
  reservationsList: vi.fn(),
  reservationsGet: vi.fn(),
  reservationsCreate: vi.fn(),
  reservationsUpdate: vi.fn(),
  quote: vi.fn(),
  contactsGet: vi.fn(),
  contactsOptions: vi.fn(),
  accountsGet: vi.fn(),
  accountsOptions: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('./data', () => ({ getHotelCaller: mocks.getHotelCaller }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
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
    quote: { title: 'Quote', manual: 'Manual', nightly: 'Nightly' },
    reservations: { configure_policy: 'reservations.configure_policy' },
  }),
}));

const id = '11111111-1111-4111-8111-111111111111';
const contactId = '22222222-2222-4222-8222-222222222222';
const roomId = '33333333-3333-4333-8333-333333333333';
const session = {
  actorId: 'actor-id',
  tenantId: 'tenant-id',
  tenantSlug: 'hotel-demo',
  permissions: ['crm.record.manage'],
};
const guest = { id, contactId, preferences: 'Late arrival' };
const room = { id: roomId, label: '101', roomType: 'Double', notes: 'Garden view' };
const reservation = {
  id,
  title: 'Spring stay',
  guestId: id,
  status: 'confirmed',
  companyAccountId: null,
  agencyAccountId: null,
  roomId,
  requestedRoomType: 'Double',
  checkIn: '2026-03-28',
  checkOut: '2026-03-30',
  preferences: 'Quiet room',
  quoteNotes: 'Quoted stay',
  notes: 'Arrival in the evening',
  pricingMode: 'nightly',
  currency: 'CHF',
  nightlyRateMinor: '10000',
  totalMinor: '20000',
};
const caller = {
  settings: { get: mocks.settingsGet, set: mocks.settingsSet },
  guests: {
    list: mocks.guestsList,
    get: mocks.guestsGet,
    options: mocks.guestsOptions,
    create: mocks.guestsCreate,
    update: mocks.guestsUpdate,
  },
  rooms: {
    list: mocks.roomsList,
    get: mocks.roomsGet,
    options: mocks.roomsOptions,
    create: mocks.roomsCreate,
    update: mocks.roomsUpdate,
  },
  reservations: {
    list: mocks.reservationsList,
    get: mocks.reservationsGet,
    create: mocks.reservationsCreate,
    update: mocks.reservationsUpdate,
    quote: mocks.quote,
  },
};
const crm = {
  contacts: { get: mocks.contactsGet, options: mocks.contactsOptions },
  accounts: { get: mocks.accountsGet, options: mocks.accountsOptions },
};
const params = () => Promise.resolve({ tenantSlug: 'hotel-demo' });
const detailParams = () => Promise.resolve({ tenantSlug: 'hotel-demo', id });

function form(): FormData {
  const data = new FormData();
  Object.entries({
    tenantSlug: 'hotel-demo',
    id: '',
    contactId,
    label: '101',
    roomType: 'Double',
    title: 'Spring stay',
    guestId: id,
    status: 'request',
    companyAccountId: '',
    agencyAccountId: '',
    roomId: '',
    requestedRoomType: 'Double',
    checkIn: '',
    checkOut: '',
    preferences: '',
    quoteNotes: '',
    notes: '',
    currency: 'CHF',
    pendingBlocksRoom: '',
  }).forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.getHotelCaller.mockResolvedValue({ session, caller, crm });
  mocks.settingsGet.mockResolvedValue({ pendingBlocksRoom: false, currency: 'CHF' });
  mocks.settingsSet.mockResolvedValue({ pendingBlocksRoom: false, currency: 'CHF' });
  mocks.guestsList.mockResolvedValue([]);
  mocks.guestsGet.mockResolvedValue(guest);
  mocks.guestsOptions.mockResolvedValue([{ id, contactName: 'Guest name' }]);
  mocks.guestsCreate.mockResolvedValue(guest);
  mocks.guestsUpdate.mockResolvedValue(guest);
  mocks.roomsList.mockResolvedValue([]);
  mocks.roomsGet.mockResolvedValue(room);
  mocks.roomsOptions.mockResolvedValue([{ id: roomId, label: '101', roomType: 'Double' }]);
  mocks.roomsCreate.mockResolvedValue(room);
  mocks.roomsUpdate.mockResolvedValue(room);
  mocks.reservationsList.mockResolvedValue([]);
  mocks.reservationsGet.mockResolvedValue(reservation);
  mocks.reservationsCreate.mockResolvedValue(reservation);
  mocks.reservationsUpdate.mockResolvedValue(reservation);
  mocks.quote.mockResolvedValue(reservation);
  mocks.contactsGet.mockResolvedValue({ id: contactId, name: 'Guest name' });
  mocks.contactsOptions.mockResolvedValue([{ id: contactId, name: 'Guest name' }]);
  mocks.accountsGet.mockResolvedValue({ id: contactId, name: 'Customer company' });
  mocks.accountsOptions.mockResolvedValue([{ id: contactId, name: 'Customer company' }]);
});
afterEach(() => vi.unstubAllGlobals());

describe('hotel SSR access and views', () => {
  it('requires manage permission before loading guest form options', async () => {
    mocks.getHotelCaller.mockRejectedValue(new Error('not-found'));
    await expect(
      NewGuestPage({ params: params(), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('not-found');
    expect(mocks.getHotelCaller).toHaveBeenCalledWith('hotel-demo', 'crm.record.manage');
    expect(mocks.contactsOptions).not.toHaveBeenCalled();
  });

  it.each([GuestDetailPage, RoomDetailPage])(
    'keeps guest and room detail read-only without management',
    async (Page) => {
      mocks.getHotelCaller.mockResolvedValue({
        session: { ...session, permissions: ['crm.record.view'] },
        caller,
        crm,
      });
      const html = renderToStaticMarkup(
        await Page({ params: detailParams(), searchParams: Promise.resolve({}) }),
      );
      expect(html).not.toContain('<form');
      expect(mocks.contactsOptions).not.toHaveBeenCalled();
    },
  );

  it('keeps reservation civil dates unchanged across the daylight-saving transition', async () => {
    mocks.getHotelCaller.mockResolvedValue({
      session: { ...session, permissions: ['crm.record.view'] },
      caller,
      crm,
    });
    const html = renderToStaticMarkup(
      await ReservationDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('2026-03-28');
    expect(html).toContain('2026-03-30');
    expect(html).toContain('CHF 200.00');
    expect(html).not.toContain('2026-03-27');
    expect(html).not.toContain('<form');
  });

  it('requires an explicit pending-room policy in new hotel settings', async () => {
    mocks.settingsGet.mockResolvedValue(null);
    const html = renderToStaticMarkup(
      await SettingsPage({ params: params(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('name="pendingBlocksRoom"');
    expect(html).toContain('value="" selected=""');
    expect(html).not.toContain('type="checkbox"');
  });

  it('disables room assignment until the hotel policy is configured', async () => {
    mocks.settingsGet.mockResolvedValue(null);
    const html = renderToStaticMarkup(
      await NewReservationPage({ params: params(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('name="roomId" disabled=""');
    expect(html).toContain('reservations.configure_policy');
    expect(html).toContain('type="date"');
    expect(html).not.toContain('datetime-local');
  });

  it('does not offer a quote form until a hotel currency is configured', async () => {
    mocks.settingsGet.mockResolvedValue({ pendingBlocksRoom: false, currency: null });
    const html = renderToStaticMarkup(
      await ReservationDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('quote.currency_required');
    expect(html).not.toContain('name="pricingMode"');
  });

  it('rejects repeated search input before loading hotel records', async () => {
    await expect(
      GuestsPage({ params: params(), searchParams: Promise.resolve({ q: ['a', 'b'] }) }),
    ).rejects.toThrow('not-found');
    expect(mocks.guestsList).not.toHaveBeenCalled();
  });

  it('paginates room results and preserves search', async () => {
    mocks.roomsList.mockResolvedValue(
      Array.from({ length: 21 }, (_, index) => ({
        ...room,
        id: `room-${index}`,
        label: `Room ${index}`,
      })),
    );
    const html = renderToStaticMarkup(
      await RoomsPage({
        params: params(),
        searchParams: Promise.resolve({ q: 'Double', page: '1' }),
      }),
    );
    expect(mocks.roomsList).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo',
      query: 'Double',
      limit: 21,
      offset: 20,
    });
    expect(html).toContain('Room 19');
    expect(html).not.toContain('Room 20');
    expect(html).toContain('q=Double&amp;page=2');
  });

  it('hides hotel forms when the hotel module is unavailable', async () => {
    mocks.settingsGet.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(
      NewGuestPage({ params: params(), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('not-found');
    expect(mocks.contactsOptions).not.toHaveBeenCalled();
  });
});

describe('hotel server action contracts', () => {
  it('checks tenant authorization before hotel mutations', async () => {
    mocks.getHotelCaller.mockRejectedValue(new Error('redirect:/login'));
    await expect(saveReservationAction(form())).rejects.toThrow('redirect:/login');
    expect(mocks.reservationsCreate).not.toHaveBeenCalled();
  });

  it('creates guest preferences on an existing CRM contact', async () => {
    const data = form();
    data.set('preferences', 'Late arrival');
    await expect(saveGuestAction(data)).rejects.toThrow(
      `redirect:/app/hotel-demo/hotel/guests/${id}`,
    );
    expect(mocks.guestsCreate).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo',
      contactId,
      preferences: 'Late arrival',
    });
  });

  it('creates a room with its label and type', async () => {
    await expect(saveRoomAction(form())).rejects.toThrow(
      `redirect:/app/hotel-demo/hotel/rooms/${roomId}`,
    );
    expect(mocks.roomsCreate).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo',
      label: '101',
      roomType: 'Double',
      notes: null,
    });
  });

  it('preserves civil arrival/departure dates when creating a reservation', async () => {
    const data = form();
    data.set('status', 'pending');
    data.set('checkIn', '2026-03-28');
    data.set('checkOut', '2026-03-30');
    await expect(saveReservationAction(data)).rejects.toThrow(
      `redirect:/app/hotel-demo/hotel/reservations/${id}`,
    );
    expect(mocks.reservationsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ checkIn: '2026-03-28', checkOut: '2026-03-30', status: 'pending' }),
    );
  });

  it('allows requests with both civil dates left empty', async () => {
    await expect(saveReservationAction(form())).rejects.toThrow(
      `redirect:/app/hotel-demo/hotel/reservations/${id}`,
    );
    expect(mocks.reservationsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ checkIn: null, checkOut: null, status: 'request' }),
    );
  });

  it('rejects invalid civil dates before mutation', async () => {
    const data = form();
    data.set('checkIn', '2026-02-30');
    await expect(saveReservationAction(data)).rejects.toThrow(
      'redirect:/app/hotel-demo/hotel/reservations/new?error=invalid',
    );
    expect(mocks.reservationsCreate).not.toHaveBeenCalled();
  });

  it('does not silently choose a hotel pending-room policy', async () => {
    await expect(setHotelSettingsAction(form())).rejects.toThrow(
      'redirect:/app/hotel-demo/hotel/settings?error=invalid',
    );
    expect(mocks.settingsSet).not.toHaveBeenCalled();
  });

  it('stores an explicit policy and optional normalized currency', async () => {
    const data = form();
    data.set('pendingBlocksRoom', 'no');
    data.set('currency', 'chf');
    await expect(setHotelSettingsAction(data)).rejects.toThrow(
      'redirect:/app/hotel-demo/hotel/settings',
    );
    expect(mocks.settingsSet).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo',
      pendingBlocksRoom: false,
      currency: 'CHF',
    });
  });

  it('passes an exact manual quote and expected currency without adding a nightly rate', async () => {
    const data = form();
    data.set('id', id);
    data.set('pricingMode', 'manual');
    data.set('manualAmount', '999999999999999999,99');
    await expect(saveHotelQuoteAction(data)).rejects.toThrow(
      `redirect:/app/hotel-demo/hotel/reservations/${id}`,
    );
    expect(mocks.quote).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo',
      id,
      pricingMode: 'manual',
      expectedCurrency: 'CHF',
      manualTotalMinor: '99999999999999999999',
    });
  });

  it('passes a nightly rate without calculating nights using local clock time', async () => {
    const data = form();
    data.set('id', id);
    data.set('pricingMode', 'nightly');
    data.set('nightlyRate', '100,00');
    await expect(saveHotelQuoteAction(data)).rejects.toThrow(
      `redirect:/app/hotel-demo/hotel/reservations/${id}`,
    );
    expect(mocks.quote).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo',
      id,
      pricingMode: 'nightly',
      expectedCurrency: 'CHF',
      nightlyRateMinor: '10000',
    });
  });

  it('maps room conflicts to a safe form error', async () => {
    mocks.reservationsCreate.mockRejectedValue(
      new TRPCError({ code: 'CONFLICT', message: 'sensitive room details' }),
    );
    await expect(saveReservationAction(form())).rejects.toThrow(
      'redirect:/app/hotel-demo/hotel/reservations/new?error=conflict',
    );
  });

  it('returns a room conflict inline so the reservation form can keep the entered values', async () => {
    mocks.reservationsCreate.mockRejectedValue(
      new TRPCError({ code: 'CONFLICT', message: 'sensitive room details' }),
    );
    await expect(submitReservationAction(form())).resolves.toEqual({
      path: '/app/hotel-demo/hotel/reservations/new',
      error: 'conflict',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
