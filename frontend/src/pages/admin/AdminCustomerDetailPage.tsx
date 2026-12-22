import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorState } from '../../components/ErrorState'
import { Price } from '../../components/Price'
import { StatusBadge } from '../../components/StatusBadge'
import { TableSkeleton } from '../../components/Skeletons'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { ApiError } from '../../services/api'
import { fetchAdminCustomer } from '../../services/adminService'
import type { AdminCustomerDetail } from '../../types'

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminCustomerDetailPage() {
  const { id } = useParams<{ id: string }>()
  useDocumentTitle('Customer')
  const [data, setData] = useState<AdminCustomerDetail | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = () => {
    if (!id) return
    setLoading(true)
    setError('')
    fetchAdminCustomer(id)
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof ApiError ? err.message : 'Could not load the customer.'),
      )
      .finally(() => setLoading(false))
  }

  useEffect(load, [id])

  if (error) return <ErrorState message={error} onRetry={load} />
  if (loading || !data) return <TableSkeleton rows={6} columns={4} />

  const totalSpent =
    data.stats?.totalSpent ??
    data.orders.reduce((sum, o) => (o.status === 'CANCELLED' ? sum : sum + o.total), 0)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          to="/admin/customers"
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted transition-base hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to customers
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{data.user.name}</h1>
        <p className="mt-1 text-sm text-muted">{data.user.email}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-card border border-line bg-surface p-5">
          <p className="text-xs uppercase tracking-wide text-muted">Phone</p>
          <p className="mt-2 text-sm font-medium text-ink">{data.user.phone ?? '—'}</p>
        </div>
        <div className="rounded-card border border-line bg-surface p-5">
          <p className="text-xs uppercase tracking-wide text-muted">Orders</p>
          <p className="mt-2 text-2xl font-semibold text-ink">
            {data.stats?.orderCount ?? data.orders.length}
          </p>
        </div>
        <div className="rounded-card border border-line bg-surface p-5">
          <p className="text-xs uppercase tracking-wide text-muted">Total spent</p>
          <p className="mt-2 text-2xl font-semibold text-ink">
            <Price value={totalSpent} />
          </p>
        </div>
      </div>

      <section className="rounded-card border border-line bg-surface">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Order history</h2>
        </div>
        {data.orders.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">No orders yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-line">
                  {['Reference', 'Date', 'Items', 'Total', 'Status'].map((h) => (
                    <th key={h} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.orders.map((order) => (
                  <tr key={order.id} className="border-t border-line hover:bg-page/60">
                    <td className="px-4 py-3 text-sm font-medium">
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="text-accent hover:text-accent-hover"
                      >
                        {order.reference}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm tabular-nums text-muted">
                      {formatDate(order.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted">{order.itemCount}</td>
                    <td className="px-4 py-3 text-sm text-ink">
                      <Price value={order.total} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={order.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
