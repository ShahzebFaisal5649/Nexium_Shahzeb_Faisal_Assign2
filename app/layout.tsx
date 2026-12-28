import type { Metadata, Viewport } from 'next';
import '@fontsource/noto-nastaliq-urdu/arabic-400.css';
import '@fontsource/noto-nastaliq-urdu/arabic-700.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Blog Summarizer · English and Urdu',
  description: 'Summarize any article in English and Urdu, listen to it, and search your history.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
