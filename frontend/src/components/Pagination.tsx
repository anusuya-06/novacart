import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../utils/cn'

interface PaginationProps {
  page: number
  totalPages: number
  onChange: (page: number) => void
  className?: string
}

function pageWindow(page: number, totalPages: number): Array<number | 'gap'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  const pages = new Set<number>([1, totalPages, page, page - 1, page + 1])
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b)
  const result: Array<number | 'gap'> = []
  let previous = 0
  for (const p of sorted) {
    if (p - previous > 1) result.push('gap')
    result.push(p)
    previous = p
  }
  return result
}

export function Pagination({ page, totalPages, onChange, className }: PaginationProps) {
  if (totalPages <= 1) return null

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex items-center justify-center gap-1', className)}
    >
      <button
        type="button"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
        className="flex size-10 items-center justify-center rounded-btn border border-line bg-surface text-ink transition-base hover:bg-page disabled:cursor-not-allowed disabled:text-muted/40 disabled:hover:bg-surface"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      {pageWindow(page, totalPages).map((entry, index) =>
        entry === 'gap' ? (
          <span key={`gap-${index}`} className="px-1 text-sm text-muted" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={entry}
            type="button"
            onClick={() => onChange(entry)}
            aria-current={entry === page ? 'page' : undefined}
            aria-label={`Page ${entry}`}
            className={cn(
              'flex h-10 min-w-10 items-center justify-center rounded-btn border px-3 text-sm transition-base',
              entry === page
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-surface text-ink hover:bg-page',
            )}
          >
            {entry}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Next page"
        className="flex size-10 items-center justify-center rounded-btn border border-line bg-surface text-ink transition-base hover:bg-page disabled:cursor-not-allowed disabled:text-muted/40 disabled:hover:bg-surface"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  )
}
