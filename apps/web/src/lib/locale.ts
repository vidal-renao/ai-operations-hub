export type Locale = 'en' | 'es' | 'de';

export const LOCALE_COOKIE = 'hub_locale';
export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'es', 'de'];

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'es' || value === 'de';
}

export function normalizeLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const primary = value.trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(primary) ? primary : null;
}

export function localeCookieOptions() {
  return {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: false,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  };
}
