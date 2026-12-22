import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PasswordInput } from './ui/PasswordInput'

describe('PasswordInput', () => {
  it('masks the password by default', () => {
    render(<PasswordInput label="Password" defaultValue="supersecret" />)
    const input = screen.getByLabelText('Password') as HTMLInputElement
    expect(input.type).toBe('password')
  })

  it('toggles visibility when the eye button is pressed', async () => {
    const user = userEvent.setup()
    render(<PasswordInput label="Password" defaultValue="supersecret" />)

    const input = screen.getByLabelText('Password') as HTMLInputElement
    const toggle = screen.getByRole('button', { name: /show password/i })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    await user.click(toggle)
    expect(input.type).toBe('text')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(toggle).toHaveAccessibleName('Hide password')

    await user.click(toggle)
    expect(input.type).toBe('password')
    expect(toggle).toHaveAccessibleName('Show password')
  })

  it('announces validation errors', () => {
    render(<PasswordInput label="Password" error="Password is required" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Password is required')
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  })
})
