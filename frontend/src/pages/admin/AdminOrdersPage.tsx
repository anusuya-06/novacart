import { ChevronRight, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { Pagination } from '../../components/Pagination'
import { Price } from '../../components/Price'
import { StatusBadge } from '../../components/StatusBadge'
import { TableSkeleton } from '../../components/Skeletons'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { PageHeader } from '../../layouts/AccountLayout'
import { ApiError } from '../../services/api'
import { fetchAdminOrders } from '../../services/adminService'
import type { AdminOrderSummary, OrderStatus, Paginated } from '../../types'
import { ORDER_STATUS_LABEL } from '../../utils/orderStatus'

const STATUS_VALUES = Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminOrdersPage() {
  useDocumentTitle('Orders')
  const [data, setData] = useState<Paginated<AdminOrderSummary> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<OrderStatus | ''>('')
  const [search, setSearch] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchAdminOrders({
      page,
      limit: 10,
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
    })
      .then((res) => {
        if (cancelled) return
        setData(res)
        setError('')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : 'Could not load orders.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [page, status, search, reload])

  return (
    <div>
      <PageHeader title="Orders" description="Review and manage customer orders" />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setPage(1)
            setSearch(searchDraft.trim())
          }}
        >
          <Input
            label="Search"
            placeholder="Reference, customer name or email"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            className="w-full"
          />
          <Button type="submit" variant="secondary" className="mt-6 shrink-0">
            <Search className="size-4" aria-hidden="true" />
            Search
          </Button>
        </form>
        <Select
          label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus | '')
            setPage(1)
          }}
          className="sm:w-48"
        >
          <option value="">All statuses</option>
          {STATUS_VALUES.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : loading && !data ? (
        <TableSkeleton rows={8} columns={6} />
      ) : data && data.items.length === 0 ? (
        <EmptyState title="No orders found" description="Try a different status or search term." />
      ) : data ? (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[780px] text-left">
            <thead>
              <tr className="border-b border-line">
                {['Reference', 'Customer', 'Date', 'Items', 'Total', 'Status', ''].map((h, i) => (
                  <th key={i} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">
                    {h || <span className="sr-only">View</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map((order) => (
                <tr key={order.id} className="border-t border-line hover:bg-page/60">
                  <td className="px-4 py-3 text-sm font-medium text-ink">{order.reference}</td>
                  <td className="px-4 py-3 text-sm">
                    <p className="font-medium text-ink">{order.customer.name}</p>
                    <p className="text-xs text-muted">{order.customer.email}</p>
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
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/admin/orders/${order.id}`}
                      aria-label={`View order ${order.reference}`}
                      className="inline-flex size-9 items-center justify-center rounded-btn border border-line bg-surface text-muted transition-base hover:bg-page hover:text-ink"
                    >
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {data && !error && (
        <Pagination page={page} totalPages={data.totalPages} onChange={setPage} className="mt-6" />
      )}
    </div>
  )
}
