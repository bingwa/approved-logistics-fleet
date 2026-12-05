// src/app/layout.tsx
import './globals.css'
import './workspace.css'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import QueryProvider from '@/components/providers/QueryProvider'
import { ThemeProvider } from '@/context/theme-context'
import SessionProvider from '@/components/providers/SessionProvider'
import 'animate.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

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


  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' }
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning className={inter.className+" "+inter.variable}>
      <body className="bg-background text-foreground antialiased">
        <SessionProvider>
          <ThemeProvider>
            <QueryProvider>
              {children}
            </QueryProvider>
          </ThemeProvider>
        </SessionProvider>
      </body>
    </html>
  )
}

