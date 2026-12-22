import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../utils/cn'
import { FieldShell, controlClasses, useFieldId } from './FieldShell'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  hint?: string
  error?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, className, id, required, ...rest },
  ref,
) {
  const fieldId = useFieldId(id)
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required}>
      <input
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        className={cn(controlClasses, 'h-11', error && 'border-danger', className)}
        {...rest}
      />
    </FieldShell>
  )
})
