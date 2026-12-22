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

const loginSchema = z.object({
  email: z.email({ message: 'Enter a valid email' }),
  password: z.string().min(8, { message: 'Password must be at least 8 characters' }),
})

type LoginFormValues = z.infer<typeof loginSchema>

export function LoginPage() {
  useDocumentTitle('Sign in')

  const { user, loading, login } = useAuth()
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
  } = useForm<LoginFormValues>({ resolver: zodResolver(loginSchema) })

  if (user && !loading) return <Navigate to={next} replace />

  const onSubmit = async (values: LoginFormValues): Promise<void> => {
    setServerError('')
    try {
      await login(values.email, values.password)
      navigate(next, { replace: true })
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setServerError('Something went wrong. Please try again.')
        return
      }
      let matchedField = false
      error.details.forEach((detail) => {
        if (detail.path === 'email' || detail.path === 'password') {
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
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome back</h1>
            <p className="mt-1 text-sm text-muted">Sign in to your account</p>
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
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={errors.password?.message}
            {...register('password')}
          />
          <Button type="submit" loading={isSubmitting} className="w-full">
            Sign in
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          Don&apos;t have an account?{' '}
          <Link
            to={withNext('/register')}
            className="font-medium text-accent transition-base hover:text-accent-hover"
          >
            Create one
          </Link>
        </p>
      </div>
    </div>
  )
}
