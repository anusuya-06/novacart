import type { OrderStatus } from '../types'
import { ORDER_STATUS_LABEL } from '../utils/orderStatus'
import { cn } from '../utils/cn'

const STATUS_TONE: Record<OrderStatus, string> = {
  PLACED: 'border-accent/25 bg-accent/10 text-accent',
  CONFIRMED: 'border-accent/25 bg-accent/10 text-accent',
  PROCESSING: 'border-warning/25 bg-warning/10 text-warning',
  SHIPPED: 'border-warning/25 bg-warning/10 text-warning',
  DELIVERED: 'border-success/25 bg-success/10 text-success',
  CANCELLED: 'border-danger/25 bg-danger/10 text-danger',
}

interface StatusBadgeProps {
  status: OrderStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium',
        STATUS_TONE[status],
        className,
      )}
    >
      {ORDER_STATUS_LABEL[status]}
    </span>
  )
}
