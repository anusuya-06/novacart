import { ChevronRight, Package } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../services/api'
import { fetchMyOrders } from '../services/orderService'
import type { OrderStatus, OrderSummary, Paginated } from '../types'
import { ORDER_STATUS_LABEL } from '../utils/orderStatus'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { PageHeader } from '../layouts/AccountLayout'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { Pagination } from '../components/Pagination'
import { Price } from '../components/Price'
import { SafeImage } from '../components/SafeImage'
import { StatusBadge } from '../components/StatusBadge'
import { TableSkeleton } from '../components/Skeletons'
import { buttonStyles } from '../components/ui/Button'
import { Select } from '../components/ui/Select'

const STATUS_VALUES = Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]

export function OrdersPage() {
  useDocumentTitle('My orders')

  const [data, setData] = useState<Paginated<OrderSummary> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<OrderStatus | ''>('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchMyOrders({ page, limit: 10, ...(status ? { status } : {}) })
      .then((result) => {
        if (cancelled) return
        setData(result)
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
  }, [page, status, reload])

  const handleStatusChange = (value: string): void => {
    setStatus(value as OrderStatus | '')
    setPage(1)
  }

  return (
    <div>
      <PageHeader title="My orders" description="Track and review your orders" />

      <div className="mb-4">
        <Select
          label="Status"
          value={status}
          onChange={(event) => handleStatusChange(event.target.value)}
          className="w-full sm:w-56"
        >
          <option value="">All statuses</option>
          {STATUS_VALUES.map((value) => (
            <option key={value} value={value}>
              {ORDER_STATUS_LABEL[value]}
            </option>
          ))}
        </Select>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => setReload((current) => current + 1)} />
      ) : loading && !data ? (
        <TableSkeleton rows={6} columns={5} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={<Package className="size-8" aria-hidden="true" />}
          title="No orders yet"
          description="When you place an order it will show up here."
          action={
            <Link to="/products" className={buttonStyles('primary')}>
              Start shopping
            </Link>
          }
        />
      ) : data ? (
        <div className="flex flex-col gap-3">
          {data.items.map((order) => (
            <Link
              key={order.id}
              to={`/account/orders/${order.id}`}
              className="card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 transition-base hover:shadow-lift"
            >
              <SafeImage
                src={order.thumbnail ?? ''}
                alt={`Order ${order.reference} thumbnail`}
                className="size-12 shrink-0 rounded-btn border border-line"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{order.reference}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {new Date(order.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })} ·{' '}
                  {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
                </p>
              </div>
              <Price value={order.total} className="text-sm font-medium text-ink" />
              <StatusBadge status={order.status} />
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          ))}
        </div>
      ) : null}

      {data && !error && (
        <Pagination page={page} totalPages={data.totalPages} onChange={setPage} className="mt-6" />
      )}
    </div>
  )
}
