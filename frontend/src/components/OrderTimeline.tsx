import { Check } from 'lucide-react'
import type { Order } from '../types'
import { ORDER_STATUS_FLOW, ORDER_STATUS_LABEL } from '../utils/orderStatus'
import { cn } from '../utils/cn'

interface OrderTimelineProps {
  order: Order
  className?: string
}

/**
 * Vertical status timeline: PLACED → CONFIRMED → PROCESSING → SHIPPED → DELIVERED
 * with completed / active / pending states. A cancelled order renders the steps
 * reached before cancellation as completed plus an active CANCELLED step.
 */
export function OrderTimeline({ order, className }: OrderTimelineProps) {
  const history = order.statusHistory ?? []
  const entryFor = (status: string) => history.findLast((entry) => entry.status === status)

  const isCancelled = order.status === 'CANCELLED'
  const reachedIndex = isCancelled
    ? history.filter((entry) => ORDER_STATUS_FLOW.includes(entry.status)).length - 1
    : ORDER_STATUS_FLOW.indexOf(order.status)

  const steps = ORDER_STATUS_FLOW.map((status, index) => ({
    key: status as string,
    label: ORDER_STATUS_LABEL[status],
    state:
      index < reachedIndex
        ? ('completed' as const)
        : index === reachedIndex
          ? ('active' as const)
          : ('pending' as const),
    entry: entryFor(status),
  }))

  if (isCancelled) {
    steps.push({
      key: 'CANCELLED',
      label: ORDER_STATUS_LABEL.CANCELLED,
      state: 'active',
      entry: entryFor('CANCELLED'),
    })
  }

  return (
    <ol className={cn('relative flex flex-col', className)}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1
        const cancelled = step.key === 'CANCELLED'
        return (
          <li key={step.key} className="relative flex gap-4 pb-6 last:pb-0">
            {!isLast && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-px',
                  step.state === 'completed' ? 'bg-success' : 'bg-line',
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px]',
                step.state === 'completed' && 'border-success bg-success text-white',
                step.state === 'active' && !cancelled && 'border-accent bg-surface text-accent',
                step.state === 'active' && cancelled && 'border-danger bg-surface text-danger',
                step.state === 'pending' && 'border-line bg-surface text-muted',
              )}
            >
              {step.state === 'completed' ? <Check className="size-3.5" /> : null}
              {step.state === 'active' && cancelled ? '!' : null}
            </span>
            <div className="pt-0.5">
              <p
                className={cn(
                  'text-sm font-medium',
                  step.state === 'pending' ? 'text-muted' : 'text-ink',
                  step.state === 'active' && cancelled && 'text-danger',
                )}
              >
                {step.label}
                {step.state === 'active' && !cancelled && (
                  <span className="ml-2 text-xs font-normal text-accent">Current</span>
                )}
              </p>
              {step.entry && (
                <p className="text-xs text-muted">
                  {new Date(step.entry.createdAt).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </p>
              )}
              {step.entry?.note && <p className="mt-1 text-xs text-muted">{step.entry.note}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
