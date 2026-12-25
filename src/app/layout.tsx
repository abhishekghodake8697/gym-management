import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/layout/ToastProvider';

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
    <html lang="en" className="dark">
      <body className="text-slate-100 antialiased selection:bg-teal-300/30 selection:text-teal-100">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
