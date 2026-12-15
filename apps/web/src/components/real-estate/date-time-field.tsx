'use client';

import { useEffect, useState } from 'react';

/** A browser-local wall time submitted as an ISO instant with an explicit zone hint. */
export function VisitDateTimeField({ value, label, timeZoneLabel }: {
  value: string | null;
  label: string;
  timeZoneLabel: string;
}) {
  const [local, setLocal] = useState('');
  const [iso, setIso] = useState(value ?? '');
  const [timeZone, setTimeZone] = useState<string | null>(null);
  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (!value) return;
    const date = new Date(value);
    const pad = (part: number) => String(part).padStart(2, '0');
    setLocal(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`);
  }, [value]);
  return (
    <div>
      <label htmlFor="real-estate-visit-start" className="mb-1 block text-small font-medium">{label}</label>
      <input id="real-estate-visit-start" type="datetime-local" required value={local} disabled={timeZone === null}
        aria-describedby="real-estate-time-zone"
        onChange={(event) => {
          const next = event.target.value;
          setLocal(next);
          setIso(next ? new Date(next).toISOString() : '');
        }}
        className="w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2" />
      <input type="hidden" name="startsAt" value={iso} />
      <p id="real-estate-time-zone" className="mt-1 text-small text-hub-slate-600">{timeZoneLabel} {timeZone ?? 'UTC'}</p>
    </div>
  );
}
