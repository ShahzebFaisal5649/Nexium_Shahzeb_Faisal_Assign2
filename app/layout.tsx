import type { Metadata, Viewport } from 'next';
import '@fontsource/noto-nastaliq-urdu/arabic-400.css';
import '@fontsource/noto-nastaliq-urdu/arabic-700.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/800.css';
import '@fontsource/playfair-display/900.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/600.css';
import '@fontsource/libre-franklin/400.css';
import '@fontsource/libre-franklin/600.css';
import '@fontsource/libre-franklin/700.css';
import '@fontsource/libre-franklin/800.css';
import './globals.css';
import { LibraryProvider } from './components/library';
import { THEME_SCRIPT } from './components/theme';

export const metadata: Metadata = {
  title: { default: 'Blog Summarizer · English and Urdu', template: '%s · Blog Summarizer' },
  description: 'Summarize any article in English and Urdu, see which sentences carry it, listen to it, and keep a library you can search, tag and compare.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <LibraryProvider>{children}</LibraryProvider>
      </body>
    </html>
  );
}
