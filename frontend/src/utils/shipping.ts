/**
 * Shipping rules — must mirror the server constant:
 * subtotal ≥ ₹999 → ₹0, otherwise ₹79. Empty cart → ₹0.
 */
export const FREE_SHIPPING_THRESHOLD = 999
export const FLAT_SHIPPING_FEE = 79

export function computeShipping(subtotal: number): number {
  if (subtotal <= 0) return 0
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE
}

export interface PricedLine {
  price: number
  quantity: number
}

export interface CartTotals {
  subtotal: number
  shipping: number
  total: number
  itemCount: number
}

/** Compute cart totals from line items using the server shipping rule. */
export function computeCartTotals(lines: PricedLine[]): CartTotals {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0)
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)
  const shipping = computeShipping(subtotal)
  return { subtotal, shipping, total: subtotal + shipping, itemCount }
}
