'use client';

import { useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { msg } from '@/lib/i18n-client';
import { trpc } from '@/lib/trpc/client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { HotelError } from './error';
import type { HotelOptions, HotelReservation } from './types';

const inputClass =
  'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

interface ReservationFormProps {
  tenantSlug: string;
  record?: HotelReservation;
  options: HotelOptions;
  hasPolicy: boolean;
  action: (formData: FormData) => Promise<void>;
  submitAction: (formData: FormData) => Promise<{ path: string; error?: string }>;
  messages: Record<string, unknown>;
}

export function ReservationForm(props: ReservationFormProps) {
  return <TrpcProvider><ReservationFields {...props} /></TrpcProvider>;
}

function ReservationFields({
  tenantSlug,
  record,
  options,
  hasPolicy,
  action,
  submitAction,
  messages,
}: ReservationFormProps) {
  const t = (key: string) => msg(messages, key);
  const router = useRouter();
  const [checkIn, setCheckIn] = useState(record?.checkIn ?? '');
  const [checkOut, setCheckOut] = useState(record?.checkOut ?? '');
  const [status, setStatus] = useState<string>(record?.status ?? '');
  const [roomId, setRoomId] = useState(record?.roomId ?? '');
  const [error, setError] = useState<string>();
  const [saving, startSaving] = useTransition();
  const canCheck = hasPolicy && checkIn !== '' && checkOut > checkIn;
  const availability = useQuery(trpc.hotelCrm.rooms.availabilityForStay.queryOptions({
    tenantSlug, checkIn, checkOut, ...(record ? { excludeId: record.id } : {}),
  }, { enabled: canCheck, retry: false, refetchOnWindowFocus: false }));
  const checked = canCheck ? availability.data : undefined;
  const blocked = new Set(checked?.blockedRoomIds);
  const blocksRoom = status === 'confirmed' || (status === 'pending' && checked?.pendingBlocksRoom);
  const selectedUnavailable = !!blocksRoom && blocked.has(roomId);
  const availabilityMessage = !canCheck ? 'availability.choose_dates'
    : availability.isFetching ? 'availability.loading'
    : availability.isError || !checked ? 'availability.failed'
    : selectedUnavailable ? 'availability.choose_another'
    : options.rooms.some((room) => !blocked.has(room.id)) ? 'availability.checked'
    : 'availability.no_rooms';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || selectedUnavailable) return;
    const values = new FormData(event.currentTarget);
    setError(undefined);
    startSaving(async () => {
      try {
        const result = await submitAction(values);
        if (result.error) {
          setError(result.error);
          if (result.error === 'conflict' && canCheck) void availability.refetch();
        } else if (record) {
          router.refresh();
        } else {
          router.push(result.path);
        }
      } catch {
        setError('save_failed');
      }
    });
  }

  return (
    <form action={action} onSubmit={submit} className="space-y-4 max-w-3xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="hotel-title" className="block text-small font-medium mb-1">
          {t('reservations.name')}
        </label>
        <input
          id="hotel-title"
          name="title"
          required
          maxLength={255}
          defaultValue={record?.title ?? ''}
          className={inputClass}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hotel-guest" className="block text-small font-medium mb-1">
            {t('reservations.guest')}
          </label>
          <select
            id="hotel-guest"
            name="guestId"
            required
            defaultValue={record?.guestId ?? ''}
            className={inputClass}
          >
            <option value="">{t('choose_guest')}</option>
            {options.guests.map((guest) => (
              <option key={guest.id} value={guest.id}>
                {guest.contactName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="hotel-status" className="block text-small font-medium mb-1">
            {t('reservations.status')}
          </label>
          <select
            id="hotel-status"
            name="status"
            required
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className={inputClass}
          >
            <option value="">{t('choose_status')}</option>
            {(['request', 'pending', 'confirmed', 'cancelled'] as const).map((status) => (
              <option key={status} value={status}>
                {t(`status.${status}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-small text-hub-slate-600">{t('reservations.date_help')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hotel-check-in" className="block text-small font-medium mb-1">
            {t('reservations.check_in')}
          </label>
          <input
            id="hotel-check-in"
            name="checkIn"
            type="date"
            value={checkIn}
            onChange={(event) => setCheckIn(event.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="hotel-check-out" className="block text-small font-medium mb-1">
            {t('reservations.check_out')}
          </label>
          <input
            id="hotel-check-out"
            name="checkOut"
            type="date"
            value={checkOut}
            onChange={(event) => setCheckOut(event.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      {record?.pricingMode === 'nightly' && (
        <p className="text-small text-hub-slate-600">{t('reservations.nightly_dates_help')}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hotel-requested-type" className="block text-small font-medium mb-1">
            {t('reservations.requested_type')}
          </label>
          <input
            id="hotel-requested-type"
            name="requestedRoomType"
            maxLength={255}
            defaultValue={record?.requestedRoomType ?? ''}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="hotel-room" className="block text-small font-medium mb-1">
            {t('reservations.room')}
          </label>
          <select
            id="hotel-room"
            name="roomId"
            disabled={!hasPolicy}
            value={roomId}
            onChange={(event) => setRoomId(event.target.value)}
            aria-describedby={hasPolicy ? 'hotel-room-availability' : undefined}
            className={inputClass}
          >
            <option value="">{t('no_room')}</option>
            {options.rooms.map((room) => (
              <option key={room.id} value={room.id} disabled={!!blocksRoom && blocked.has(room.id) && room.id !== roomId}>
                {room.label} · {room.roomType}
                {checked && ` · ${t(blocked.has(room.id) ? 'availability.occupied' : 'availability.available')}`}
              </option>
            ))}
          </select>
          {hasPolicy && (
            <p id="hotel-room-availability" role="status" className="text-small text-hub-slate-600 mt-2">
              {t(availabilityMessage)}
            </p>
          )}
          {!hasPolicy && (
            <>
              <input type="hidden" name="roomId" value={record?.roomId ?? ''} />
              <Link
                href={`/app/${tenantSlug}/hotel/settings`}
                className="inline-block text-small text-primary mt-2"
              >
                {t('reservations.configure_policy')}
              </Link>
            </>
          )}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['companyAccountId', 'agencyAccountId'] as const).map((field) => (
          <div key={field}>
            <label htmlFor={`hotel-${field}`} className="block text-small font-medium mb-1">
              {t(field === 'companyAccountId' ? 'reservations.company' : 'reservations.agency')}
            </label>
            <select
              id={`hotel-${field}`}
              name={field}
              defaultValue={record?.[field] ?? ''}
              className={inputClass}
            >
              <option value="">{t('no_account')}</option>
              {options.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {(['preferences', 'quoteNotes', 'notes'] as const).map((field) => (
        <div key={field}>
          <label htmlFor={`hotel-${field}`} className="block text-small font-medium mb-1">
            {t(field === 'quoteNotes' ? 'reservations.quote_notes' : field)}
          </label>
          <textarea
            id={`hotel-${field}`}
            name={field}
            rows={4}
            maxLength={10_000}
            defaultValue={record?.[field] ?? ''}
            className={inputClass}
          />
        </div>
      ))}
      <HotelError error={error} t={t} />
      <div className="flex gap-4 items-center">
        <button type="submit" disabled={saving || selectedUnavailable} className="rounded-md bg-primary px-4 py-2 text-white font-semibold disabled:opacity-50">
          {t(saving ? 'availability.saving' : 'save')}
        </button>
        <Link href={`/app/${tenantSlug}/hotel/reservations`} className="text-primary text-small">
          {t('cancel')}
        </Link>
      </div>
    </form>
  );
}
