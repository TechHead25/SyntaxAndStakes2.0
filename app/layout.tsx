import type { Metadata } from 'next';
import { ToastProvider } from '@/components/Toast';
import './globals.css';

export const metadata: Metadata = {
  title: 'Syntax & Stakes',
  description:
    'Competition management, validation, judging, auction, and projector control.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-neutral-100 text-neutral-950">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
