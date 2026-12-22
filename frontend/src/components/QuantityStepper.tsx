import { Minus, Plus } from 'lucide-react'
import { cn } from '../utils/cn'

interface QuantityStepperProps {
  value: number
  onChange: (value: number) => void
  /** Upper bound (product stock). Defaults to Infinity. */
  max?: number
  min?: number
  disabled?: boolean
  /** Accessible name, e.g. the product name. */
  label?: string
  size?: 'sm' | 'md'
}

/**
 * Quantity selector clamped to 1..stock (or a custom max).
 * Buttons disable at the bounds instead of wrapping around.
 */
export function QuantityStepper({
  value,
  onChange,
  max = Number.POSITIVE_INFINITY,
  min = 1,
  disabled = false,
  label = 'quantity',
  size = 'md',
}: QuantityStepperProps) {
  const lower = Math.max(1, min)
  const upper = Math.max(lower, max)
  const clamped = Math.min(Math.max(value, lower), upper)
  const atMin = clamped <= lower
  const atMax = clamped >= upper
  const buttonSize = size === 'sm' ? 'size-8' : 'size-10'

  return (
    <div
      className="inline-flex items-center rounded-btn border border-line bg-surface"
      role="group"
      aria-label={`Quantity for ${label}`}
    >
      <button
        type="button"
        onClick={() => onChange(clamped - 1)}
        disabled={disabled || atMin}
        aria-label={`Decrease quantity of ${label}`}
        className={cn(
          buttonSize,
          'flex items-center justify-center rounded-l-btn text-ink transition-base',
          'hover:bg-page disabled:cursor-not-allowed disabled:text-muted/40 disabled:hover:bg-surface',
        )}
      >
        <Minus className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden="true" />
      </button>
      <span
        aria-live="polite"
        className={cn(
          'min-w-10 text-center tabular-nums',
          size === 'sm' ? 'text-sm' : 'text-sm font-medium',
        )}
      >
        {clamped}
      </span>
      <button
        type="button"
        onClick={() => onChange(clamped + 1)}
        disabled={disabled || atMax}
        aria-label={`Increase quantity of ${label}`}
        className={cn(
          buttonSize,
          'flex items-center justify-center rounded-r-btn text-ink transition-base',
          'hover:bg-page disabled:cursor-not-allowed disabled:text-muted/40 disabled:hover:bg-surface',
        )}
      >
        <Plus className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden="true" />
      </button>
    </div>
  )
}
