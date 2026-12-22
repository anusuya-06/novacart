import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Footer } from '../components/Footer'
import { Navbar } from '../components/Navbar'

/** Scrolls to the top whenever the route changes. */
export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])
  return null
}

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <ScrollToTop />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
