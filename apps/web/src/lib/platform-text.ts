/**
 * Pure helpers for the `platform` message namespace (menu, dashboard, admin pages).
 * No next/headers import, so they are unit-testable. Server wrapper: lib/platform.ts.
 */
import { msg } from './i18n-client';

export type Vars = Record<string, string | number>;

function fill(template: string, vars: Vars): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Translator over a message namespace. Missing keys return ''. */
export function makeT(messages: Record<string, unknown>): (key: string, vars?: Vars) => string {
  return (key, vars) => {
    const s = msg(messages, key);
    return vars ? fill(s, vars) : s;
  };
}

/** Label for a data-driven code (industry, plan, status); falls back to the readable raw value. */
export function labelFor(messages: Record<string, unknown>, group: string, code: string): string {
  const s = msg(messages, `${group}.${code}`);
  if (s !== '') return s;
  const readable = code.replace(/_/g, ' ');
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

/** Nav items are keyed by href: '/crm/accounts' -> 'crm_accounts'. Falls back to the manifest label. */
export function navItemKey(href: string): string {
  return href.replace(/^\//, '').replace(/\//g, '_');
}

export function navLabel(messages: Record<string, unknown>, href: string, fallback: string): string {
  return msg(messages, `nav.items.${navItemKey(href)}`) || fallback;
}

export function sectionLabel(messages: Record<string, unknown>, bucket: string, fallback: string): string {
  return msg(messages, `nav.sections.${bucket}`) || fallback;
}

export type PlatformLocale = 'en' | 'es';

export function relativeTime(date: Date, locale: PlatformLocale, now: number = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const seconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  return rtf.format(Math.round(seconds / 86400), 'day');
}

export function formatAmount(amount: number, locale: PlatformLocale): string {
  return Math.round(amount).toLocaleString(locale === 'es' ? 'es-CH' : 'en-CH');
}
