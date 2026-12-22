import { forwardRef, type SelectHTMLAttributes } from 'react'
import { cn } from '../../utils/cn'
import { FieldShell, controlClasses, useFieldId } from './FieldShell'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  hint?: string
  error?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, className, id, required, children, ...rest },
  ref,
) {
  const fieldId = useFieldId(id)
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required}>
      <select
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        className={cn(
          controlClasses,
          'h-11 appearance-none pr-8',
          error && 'border-danger',
          className,
        )}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  )
})
