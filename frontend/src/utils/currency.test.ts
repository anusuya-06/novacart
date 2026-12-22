import { describe, expect, it } from 'vitest'
import { formatINR } from './currency'

describe('formatINR', () => {
  it('formats whole numbers as Indian Rupees', () => {
    expect(formatINR(1299)).toBe('₹1,299.00')
  })

  it('formats decimal values with two fraction digits', () => {
    expect(formatINR(49.5)).toBe('₹49.50')
  })

  it('formats zero', () => {
    expect(formatINR(0)).toBe('₹0.00')
  })

  it('formats large values using Indian digit grouping', () => {
    expect(formatINR(100000)).toBe('₹1,00,000.00')
  })

  it('falls back to ₹0.00 for non-finite input', () => {
    expect(formatINR(Number.NaN)).toBe('₹0.00')
    expect(formatINR(Number.POSITIVE_INFINITY)).toBe('₹0.00')
  })
})
