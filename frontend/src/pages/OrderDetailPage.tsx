import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../services/api'
import { cancelOrder, fetchOrder } from '../services/orderService'
import type { Order } from '../types'
import { PAYMENT_METHOD_LABEL, canCustomerCancel } from '../utils/orderStatus'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useToast } from '../context/ToastContext'
import { Badge } from '../components/ui/Badge'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorState } from '../components/ErrorState'
import { OrderTimeline } from '../components/OrderTimeline'
import { Price } from '../components/Price'
import { SafeImage } from '../components/SafeImage'
import { Skeleton } from '../components/Skeletons'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/Button'

function OrderSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-5 w-36" />
      <div className="card flex flex-col gap-3 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="card flex flex-col gap-3 p-6">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  )
}

export function OrderDetailPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const toast = useToast()

  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const placed = searchParams.get('placed') === '1'

  useDocumentTitle(order ? `Order ${order.reference}` : 'Order')

  useEffect(() => {
    let cancelled = false
    if (!id) {
      setError('Order not found.')
      setLoading(false)
      return
    }
    setLoading(true)
    fetchOrder(id)
      .then(({ order: fetched }) => {
        if (cancelled) return
        setOrder(fetched)
        setError('')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, reload])

  const refetch = (): void => setReload((current) => current + 1)

  const handleCancel = async (): Promise<void> => {
    if (!id) return
    setCancelling(true)
    try {
      await cancelOrder(id)
      toast.success('Order cancelled')
      setDialogOpen(false)
      refetch()
    } catch (err) {
      setDialogOpen(false)
      toast.error(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setCancelling(false)
    }
  }

  if (loading && !order) return <OrderSkeleton />

  if (error || !order) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorState message={error || 'Order not found.'} onRetry={refetch} />
        <div className="flex justify-center">
          <Link
            to="/account/orders"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-btn border border-line bg-surface px-4 text-sm font-medium text-ink transition-base hover:bg-page"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to orders
          </Link>
        </div>
      </div>
    )
  }

  const paymentTone = order.paymentStatus === 'PAID' ? 'success' : 'warning'
  const paymentLabel = order.paymentStatus === 'PAID' ? 'Paid' : 'Pending'

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/account/orders"
        className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-muted transition-base hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to orders
      </Link>

      {placed && (
        <div className="flex items-start gap-3 rounded-card border border-success/25 bg-success/10 p-4 text-success">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">Order placed successfully</p>
            <p className="mt-0.5 text-sm">Thanks! We&apos;ve received your order.</p>
          </div>
        </div>
      )}

      <div className="card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-ink">{order.reference}</h1>
              <StatusBadge status={order.status} />
            </div>
            <p className="text-sm text-muted">
              {new Date(order.createdAt).toLocaleString('en-IN', {
                dateStyle: 'full',
                timeStyle: 'short',
              })}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>{PAYMENT_METHOD_LABEL[order.paymentMethod]}</span>
              <Badge tone={paymentTone}>{paymentLabel}</Badge>
            </div>
          </div>
          {canCustomerCancel(order.status) && (
            <Button variant="danger" onClick={() => setDialogOpen(true)}>
              Cancel order
            </Button>
          )}
        </div>
      </div>

      <section className="card p-4 sm:p-6">
        <h2 className="text-base font-semibold tracking-tight text-ink">Items</h2>
        <ul className="mt-2">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-4 border-b border-line py-4 first:pt-2 last:border-0 last:pb-0"
            >
              <SafeImage
                src={item.imageUrl ?? ''}
                alt={item.name}
                className="size-14 shrink-0 rounded-btn border border-line"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                <p className="mt-0.5 text-sm text-muted">
                  <Price value={item.price} />
                </p>
              </div>
              <span className="w-16 shrink-0 text-sm text-muted sm:w-20">Qty {item.quantity}</span>
              <span className="w-24 shrink-0 text-right text-sm font-medium text-ink sm:w-28">
                <Price value={item.lineTotal} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-ink">Shipping address</h2>
          <div className="mt-3 flex flex-col gap-1 text-sm text-muted">
            <p className="font-medium text-ink">{order.shippingAddress.fullName}</p>
            <p>{order.shippingAddress.phone}</p>
            <p>{order.shippingAddress.line1}</p>
            {order.shippingAddress.line2 && <p>{order.shippingAddress.line2}</p>}
            <p>
              {order.shippingAddress.city}, {order.shippingAddress.state}{' '}
              {order.shippingAddress.postalCode}
            </p>
          </div>
        </section>

        <section className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-ink">Totals</h2>
          <dl className="mt-3 flex flex-col gap-2 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="text-ink">
                <Price value={order.subtotal} />
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Shipping</dt>
              <dd>
                {order.shipping === 0 ? (
                  <span className="font-medium text-success">FREE</span>
                ) : (
                  <Price value={order.shipping} className="text-ink" />
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-2">
              <dt className="font-semibold text-ink">Total</dt>
              <dd>
                <Price value={order.total} className="font-semibold" />
              </dd>
            </div>
          </dl>
        </section>

        <section className="card p-4 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-ink">Order status</h2>
          <OrderTimeline order={order} className="mt-4" />
        </section>
      </div>

      <ConfirmDialog
        open={dialogOpen}
        title="Cancel this order?"
        description="This will cancel the order and restore stock. This cannot be undone."
        confirmLabel="Cancel order"
        destructive
        loading={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setDialogOpen(false)}
      />
    </div>
  )
}
