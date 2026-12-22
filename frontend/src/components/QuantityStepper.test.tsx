import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QuantityStepper } from './QuantityStepper'

describe('QuantityStepper', () => {
  it('renders the current quantity', () => {
    render(<QuantityStepper value={3} onChange={() => {}} max={10} />)
    expect(screen.getByRole('group')).toHaveTextContent('3')
  })

  it('disables the decrement button at the minimum', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<QuantityStepper value={1} onChange={onChange} max={10} />)

    const decrement = screen.getByRole('button', { name: /decrease quantity/i })
    expect(decrement).toBeDisabled()

    await user.click(decrement)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('increments via the plus button and disables it at the maximum', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(<QuantityStepper value={4} onChange={onChange} max={5} />)

    const increment = screen.getByRole('button', { name: /increase quantity/i })
    expect(increment).toBeEnabled()

    await user.click(increment)
    expect(onChange).toHaveBeenCalledWith(5)

    rerender(<QuantityStepper value={5} onChange={onChange} max={5} />)
    expect(increment).toBeDisabled()
  })

  it('never lets the value exceed the stock bound', () => {
    render(<QuantityStepper value={99} onChange={() => {}} max={3} />)
    expect(screen.getByRole('group')).toHaveTextContent('3')
    expect(screen.getByRole('button', { name: /increase quantity/i })).toBeDisabled()
  })
})
