'use client';

import { useEffect, useState } from 'react';

/** Display an unambiguous UTC fallback until the browser's time zone is available. */
export function DateTimeValue({ value }: { value: string }) {
  const [display, setDisplay] = useState(
    `${value
      .replace('T', ' ')
      .replace(/\.\d+Z$/, ' UTC')
      .replace(/Z$/, ' UTC')}`,
  );
  useEffect(() => {
    setDisplay(
      new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      }).format(new Date(value)),
    );
  }, [value]);
  return <time dateTime={value}>{display}</time>;
}

/** Serialize local wall time as an ISO instant before the server action receives it. */
export function DueDateField({
  value,
  label,
  timeZoneLabel,
  name = 'dueAt',
}: {
  value: string | null;
  label: string;
  timeZoneLabel: string;
  name?: string;
}) {
  const [local, setLocal] = useState('');
  const [iso, setIso] = useState(value ?? '');
  const [timeZone, setTimeZone] = useState<string | null>(null);
  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setIso(value ?? '');
    if (!value) {
      setLocal('');
      return;
    }
    const date = new Date(value);
    const pad = (part: number) => String(part).padStart(2, '0');
    setLocal(
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`,
    );
  }, [value]);

  return (
    <div>
      <label htmlFor={`crm-date-${name}`} className="block text-small font-medium mb-1">
        {label}
      </label>
      <input
        id={`crm-date-${name}`}
        type="datetime-local"
        value={local}
        disabled={timeZone === null}
        aria-describedby={`crm-time-zone-${name}`}
        onChange={(event) => {
          const next = event.target.value;
          setLocal(next);
          setIso(next ? new Date(next).toISOString() : '');
        }}
        className="w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50"
      />
      <input type="hidden" name={name} value={iso} />
      <p id={`crm-time-zone-${name}`} className="text-small text-hub-slate-600 mt-1">
        {timeZoneLabel} {timeZone ?? 'UTC'}
      </p>
    </div>
  );
}
