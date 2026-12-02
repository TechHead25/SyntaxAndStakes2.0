import type { Metadata } from 'next';
import { ToastProvider } from '@/components/Toast';
import './globals.css';

export const metadata: Metadata = {
  title: 'Syntax & Stakes 2.0',
  description:
    'Coding Club BMSITM competition management, validation, judging, auction, and projector control.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-[#171511] text-[#EBD3AF]">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
