import { ChevronRight, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { Pagination } from '../../components/Pagination'
import { Price } from '../../components/Price'
import { TableSkeleton } from '../../components/Skeletons'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { PageHeader } from '../../layouts/AccountLayout'
import { ApiError } from '../../services/api'
import { fetchAdminCustomers } from '../../services/adminService'
import type { AdminCustomer, Paginated } from '../../types'

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminCustomersPage() {
  useDocumentTitle('Customers')
  const [data, setData] = useState<Paginated<AdminCustomer> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchAdminCustomers({ page, limit: 10, ...(search ? { search } : {}) })
      .then((res) => {
        if (cancelled) return
        setData(res)
        setError('')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : 'Could not load customers.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [page, search, reload])

  return (
    <div>
      <PageHeader title="Customers" description="View registered customers and their activity" />

      <form
        className="mb-4 flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setSearch(searchDraft.trim())
        }}
      >
        <Input
          label="Search"
          placeholder="Name or email"
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          className="w-full"
        />
        <Button type="submit" variant="secondary" className="mt-6 shrink-0">
          <Search className="size-4" aria-hidden="true" />
          Search
        </Button>
      </form>

      {error ? (
        <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : loading && !data ? (
        <TableSkeleton rows={8} columns={5} />
      ) : data && data.items.length === 0 ? (
        <EmptyState title="No customers found" description="Try a different search." />
      ) : data ? (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-line">
                {['Customer', 'Phone', 'Joined', 'Orders', 'Total spent', ''].map((h, i) => (
                  <th key={i} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">
                    {h || <span className="sr-only">View</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} className="border-t border-line hover:bg-page/60">
                  <td className="px-4 py-3 text-sm">
                    <p className="font-medium text-ink">{c.name}</p>
                    <p className="text-xs text-muted">{c.email}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted">{c.phone ?? '—'}</td>
                  <td className="px-4 py-3 text-sm tabular-nums text-muted">
                    {formatDate(c.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-sm tabular-nums text-ink">{c.orderCount}</td>
                  <td className="px-4 py-3 text-sm text-ink">
                    <Price value={c.totalSpent} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/admin/customers/${c.id}`}
                      aria-label={`View ${c.name}`}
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
