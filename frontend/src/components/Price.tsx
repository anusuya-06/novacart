import { formatINR } from '../utils/currency'
import { cn } from '../utils/cn'

interface PriceProps {
  value: number
  className?: string
  /** Renders as "₹X" struck through (e.g. original price). */
  muted?: boolean
}

export function Price({ value, className, muted }: PriceProps) {
  return (
    <span className={cn('tabular-nums', muted && 'text-muted line-through', className)}>
      {formatINR(value)}
    </span>
  )
}
