import { Link } from 'react-router'
import { buttonStyles } from '../components/ui/Button'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function NotFoundPage() {
  useDocumentTitle('Page not found')

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="text-3xl font-semibold tracking-tight text-accent">404</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link to="/products" className={buttonStyles('primary')}>
          Browse products
        </Link>
        <Link to="/" className={buttonStyles('outline')}>
          Back to home
        </Link>
      </div>
    </div>
  )
}
