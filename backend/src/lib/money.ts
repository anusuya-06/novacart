/**
 * Server-side money rules. Prices are ALWAYS computed here — never trusted
 * from any client payload.
 */
export const FREE_SHIPPING_THRESHOLD = 999;
export const FLAT_SHIPPING_FEE = 79;

/** Rounds to 2 decimal places (avoids float drift in API responses). */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Shipping for a subtotal: free at/above ₹999, otherwise ₹79. Empty cart → ₹0. */
export function shippingFor(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;
}

/** Converts Prisma Decimal | string | number to a plain number. */
export function toNumber(value: unknown): number {
  return Number(value ?? 0);
}
