import {
  ChevronRight,
  CircleCheckBig,
  Clock3,
  IndianRupee,
  Package,
  ShoppingCart,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ErrorState } from '../../components/ErrorState'
import { Price } from '../../components/Price'
import { SafeImage } from '../../components/SafeImage'
import { StatusBadge } from '../../components/StatusBadge'
import { StockBadge } from '../../components/StockBadge'
import { TableSkeleton } from '../../components/Skeletons'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { PageHeader } from '../../layouts/AccountLayout'
import { fetchDashboard } from '../../services/adminService'
import type { AdminDashboard } from '../../types'
import { cn } from '../../utils/cn'
import { formatINR } from '../../utils/currency'
import { productImageSrc } from '../../utils/images'

const thClass = 'px-4 py-3 text-xs uppercase tracking-wide text-muted'

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminDashboardPage() {
  useDocumentTitle('Dashboard')
  const [data, setData] = useState<AdminDashboard | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    setData(null)
    fetchDashboard()
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Could not load the dashboard.'),
      )
  }

  useEffect(load, [])

  const totals = data?.totals

  const stats = totals
    ? [
        {
          label: 'Products',
          value: totals.products.toLocaleString('en-IN'),
          icon: Package,
          tint: 'bg-accent/10 text-accent',
        },
        {
          label: 'Customers',
          value: totals.customers.toLocaleString('en-IN'),
          icon: Users,
          tint: 'bg-accent/10 text-accent',
        },
        {
          label: 'Orders',
          value: totals.orders.toLocaleString('en-IN'),
          icon: ShoppingCart,
          tint: 'bg-accent/10 text-accent',
        },
        {
          label: 'Pending',
          value: totals.pendingOrders.toLocaleString('en-IN'),
          icon: Clock3,
          tint: 'bg-warning/10 text-warning',
        },
        {
          label: 'Delivered',
          value: totals.deliveredOrders.toLocaleString('en-IN'),
          icon: CircleCheckBig,
          tint: 'bg-success/10 text-success',
        },
        {
          label: 'Revenue',
          value: formatINR(totals.revenue),
          icon: IndianRupee,
          tint: 'bg-accent/10 text-accent',
        },
      ]
    : []

  return (
    <div>
      <PageHeader title="Dashboard" description="Overview of your store" />

      {error && <ErrorState message={error} onRetry={load} />}
      {!error && data === null && <TableSkeleton rows={3} columns={6} />}

      {!error && data !== null && totals && (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-card border border-line bg-surface p-5 transition-base hover:shadow-lift"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'flex size-10 items-center justify-center rounded-btn',
                      stat.tint,
                    )}
                  >
                    <stat.icon className="size-5" aria-hidden="true" />
                  </span>
                  <p className="text-xs uppercase tracking-wide text-muted">{stat.label}</p>
                </div>
                <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-card border border-line bg-surface transition-base hover:shadow-lift">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 className="text-lg font-semibold tracking-tight text-ink">Recent orders</h2>
                <Link
                  to="/admin/orders"
                  className="text-sm font-medium text-accent transition-base hover:text-accent-hover"
                >
                  View all
                </Link>
              </div>
              {data.recentOrders.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">No orders yet</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left">
                    <thead>
                      <tr className="border-b border-line">
                        <th scope="col" className={thClass}>
                          Reference
                        </th>
                        <th scope="col" className={thClass}>
                          Customer
                        </th>
                        <th scope="col" className={thClass}>
                          Date
                        </th>
                        <th scope="col" className={thClass}>
                          Total
                        </th>
                        <th scope="col" className={thClass}>
                          Status
                        </th>
                        <th scope="col" className={thClass}>
                          <span className="sr-only">View</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentOrders.map((order) => (
                        <tr key={order.id} className="border-t border-line hover:bg-page/60">
                          <td className="px-4 py-3 text-sm font-medium text-ink">
                            {order.reference}
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <p className="font-medium text-ink">{order.customer.name}</p>
                            <p className="text-xs text-muted">{order.customer.email}</p>
                          </td>
                          <td className="px-4 py-3 text-sm tabular-nums text-muted">
                            {formatDate(order.createdAt)}
                          </td>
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
              )}
            </section>

            <section className="rounded-card border border-line bg-surface transition-base hover:shadow-lift">
              <div className="border-b border-line px-4 py-3">
                <h2 className="text-lg font-semibold tracking-tight text-ink">Low stock</h2>
              </div>
              {data.lowStock.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">All products have healthy stock</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.lowStock.map((product) => (
                    <li key={product.id} className="flex items-center gap-3 px-4 py-3">
                      <SafeImage
                        src={productImageSrc(product)}
                        alt={product.name}
                        className="size-10 shrink-0 rounded-btn border border-line"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                        {product.name}
                      </span>
                      <StockBadge stock={product.stock} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
