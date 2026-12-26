import '@fontsource-variable/inter';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { ToastProvider } from '@/components/layout/ToastProvider';

const inter = localFont({
  src: [
    {
      path: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
      weight: '100 900',
      style: 'normal',
    },
  ],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
  fallback: ['Inter Variable', 'ui-sans-serif', 'system-ui', 'sans-serif'],
});

export const metadata: Metadata = {
  title: 'Tungsten Fitness — Floor Client Management',
  description: 'Gym client management for Tungsten Fitness.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${inter.variable}`}>
      <body
        className={`${inter.className} text-slate-100 antialiased selection:bg-teal-300/30 selection:text-teal-100`}
      >
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
