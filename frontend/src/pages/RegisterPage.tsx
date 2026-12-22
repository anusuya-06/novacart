import { zodResolver } from '@hookform/resolvers/zod'
import { ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { ApiError } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { PasswordInput } from '../components/ui/PasswordInput'

const registerSchema = z
  .object({
    name: z
      .string()
      .min(2, { message: 'Name must be at least 2 characters' })
      .max(80, { message: 'Name must be at most 80 characters' }),
    email: z.email({ message: 'Enter a valid email' }),
    phone: z
      .string()
      .optional()
      .refine((value) => value === undefined || value === '' || /^\d{10}$/.test(value), {
        message: 'Phone must be exactly 10 digits',
      }),
    password: z.string().min(8, { message: 'Password must be at least 8 characters' }),
    confirmPassword: z.string().min(8, { message: 'Confirm your password' }),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

type RegisterFormValues = z.infer<typeof registerSchema>

export function RegisterPage() {
  useDocumentTitle('Create account')

  const { user, loading, register: registerUser } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [serverError, setServerError] = useState('')

  const nextParam = searchParams.get('next')
  const next = nextParam && nextParam.startsWith('/') ? nextParam : '/'
  const withNext = (path: string) => `${path}?next=${encodeURIComponent(next)}`

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', phone: '', password: '', confirmPassword: '' },
  })

  if (user && !loading) return <Navigate to={next} replace />

  const onSubmit = async (values: RegisterFormValues): Promise<void> => {
    setServerError('')
    try {
      await registerUser({
        name: values.name,
        email: values.email,
        password: values.password,
        phone: values.phone?.trim() || undefined,
      })
      navigate(next, { replace: true })
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setServerError('Something went wrong. Please try again.')
        return
      }
      let matchedField = false
      error.details.forEach((detail) => {
        if (
          detail.path === 'name' ||
          detail.path === 'email' ||
          detail.path === 'phone' ||
          detail.path === 'password'
        ) {
          matchedField = true
          setError(detail.path, { type: 'server', message: detail.message })
        }
      })
      if (!matchedField) setServerError(error.message)
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-btn bg-accent text-white">
              <ShoppingBag className="size-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-ink">NovaCart</span>
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Create your account</h1>
            <p className="mt-1 text-sm text-muted">Join NovaCart to start shopping</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 flex flex-col gap-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-btn border border-danger/25 bg-danger/5 p-3 text-sm text-danger"
            >
              {serverError}
            </div>
          )}
          <Input
            label="Name"
            autoComplete="name"
            placeholder="Your full name"
            error={errors.name?.message}
            {...register('name')}
          />
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Phone"
            hint="Optional"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={10}
            placeholder="10-digit phone number"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <PasswordInput
            label="Password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordInput
            label="Confirm password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          <Button type="submit" loading={isSubmitting} className="w-full">
            Create account
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          Already have an account?{' '}
          <Link
            to={withNext('/login')}
            className="font-medium text-accent transition-base hover:text-accent-hover"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
