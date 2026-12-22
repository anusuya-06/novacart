const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

/** Format a number as Indian Rupees, e.g. `₹1,299.00`. */
export function formatINR(value: number): string {
  if (!Number.isFinite(value)) return '₹0.00'
  return inrFormatter.format(value)
}
