import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Public_Sans, IBM_Plex_Mono } from 'next/font/google';
import { getRequestLocale } from '@/lib/i18n';
import './globals.css';

const publicSans = Public_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AI Operations Hub',
  description: 'One platform. Every industry. Configured, not customized.',
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const locale = await getRequestLocale();
  return (
    <html lang={locale} className={`${publicSans.variable} ${plexMono.variable}`}>
      <body className="bg-surface text-hub-slate-900 font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
