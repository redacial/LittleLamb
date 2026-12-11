// Per-route document titles — WCAG 2.4.2 Page Titled.
// In a single-page app the browser never reloads, so without this every screen shares one title:
// a screen-reader user hears nothing change when they navigate, and tabs/history all read the
// same. One map, applied on every route change by useRouteTitle() (mounted once in App).
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const BRAND = 'Little Lamb Nannies'

/** Section titles keyed by the path segment after the role prefix (or the full public path). */
const PUBLIC: Record<string, string> = {
  '/': 'Childcare in Santa Barbara',
  '/for-families': 'For families',
  '/for-nannies': 'For nannies',
  '/apply': 'Apply',
  '/privacy': 'Privacy Policy',
  '/terms': 'Terms of Service',
  '/login': 'Log in',
  '/signup': 'Create an account',
  '/mfa/verify-email': 'Verify your email',
  '/mfa/enroll': 'Set up two-step sign-in',
}

const APP: Record<string, string> = {
  '': 'Dashboard',
  calendar: 'Calendar',
  bookings: 'Bookings',
  nannies: 'Our nannies',
  profile: 'My profile',
  billing: 'Billing',
  policies: 'Policies',
  setup: 'Set up your profile',
  declined: 'Application update',
  pending: 'Application status',
  'job-board': 'Job board',
  analytics: 'Analytics',
  families: 'Families',
  waitlist: 'Waitlist',
  settings: 'Settings',
}

export function titleForPath(path: string): string {
  const clean = path.replace(/\/+$/, '') || '/'
  if (PUBLIC[clean]) return `${PUBLIC[clean]} · ${BRAND}`

  const [, role, section = '', id] = clean.split('/')
  if (role === 'family' || role === 'nanny' || role === 'admin') {
    // /family/nannies/:id and /nanny/nannies/:id are an individual sitter's profile.
    const label = section === 'nannies' && id ? 'Sitter profile' : role === 'admin' && section === 'nannies' ? 'Nannies' : APP[section]
    if (label) return role === 'admin' ? `${label} · Admin · ${BRAND}` : `${label} · ${BRAND}`
  }
  return BRAND
}

/** Keep document.title in step with the current route. Mount once, inside the router. */
export function useRouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = titleForPath(pathname)
  }, [pathname])
}
