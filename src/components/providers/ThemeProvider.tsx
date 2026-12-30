'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'

// Light, dark or the device's own setting. The class on <html> switches the token set in
// globals.css, and the choice is remembered per browser.
export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  )
}
