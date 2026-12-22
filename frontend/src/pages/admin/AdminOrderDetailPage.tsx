import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorState } from '../../components/ErrorState'
import { OrderTimeline } from '../../components/OrderTimeline'
import { Price } from '../../components/Price'
import { SafeImage } from '../../components/SafeImage'
import { StatusBadge } from '../../components/StatusBadge'
import { TableSkeleton } from '../../components/Skeletons'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { Textarea } from '../../components/ui/Textarea'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { ApiError } from '../../services/api'
import { fetchAdminOrder, updateOrderStatus, type AdminOrderDetail } from '../../services/adminService'
import type { OrderStatus } from '../../types'
import { nextStatuses, ORDER_STATUS_LABEL } from '../../utils/orderStatus'

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AdminOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  useDocumentTitle(id ? `Order #${id}` : 'Order')
  const toast = useToast()

  const [order, setOrder] = useState<AdminOrderDetail | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<OrderStatus | ''>('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => {
    if (!id) return
    setLoading(true)
    setError('')
    fetchAdminOrder(id)
      .then((res) => {
        setOrder(res.order)
        const next = nextStatuses(res.order.status)
        setStatus(next[0] ?? '')
      })
      .catch((err: unknown) =>
        setError(err instanceof ApiError ? err.message : 'Could not load the order.'),
      )
      .finally(() => setLoading(false))
  }

  useEffect(load, [id])

  const nextOptions = order ? nextStatuses(order.status) : []

  const onUpdate = async () => {
    if (!order || !status) return
    setSaving(true)
    try {
      const res = await updateOrderStatus(order.id, status, note.trim() || undefined)
      setOrder({ ...res.order, customer: order.customer })
      setNote('')
      const next = nextStatuses(res.order.status)
      setStatus(next[0] ?? '')
      toast.success(`Order marked as ${ORDER_STATUS_LABEL[status].toLowerCase()}`)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update status.')
    } finally {
      setSaving(false)
    }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (loading || !order) return <TableSkeleton rows={6} columns={4} />

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          to="/admin/orders"
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted transition-base hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to orders
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Order</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              {order.reference}
            </h1>
            <p className="mt-1 text-sm text-muted">Placed {formatDate(order.createdAt)}</p>
          </div>
          <StatusBadge status={order.status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Items</h2>
            <ul className="mt-4 divide-y divide-line">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center gap-4 py-3">
                  <SafeImage
                    src={item.imageUrl ?? ''}
                    alt={item.name}
                    className="size-14 shrink-0 rounded-btn border border-line"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                    <p className="text-xs text-muted">
                      {item.quantity} × <Price value={item.price} />
                    </p>
                  </div>
                  <p className="text-sm font-medium text-ink">
                    <Price value={item.lineTotal} />
                  </p>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span>
                  <Price value={order.subtotal} />
                </span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Shipping</span>
                <span>{order.shipping === 0 ? 'Free' : <Price value={order.shipping} />}</span>
              </div>
              <div className="flex justify-between font-semibold text-ink">
                <span>Total</span>
                <span>
                  <Price value={order.total} />
                </span>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Status timeline</h2>
            <div className="mt-4">
              <OrderTimeline order={order} />
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Customer</h2>
            {order.customer ? (
              <dl className="mt-3 space-y-2 text-sm">
                <div>
                  <dt className="text-muted">Name</dt>
                  <dd className="font-medium text-ink">{order.customer.name}</dd>
                </div>
                <div>
                  <dt className="text-muted">Email</dt>
                  <dd className="text-ink">{order.customer.email}</dd>
                </div>
                {order.customer.phone && (
                  <div>
                    <dt className="text-muted">Phone</dt>
                    <dd className="text-ink">{order.customer.phone}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-3 text-sm text-muted">Customer details unavailable.</p>
            )}
            <div className="mt-4 border-t border-line pt-4">
              <p className="text-xs uppercase tracking-wide text-muted">Shipping address</p>
              <address className="mt-2 not-italic text-sm text-ink">
                <p className="font-medium">{order.shippingAddress.fullName}</p>
                <p className="text-muted">{order.shippingAddress.phone}</p>
                <p className="mt-1 text-muted">
                  {order.shippingAddress.line1}
                  {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''}
                  <br />
                  {order.shippingAddress.city}, {order.shippingAddress.state} –{' '}
                  {order.shippingAddress.postalCode}
                </p>
              </address>
            </div>
            <div className="mt-4 border-t border-line pt-4 text-sm">
              <p className="text-muted">
                Payment: <span className="font-medium text-ink">{order.paymentMethod}</span>{' '}
                <span className="text-muted">({order.paymentStatus})</span>
              </p>
            </div>
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Update status</h2>
            {nextOptions.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                This order is {ORDER_STATUS_LABEL[order.status].toLowerCase()} and cannot be
                changed.
              </p>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                <Select
                  label="New status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                >
                  {nextOptions.map((s) => (
                    <option key={s} value={s}>
                      {ORDER_STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
                <Textarea
                  label="Note (optional)"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Visible in the order timeline"
                />
                <Button type="button" onClick={onUpdate} disabled={saving || !status}>
                  {saving ? 'Updating…' : 'Update status'}
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
