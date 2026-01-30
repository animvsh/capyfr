import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CapyWeb - Lead Discovery',
  description: 'Intelligent lead discovery platform that finds business leads from multiple sources',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--background)] antialiased">
        {children}
      </body>
    </html>
  );
}
