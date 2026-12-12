'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { msg } from '@/lib/i18n-client';
import type { CrmFormErrors } from '@/lib/crm/form-errors';
import { withEmptyOption } from '@/lib/crm/form-payload';

type Messages = Record<string, unknown>;

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';
const CONTROL = `w-full rounded-md border px-3 py-2 text-body text-ink bg-white ${FOCUS}`;
const LABEL = 'block text-small font-medium text-hub-slate-600 mb-1';

interface FieldBase {
  id: string;
  label: string;
  required?: boolean | undefined;
  /** Already-localized error text for this field. */
  error?: string | undefined;
  hint?: string | undefined;
}

function describedBy(id: string, error: string | undefined, hint: string | undefined): string | undefined {
  const ids = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function borderFor(error: string | undefined): string {
  return error ? 'border-red-600' : 'border-hub-slate-300';
}

function Wrapper({ id, label, required, error, hint, children }: FieldBase & { children: React.ReactNode }): React.ReactElement {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}{required && <span aria-hidden="true"> *</span>}
      </label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-small text-hub-slate-600 mt-1">{hint}</p>}
      {/* Text + icon-free message: the error is never conveyed by colour alone. */}
      {error && <p id={`${id}-error`} className="text-small text-red-700 mt-1">{error}</p>}
    </div>
  );
}

interface TextFieldProps extends FieldBase {
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'email' | 'url' | 'tel' | 'date';
  maxLength?: number;
  autoComplete?: string;
  inputMode?: 'text' | 'decimal' | 'numeric';
}

export function TextField({ id, label, required, error, hint, value, onChange, type = 'text', maxLength, autoComplete, inputMode }: TextFieldProps): React.ReactElement {
  return (
    <Wrapper id={id} label={label} required={required} error={error} hint={hint}>
      <input
        id={id} name={id} type={type} value={value} maxLength={maxLength} autoComplete={autoComplete} inputMode={inputMode}
        required={required} aria-required={required ? true : undefined}
        aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)}
        onChange={(e) => onChange(e.target.value)}
        className={`${CONTROL} ${borderFor(error)}`}
      />
    </Wrapper>
  );
}

export function TextAreaField({ id, label, required, error, hint, value, onChange, maxLength }: FieldBase & { value: string; onChange: (v: string) => void; maxLength?: number }): React.ReactElement {
  return (
    <Wrapper id={id} label={label} required={required} error={error} hint={hint}>
      <textarea
        id={id} name={id} rows={5} value={value} maxLength={maxLength}
        aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)}
        onChange={(e) => onChange(e.target.value)}
        className={`${CONTROL} ${borderFor(error)} resize-y`}
      />
    </Wrapper>
  );
}

export interface Option { value: string; label: string }

export function SelectField({ id, label, required, error, hint, value, onChange, options, emptyLabel }: FieldBase & {
  value: string; onChange: (v: string) => void; options: readonly Option[]; emptyLabel?: string | undefined;
}): React.ReactElement {
  return (
    <Wrapper id={id} label={label} required={required} error={error} hint={hint}>
      <select
        id={id} name={id} value={value}
        required={required} aria-required={required ? true : undefined}
        aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)}
        onChange={(e) => onChange(e.target.value)}
        className={`${CONTROL} ${borderFor(error)}`}
      >
        {withEmptyOption(options, emptyLabel).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Wrapper>
  );
}

/** Error state + a token that changes on every new error set, so the shell can move focus. */
export function useCrmErrors(): {
  errors: CrmFormErrors; token: number; setErrors: (e: CrmFormErrors) => void; clear: () => void;
} {
  const [state, set] = useState<{ errors: CrmFormErrors; token: number }>({ errors: { fields: {} }, token: 0 });
  return {
    errors: state.errors,
    token: state.token,
    setErrors: (errors) => set((s) => ({ errors, token: s.token + 1 })),
    clear: () => set((s) => ({ errors: { fields: {} }, token: s.token })),
  };
}

/** Localized text for a field error key (or undefined). */
export function fieldError(messages: Messages, errors: CrmFormErrors, field: string): string | undefined {
  const key = errors.fields[field];
  return key ? msg(messages, `errors.${key}`) : undefined;
}

interface ShellProps {
  messages: Messages;
  errors: CrmFormErrors;
  /** Changes whenever a new error set arrives; drives focus management. */
  errorToken: number;
  pending: boolean;
  saved: boolean;
  submitLabel: string;
  onSubmit: () => void;
  /** Cancel is a plain link (list when creating, detail when editing), not history navigation. */
  cancelHref: string;
  children: React.ReactNode;
}

/** Form chrome: error summary (role=alert), saved status (role=status), submit/cancel. */
export function CrmFormShell({ messages, errors, errorToken, pending, saved, submitLabel, onSubmit, cancelHref, children }: ShellProps): React.ReactElement {
  const ref = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const hasErrors = Object.keys(errors.fields).length > 0 || errors.form !== undefined;

  useEffect(() => {
    if (errorToken === 0 || !hasErrors) return;
    const firstInvalid = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (firstInvalid ?? alertRef.current)?.focus();
  }, [errorToken, hasErrors]);

  return (
    <form
      ref={ref} noValidate className="space-y-4" aria-busy={pending}
      onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
    >
      <div ref={alertRef} tabIndex={-1} role="alert" className="focus-visible:outline-none">
        {hasErrors && (
          <p className="text-small text-red-700 bg-red-50 rounded-md px-3 py-2">
            {errors.form ? msg(messages, `errors.form_${errors.form}`) : msg(messages, 'errors.summary')}
          </p>
        )}
      </div>
      <div role="status">
        {saved && !hasErrors && <p className="text-small text-green-800">{msg(messages, 'common.saved')}</p>}
      </div>
      <p className="text-small text-hub-slate-600">{msg(messages, 'common.required_hint')}</p>
      {children}
      <div className="flex gap-3 pt-2">
        <button
          type="submit" disabled={pending}
          className={`px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity ${FOCUS}`}
        >
          {pending ? msg(messages, 'common.saving') : submitLabel}
        </button>
        <Link
          href={cancelHref}
          className={`px-5 py-2 rounded-md border border-hub-slate-300 text-hub-slate-600 text-body hover:border-ink transition-colors ${FOCUS}`}
        >
          {msg(messages, 'common.cancel')}
        </Link>
      </div>
    </form>
  );
}
