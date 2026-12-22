import { describe, expect, it } from 'vitest'
import {
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  computeCartTotals,
  computeShipping,
} from './shipping'

describe('computeShipping', () => {
  it('charges the flat fee below the free-shipping threshold', () => {
    expect(computeShipping(998)).toBe(FLAT_SHIPPING_FEE)
    expect(computeShipping(1)).toBe(FLAT_SHIPPING_FEE)
  })

  it('is free at or above the threshold', () => {
    expect(computeShipping(FREE_SHIPPING_THRESHOLD)).toBe(0)
    expect(computeShipping(5000)).toBe(0)
  })

  it('is zero for an empty cart', () => {
    expect(computeShipping(0)).toBe(0)
  })
})

describe('computeCartTotals', () => {
  it('computes subtotal, shipping and total', () => {
    const totals = computeCartTotals([
      { price: 400, quantity: 2 },
      { price: 100, quantity: 1 },
    ])
    expect(totals.subtotal).toBe(900)
    expect(totals.shipping).toBe(FLAT_SHIPPING_FEE)
    expect(totals.total).toBe(900 + FLAT_SHIPPING_FEE)
    expect(totals.itemCount).toBe(3)
  })

  it('drops shipping once the subtotal crosses the threshold', () => {
    const totals = computeCartTotals([{ price: 999, quantity: 1 }])
    expect(totals.subtotal).toBe(999)
    expect(totals.shipping).toBe(0)
    expect(totals.total).toBe(999)
  })

  it('returns zeros for an empty cart', () => {
    expect(computeCartTotals([])).toEqual({
      subtotal: 0,
      shipping: 0,
      total: 0,
      itemCount: 0,
    })
  })
})
