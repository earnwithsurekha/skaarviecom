import { Space_Grotesk } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'
import PageLoader from '@/components/PageLoader'
import PrivacyPreferences from '@/components/PrivacyPreferences'
import CartReminderSync from '@/components/CartReminderSync'
import { Suspense } from 'react'

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
})

export const metadata = {
  title: 'Skaarvi Shop – Online Shopping for Fashion, Electronics & More',
  metadataBase: new URL(process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION || undefined },
  description: 'Discover products across categories at Skaarvi Shop. Shop smart and live better.',
  icons: {
    icon: '/logo.svg',
  },
}

export const viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    userScalable: true,
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${spaceGrotesk.variable} font-sans`}>
        <Providers>
          <PageLoader />
          <Suspense fallback={null}><PrivacyPreferences /></Suspense>
          <CartReminderSync />
          {children}
        </Providers>
      </body>
    </html>
  )
}
