/**
 * Supabase Auth REST boundary (ADR-007).
 *
 * Deliberately dependency-free: this keeps the Edge middleware small while using Supabase Auth
 * as the password/session authority. No password or token is persisted in hub.*.
 */

export const ACCESS_COOKIE = 'hub_access_token';
export const REFRESH_COOKIE = 'hub_refresh_token';

export interface SupabaseAuthUser {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

export interface SupabaseAuthSession {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  token_type: string;
  user: SupabaseAuthUser;
}

interface AuthErrorBody {
  msg?: string;
  message?: string;
  error_description?: string;
  error?: string;
}

export class AuthApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'AuthApiError';
  }
}

function authConfig(): { url: string; key: string } {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL']?.replace(/\/$/, '');
  const key =
    process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ??
    process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];

  if (!url || !key) {
    throw new Error('Supabase Auth is not configured (URL / publishable key missing)');
  }
  return { url, key };
}

async function authRequest<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<T> {
  const { url, key } = authConfig();
  const headers = new Headers(init.headers);
  headers.set('apikey', key);
  headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(`${url}/auth/v1${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });

  const body = (await response.json().catch(() => ({}))) as T & AuthErrorBody;
  if (!response.ok) {
    const message =
      body.error_description ?? body.message ?? body.msg ?? body.error ?? 'Authentication request failed';
    throw new AuthApiError(message, response.status);
  }
  return body;
}

export async function signInWithPassword(email: string, password: string): Promise<SupabaseAuthSession> {
  return authRequest<SupabaseAuthSession>('/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
}

export async function signUpWithPassword(input: {
  email: string;
  password: string;
  name?: string;
  locale?: 'en' | 'es' | 'de';
  redirectTo?: string;
}): Promise<{ user: SupabaseAuthUser | null; session: SupabaseAuthSession | null }> {
  const query = input.redirectTo ? `?redirect_to=${encodeURIComponent(input.redirectTo)}` : '';
  const raw = await authRequest<SupabaseAuthSession & Partial<SupabaseAuthUser>>('/signup' + query, {
    method: 'POST',
    body: JSON.stringify({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      data: {
        ...(input.name ? { full_name: input.name.trim() } : {}),
        ...(input.locale ? { locale: input.locale } : {}),
      },
    }),
  });

  // GoTrue's raw HTTP response is a session-shaped token response when auto-confirm is enabled.
  // With email confirmation enabled it returns the created user without a session. Supabase JS
  // normalizes these two shapes; because this boundary uses HTTP directly, normalize them here.
  const session =
    typeof raw.access_token === 'string' && typeof raw.refresh_token === 'string'
      ? (raw as SupabaseAuthSession)
      : null;
  const user =
    raw.user ??
    (typeof raw.id === 'string'
      ? {
          id: raw.id,
          ...(raw.email ? { email: raw.email } : {}),
          ...(raw.email_confirmed_at !== undefined ? { email_confirmed_at: raw.email_confirmed_at } : {}),
          ...(raw.user_metadata ? { user_metadata: raw.user_metadata } : {}),
        }
      : null);

  return { user, session };
}

export async function refreshAuthSession(refreshToken: string): Promise<SupabaseAuthSession> {
  return authRequest<SupabaseAuthSession>('/token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export async function getAuthUser(accessToken: string): Promise<SupabaseAuthUser> {
  return authRequest<SupabaseAuthUser>('/user', { method: 'GET' }, accessToken);
}

export async function verifyOtp(
  tokenHash: string,
  type: string,
): Promise<SupabaseAuthSession> {
  return authRequest<SupabaseAuthSession>('/verify', {
    method: 'POST',
    body: JSON.stringify({ token_hash: tokenHash, type }),
  });
}

export async function requestPasswordRecovery(email: string, redirectTo: string): Promise<void> {
  await authRequest('/recover?' + new URLSearchParams({ redirect_to: redirectTo }).toString(), {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
}

export async function updateAuthPassword(accessToken: string, password: string): Promise<void> {
  await authRequest('/user', {
    method: 'PUT',
    body: JSON.stringify({ password }),
  }, accessToken);
}

export async function signOutAuth(accessToken: string): Promise<void> {
  await authRequest('/logout', { method: 'POST' }, accessToken);
}

export function authCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}
