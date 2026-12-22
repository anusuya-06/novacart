import { Loader2 } from 'lucide-react'
import { cn } from '../../utils/cn'

interface SpinnerProps {
  className?: string
  label?: string
}

export function Spinner({ className, label = 'Loading' }: SpinnerProps) {
  return (
    <span role="status" aria-label={label} className="inline-flex items-center justify-center">
      <Loader2 className={cn('size-5 animate-spin text-accent', className)} aria-hidden="true" />
    </span>
  )
}

/** Full-page loading indicator used while bootstrapping auth. */
export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-page">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="size-8" label="Loading NovaCart" />
        <p className="text-sm text-muted">Loading NovaCart…</p>
      </div>
    </div>
  )
}
