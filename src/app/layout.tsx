// src/app/layout.tsx
import './globals.css'
import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'
import QueryProvider from '@/components/providers/QueryProvider'
import SessionProvider from '@/components/providers/SessionProvider'
import ThemeProvider from '@/components/providers/ThemeProvider'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })

export const metadata: Metadata = {
  title: 'm-fleet · Fleet operations',
  description: 'm-fleet connects your vehicles, drivers, fuel, maintenance and compliance.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'm-fleet',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Content runs under the notch with safe-area padding; the keyboard shrinks the page so
  // a form's sticky save button stays above it.
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9fafb' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
  ],
  colorScheme: 'light dark',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning className={geist.variable}>
      <body className="antialiased">
        <ThemeProvider>
          <SessionProvider>
            <QueryProvider>
              {children}
            </QueryProvider>
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
