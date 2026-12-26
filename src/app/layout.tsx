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

const GRADIENT_INIT_SCRIPT = `(function(){try{var v=localStorage.getItem('tungsten_bg_gradient');if(v==='crimson'||v==='cobalt'||v==='pastel'||v==='emerald'){document.documentElement.dataset.bgGradient=v;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: GRADIENT_INIT_SCRIPT }} />
      </head>
      <body
        className={`${inter.className} text-slate-100 antialiased selection:bg-teal-300/30 selection:text-teal-100`}
      >
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
