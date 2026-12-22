import { cn } from '../utils/cn'

interface StockBadgeProps {
  stock: number
  className?: string
}

/** "In stock" / "Only N left" / "Out of stock". */
export function StockBadge({ stock, className }: StockBadgeProps) {
  if (stock <= 0) {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full border border-danger/25 bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger',
          className,
        )}
      >
        Out of stock
      </span>
    )
  }

  if (stock <= 5) {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning',
          className,
        )}
      >
        Only {stock} left
      </span>
    )
  }

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-xs font-medium text-success',
        className,
      )}
    >
      In stock
    </span>
  )
}
