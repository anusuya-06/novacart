import { AlertCircle, Check, CreditCard, PackageCheck, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Price } from '../components/Price'
import { SafeImage } from '../components/SafeImage'
import { Skeleton } from '../components/Skeletons'
import { Button, buttonStyles } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Textarea } from '../components/ui/Textarea'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { ApiError } from '../services/api'
import { placeOrder } from '../services/orderService'
import { productImageSrc } from '../utils/images'
import { cn } from '../utils/cn'

const checkoutSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { message: 'Enter the recipient’s full name' })
    .max(80, { message: 'Name must be 80 characters or fewer' }),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10}$/, { message: 'Enter a valid 10-digit phone number' }),
  line1: z.string().trim().min(1, { message: 'Enter your street address' }),
  line2: z.string().trim().optional(),
  city: z.string().trim().min(1, { message: 'Enter your city' }),
  state: z.string().trim().min(1, { message: 'Enter your state' }),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { message: 'Enter a valid 6-digit postal code' }),
  paymentMethod: z.enum(['COD', 'DEMO'], { message: 'Choose a payment method' }),
  note: z.string().trim().max(500, { message: 'Note must be 500 characters or fewer' }).optional(),
})

type CheckoutFormValues = z.infer<typeof checkoutSchema>

const PAYMENT_OPTIONS = [
  {
    value: 'COD' as const,
    title: 'Cash on Delivery',
    description: 'Pay in cash when your order arrives.',
    icon: Wallet,
  },
  {
    value: 'DEMO' as const,
    title: 'Demo Payment (simulated — no real charge)',
    description: 'Marks the order as paid instantly. No card details are collected.',
    icon: CreditCard,
  },
]

export function CheckoutPage() {
  useDocumentTitle('Checkout')
  const { user } = useAuth()
  const { lines, subtotal, shipping, total, itemCount, clear, loading: cartLoading } = useCart()
  const toast = useToast()
  const navigate = useNavigate()

  // Generated once per checkout attempt; reused across retries so the server
  // can deduplicate the order (idempotency).
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID())
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [stockError, setStockError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      fullName: user?.name ?? '',
      phone: user?.phone ?? '',
      line1: '',
      line2: '',
      city: '',
      state: '',
      postalCode: '',
      note: '',
      paymentMethod: 'COD',
    },
  })

  const onSubmit = async (values: CheckoutFormValues) => {
    setSubmitError(null)
    setStockError(null)
    try {
      const { order } = await placeOrder({
        idempotencyKey,
        paymentMethod: values.paymentMethod,
        shippingAddress: {
          fullName: values.fullName,
          phone: values.phone,
          line1: values.line1,
          line2: values.line2?.trim() ? values.line2.trim() : null,
          city: values.city,
          state: values.state,
          postalCode: values.postalCode,
        },
        ...(values.note ? { note: values.note } : {}),
      })
      setIdempotencyKey('')
      clear()
      toast.success('Order placed successfully')
      navigate(`/account/orders/${order.id}?placed=1`, { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setStockError(error.message)
          return
        }
        if (error.status === 400 && error.details.length > 0) {
          for (const detail of error.details) {
            const field = detail.path.split('.').pop() as keyof CheckoutFormValues
            setError(field, { type: 'server', message: detail.message })
          }
          setSubmitError('Please fix the highlighted fields and try again.')
          return
        }
        setSubmitError(error.message)
        return
      }
      setSubmitError('Something went wrong while placing your order.')
    }
  }

  if (cartLoading && lines.length === 0) {
    return (
      <div className="container-page py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Checkout</h1>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-96 w-full rounded-card lg:col-span-2" />
          <Skeleton className="h-64 w-full rounded-card" />
        </div>
      </div>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="container-page py-12">
        <h1 className="mb-4 text-2xl font-semibold tracking-tight text-ink">Checkout</h1>
        <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
          <PackageCheck className="size-6 text-muted" aria-hidden="true" />
          <p className="text-base font-medium text-ink">Your cart is empty</p>
          <p className="text-sm text-muted">Add some products before checking out.</p>
          <Link to="/products" className={cn(buttonStyles('primary', 'md'), 'mt-2')}>
            Browse products
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Checkout</h1>
        <p className="mt-1 text-sm text-muted">
          {itemCount} item{itemCount === 1 ? '' : 's'} · Demo store — payments are simulated
        </p>
      </div>

      {stockError && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-ink"
        >
          <AlertCircle className="size-4 shrink-0 text-warning" aria-hidden="true" />
          <span className="flex-1">{stockError}</span>
          <Link to="/cart" className="font-medium text-accent hover:text-accent-hover">
            Go back to cart
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <section className="card p-5" aria-labelledby="shipping-heading">
            <h2 id="shipping-heading" className="text-lg font-semibold text-ink">
              Shipping address
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Input
                label="Full name"
                required
                autoComplete="name"
                error={errors.fullName?.message}
                {...register('fullName')}
              />
              <Input
                label="Phone"
                required
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="10-digit mobile number"
                error={errors.phone?.message}
                {...register('phone')}
              />
              <Input
                label="Address line 1"
                required
                autoComplete="address-line1"
                className="sm:col-span-2"
                error={errors.line1?.message}
                {...register('line1')}
              />
              <Input
                label="Address line 2"
                hint="Optional"
                autoComplete="address-line2"
                className="sm:col-span-2"
                error={errors.line2?.message}
                {...register('line2')}
              />
              <Input
                label="City"
                required
                autoComplete="address-level2"
                error={errors.city?.message}
                {...register('city')}
              />
              <Input
                label="State"
                required
                autoComplete="address-level1"
                error={errors.state?.message}
                {...register('state')}
              />
              <Input
                label="Postal code"
                required
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="6 digits"
                error={errors.postalCode?.message}
                {...register('postalCode')}
              />
            </div>
          </section>

          <section className="card p-5" aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="text-lg font-semibold text-ink">
              Payment method
            </h2>
            <div
              className="mt-4 flex flex-col gap-3"
              role="radiogroup"
              aria-labelledby="payment-heading"
            >
              {PAYMENT_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-card border p-4 transition-base',
                    'has-[:checked]:border-accent has-[:checked]:bg-accent/5 hover:border-muted/40',
                  )}
                >
                  <input
                    type="radio"
                    value={option.value}
                    className="mt-1 size-4 accent-[#2563EB]"
                    {...register('paymentMethod')}
                  />
                  <span className="flex-1">
                    <span className="flex items-center gap-2 text-sm font-medium text-ink">
                      <option.icon className="size-4 text-accent" aria-hidden="true" />
                      {option.title}
                    </span>
                    <span className="mt-1 block text-xs text-muted">{option.description}</span>
                  </span>
                </label>
              ))}
            </div>
            {errors.paymentMethod && (
              <p role="alert" className="mt-2 text-xs text-danger">
                {errors.paymentMethod.message}
              </p>
            )}
            <Textarea
              label="Order note"
              hint="Optional — anything we should know about this order"
              className="mt-4"
              {...register('note')}
            />
          </section>

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-card border border-danger/25 bg-danger/5 px-4 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}
        </div>

        <aside className="card h-fit p-5">
          <h2 className="text-lg font-semibold text-ink">Order summary</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {lines.map((line) => (
              <li key={line.key} className="flex items-center gap-3">
                <SafeImage
                  src={productImageSrc(line)}
                  alt={line.name}
                  className="size-10 shrink-0 rounded-btn border border-line"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{line.name}</span>
                  <span className="block text-xs text-muted">Qty {line.quantity}</span>
                </span>
                <Price value={line.lineTotal} className="text-sm font-medium text-ink" />
              </li>
            ))}
          </ul>
          <dl className="mt-4 flex flex-col gap-3 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-medium text-ink">
                <Price value={subtotal} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Shipping</dt>
              <dd className={cn('font-medium', shipping === 0 ? 'text-success' : 'text-ink')}>
                {shipping === 0 ? 'FREE' : <Price value={shipping} />}
              </dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base">
              <dt className="font-semibold text-ink">Total</dt>
              <dd className="font-semibold text-ink">
                <Price value={total} />
              </dd>
            </div>
          </dl>
          <Button type="submit" loading={isSubmitting} className="mt-5 w-full">
            {!isSubmitting && <Check className="size-4" aria-hidden="true" />}
            {isSubmitting ? 'Placing order…' : 'Place order'}
          </Button>
          <p className="mt-3 text-center text-xs text-muted">
            By placing this order you agree this is a demo checkout.
          </p>
        </aside>
      </form>
    </div>
  )
}
