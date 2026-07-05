import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Public_Sans } from 'next/font/google';
import './globals.css';

const publicSans = Public_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AI Operations Hub',
  description: 'One platform. Every industry. Configured, not customized.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={publicSans.variable}>
      <body className="bg-surface text-hub-slate-900 font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
