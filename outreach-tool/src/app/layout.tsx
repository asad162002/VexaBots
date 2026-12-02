import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vexabots Outreach Tool',
  description: 'Lead management and outreach tracking for Vexabots',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link
          rel="icon"
          href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='6' fill='%23c8f751'/><path d='M28 26 L50 74 L72 26' stroke='%230a0d05' stroke-width='11' fill='none' stroke-linecap='square' stroke-linejoin='miter'/></svg>"
        />
        {/* Self-hosted, so the browser can fetch it in parallel with the CSS instead of
            waiting to discover the url() inside a stylesheet. */}
        <link
          rel="preload"
          href="/fonts/jetbrains-mono-latin-var.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-screen antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
