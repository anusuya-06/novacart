import { ArchiveRestore, Pencil, Plus, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { Pagination } from '../../components/Pagination'
import { Price } from '../../components/Price'
import { SafeImage } from '../../components/SafeImage'
import { StockBadge } from '../../components/StockBadge'
import { TableSkeleton } from '../../components/Skeletons'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Textarea } from '../../components/ui/Textarea'
import { useToast } from '../../context/ToastContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { PageHeader } from '../../layouts/AccountLayout'
import { ApiError } from '../../services/api'
import {
  archiveProduct,
  createAdminProduct,
  fetchAdminProducts,
  fetchCategories,
  restoreProduct,
  updateAdminProduct,
  type AdminProductListItem,
} from '../../services/productService'
import type { Category, Paginated } from '../../types'

const schema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(120),
  description: z.string().trim().min(10, 'Description must be at least 10 characters'),
  price: z.coerce.number().min(0, 'Price cannot be negative'),
  stock: z.coerce.number().int().min(0, 'Stock cannot be negative'),
  categoryId: z.coerce.number().int().positive('Choose a category'),
  imageUrl: z.string().trim().optional().or(z.literal('')),
  featured: z.boolean(),
})

type FormValues = z.input<typeof schema>

const EMPTY: FormValues = {
  name: '',
  description: '',
  price: 0,
  stock: 0,
  categoryId: 0,
  imageUrl: '',
  featured: false,
}

function toPayload(v: FormValues) {
  return {
    name: v.name.trim(),
    description: v.description.trim(),
    price: Number(v.price),
    stock: Number(v.stock),
    categoryId: Number(v.categoryId),
    imageUrl: v.imageUrl?.trim() || undefined,
    featured: Boolean(v.featured),
  }
}

export function AdminProductsPage() {
  useDocumentTitle('Products')
  const toast = useToast()

  const [data, setData] = useState<Paginated<AdminProductListItem> | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [category, setCategory] = useState('')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [reload, setReload] = useState(0)

  const [editing, setEditing] = useState<AdminProductListItem | null | 'new'>(null)
  const [confirm, setConfirm] = useState<{ id: number; name: string; active: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [toggling, setToggling] = useState<number | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  })

  useEffect(() => {
    fetchCategories()
      .then((r) => setCategories(r.items))
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchAdminProducts({
      page,
      limit: 10,
      ...(search ? { search } : {}),
      ...(category ? { category } : {}),
      ...(includeArchived ? { includeArchived: true } : {}),
    })
      .then((res) => {
        if (cancelled) return
        setData(res)
        setError('')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : 'Could not load products.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [page, search, category, includeArchived, reload])

  const openCreate = () => {
    form.reset(EMPTY)
    setEditing('new')
  }

  const openEdit = (p: AdminProductListItem) => {
    form.reset({
      name: p.name,
      description: p.description ?? '',
      price: p.price,
      stock: p.stock,
      categoryId: p.category.id,
      imageUrl: p.imageUrl ?? '',
      featured: p.featured,
    })
    setEditing(p)
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    try {
      if (editing === 'new') {
        await createAdminProduct(toPayload(values))
        toast.success('Product created')
      } else if (editing) {
        await updateAdminProduct(editing.id, toPayload(values))
        toast.success('Product updated')
      }
      setEditing(null)
      setReload((n) => n + 1)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the product.')
    } finally {
      setSaving(false)
    }
  })

  const doToggle = async () => {
    if (!confirm) return
    setToggling(confirm.id)
    try {
      if (confirm.active) {
        await archiveProduct(confirm.id)
        toast.success('Product archived')
      } else {
        await restoreProduct(confirm.id)
        toast.success('Product restored')
      }
      setConfirm(null)
      setReload((n) => n + 1)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action failed.')
    } finally {
      setToggling(null)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Products" description="Create, edit, and archive catalog items" />
        <Button type="button" onClick={openCreate} className="mt-1">
          <Plus className="size-4" aria-hidden="true" />
          New product
        </Button>
      </div>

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
            placeholder="Name or SKU"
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
          label="Category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value)
            setPage(1)
          }}
          className="sm:w-48"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
        <label className="mb-2 flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked)
              setPage(1)
            }}
            className="size-4 rounded border-line text-accent focus-ring"
          />
          Show archived
        </label>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : loading && !data ? (
        <TableSkeleton rows={8} columns={6} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          title="No products found"
          description="Try adjusting your filters, or create a new product."
          action={
            <Button type="button" onClick={openCreate}>
              Create product
            </Button>
          }
        />
      ) : data ? (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-b border-line">
                {['Product', 'Category', 'Price', 'Stock', 'Status', 'Actions'].map((h) => (
                  <th key={h} className="px-4 py-3 text-xs uppercase tracking-wide text-muted">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id} className="border-t border-line hover:bg-page/60">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <SafeImage
                        src={p.imageUrl ?? ''}
                        alt={p.name}
                        className="size-10 shrink-0 rounded-btn border border-line"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{p.name}</p>
                        <p className="text-xs text-muted">{p.sku ?? `#${p.id}`}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted">{p.category.name}</td>
                  <td className="px-4 py-3 text-sm text-ink">
                    <Price value={p.price} />
                  </td>
                  <td className="px-4 py-3">
                    <StockBadge stock={p.stock} />
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={p.isActive ? 'success' : 'neutral'}>
                      {p.isActive ? 'Active' : 'Archived'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex size-9 items-center justify-center rounded-btn border border-line text-muted transition-base hover:bg-page hover:text-ink"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={toggling === p.id}
                        onClick={() => setConfirm({ id: p.id, name: p.name, active: p.isActive })}
                        className="inline-flex size-9 items-center justify-center rounded-btn border border-line text-muted transition-base hover:bg-page hover:text-ink disabled:opacity-50"
                        aria-label={p.isActive ? `Archive ${p.name}` : `Restore ${p.name}`}
                        title={p.isActive ? 'Archive' : 'Restore'}
                      >
                        <ArchiveRestore className="size-4" aria-hidden="true" />
                      </button>
                    </div>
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

      {editing !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing === 'new' ? 'Create product' : 'Edit product'}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-card border border-line bg-surface p-6 shadow-lift">
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="text-xl font-semibold tracking-tight text-ink">
                {editing === 'new' ? 'New product' : 'Edit product'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="inline-flex size-9 items-center justify-center rounded-btn border border-line text-muted hover:bg-page hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input label="Name" {...form.register('name')} error={form.formState.errors.name?.message} />
              </div>
              <div className="sm:col-span-2">
                <Textarea
                  label="Description"
                  rows={4}
                  {...form.register('description')}
                  error={form.formState.errors.description?.message}
                />
              </div>
              <Input
                label="Price (₹)"
                type="number"
                step="0.01"
                min="0"
                {...form.register('price')}
                error={form.formState.errors.price?.message}
              />
              <Input
                label="Stock"
                type="number"
                min="0"
                {...form.register('stock')}
                error={form.formState.errors.stock?.message}
              />
              <Select
                label="Category"
                {...form.register('categoryId')}
                error={form.formState.errors.categoryId?.message}
              >
                <option value={0}>Select a category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Image URL"
                placeholder="https://…"
                {...form.register('imageUrl')}
                error={form.formState.errors.imageUrl?.message}
              />
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-muted">
                <input
                  type="checkbox"
                  {...form.register('featured')}
                  className="size-4 rounded border-line text-accent focus-ring"
                />
                Featured product
              </label>
              <div className="sm:col-span-2 mt-2 flex justify-end gap-3">
                <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editing === 'new' ? 'Create product' : 'Save changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.active ? 'Archive product' : 'Restore product'}
        description={
          confirm?.active
            ? `"${confirm?.name ?? ''}" will be hidden from the storefront. You can restore it later.`
            : `"${confirm?.name ?? ''}" will be visible in the storefront again.`
        }
        confirmLabel={confirm?.active ? 'Archive' : 'Restore'}
        destructive={confirm?.active ?? false}
        loading={toggling !== null}
        onConfirm={doToggle}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
