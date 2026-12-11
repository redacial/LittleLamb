// WCAG 2.4.2 Page Titled (a11y plan Task 10). Every route used to share the title
// "Little Lamb Nannies", so a screen-reader user navigating the SPA heard nothing change and
// browser tabs/history were indistinguishable. Each route must get its own descriptive title.
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { titleForPath, useRouteTitle } from './pageTitles'

describe('titleForPath', () => {
  it.each([
    ['/login', 'Log in · Little Lamb Nannies'],
    ['/signup', 'Create an account · Little Lamb Nannies'],
    ['/apply', 'Apply · Little Lamb Nannies'],
    ['/family/calendar', 'Calendar · Little Lamb Nannies'],
    ['/nanny/job-board', 'Job board · Little Lamb Nannies'],
    ['/admin/billing', 'Billing · Admin · Little Lamb Nannies'],
  ])('%s → %s', (path, title) => {
    expect(titleForPath(path)).toBe(title)
  })

  it('titles a nanny profile route (with an id) as a profile page', () => {
    expect(titleForPath('/family/nannies/abc123')).toBe('Sitter profile · Little Lamb Nannies')
  })

  it('falls back to the brand name for an unknown path', () => {
    expect(titleForPath('/nope')).toBe('Little Lamb Nannies')
  })

  it('gives every distinct top-level page a distinct title', () => {
    const paths = ['/for-families', '/for-nannies', '/apply', '/privacy', '/terms', '/login', '/signup']
    expect(new Set(paths.map(titleForPath)).size).toBe(paths.length)
  })
})

describe('useRouteTitle', () => {
  function Probe() {
    useRouteTitle()
    return null
  }
  function GoTo({ to }: { to: string }) {
    const nav = useNavigate()
    useEffect(() => nav(to), [nav, to])
    return null
  }
  it('updates document.title when the route changes', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Probe />
        <Routes>
          <Route path="/login" element={<GoTo to="/terms" />} />
          <Route path="/terms" element={null} />
        </Routes>
      </MemoryRouter>,
    )
    await new Promise((r) => setTimeout(r, 0))
    expect(document.title).toBe('Terms of Service · Little Lamb Nannies')
  })
})
