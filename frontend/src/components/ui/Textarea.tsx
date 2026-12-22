import { forwardRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '../../utils/cn'
import { FieldShell, controlClasses, useFieldId } from './FieldShell'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: string
  error?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, id, required, ...rest },
  ref,
) {
  const fieldId = useFieldId(id)
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} required={required}>
      <textarea
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        className={cn(controlClasses, 'min-h-24 py-2', error && 'border-danger', className)}
        {...rest}
      />
    </FieldShell>
  )
})
