import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from './ui/Button'

interface ErrorStateProps {
  message?: string
  onRetry?: () => void
}

export function ErrorState({ message = 'Something went wrong.', onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-card border border-danger/25 bg-danger/5 px-6 py-12 text-center"
    >
      <TriangleAlert className="size-6 text-danger" aria-hidden="true" />
      <p className="max-w-md text-sm text-ink">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Try again
        </Button>
      )}
    </div>
  )
}
