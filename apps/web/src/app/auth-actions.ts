'use server';

import { redirect } from 'next/navigation';
import { signOutOfEntra } from '@/lib/auth-handlers';
import { parseAuthMode } from '@/lib/auth-session';

/** Sign-out form action. Only meaningful with AUTH_MODE=entra; in demo mode there is no session to end. */
export async function signOutAction(): Promise<void> {
  if (parseAuthMode(process.env['AUTH_MODE']) !== 'entra') redirect('/');
  await signOutOfEntra('/login');
}
