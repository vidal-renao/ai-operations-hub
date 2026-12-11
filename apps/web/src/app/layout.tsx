import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import './globals.css';

const publicSans = localFont({
  src: './fonts/public-sans.ttf',
  weight: '100 900',
  style: 'normal',
  variable: '--font-sans',
  display: 'swap',
});

const plexMono = localFont({
  src: [
    { path: './fonts/ibm-plex-mono-regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/ibm-plex-mono-medium.ttf', weight: '500', style: 'normal' },
  ],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AI Operations Hub',
  description: 'One platform. Every industry. Configured, not customized.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${publicSans.variable} ${plexMono.variable}`}>
      <body className="bg-surface text-hub-slate-900 font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
