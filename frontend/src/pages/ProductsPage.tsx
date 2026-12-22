import { PackageSearch, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { Pagination } from '../components/Pagination'
import { ProductCard } from '../components/ProductCard'
import { ProductGridSkeleton } from '../components/Skeletons'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Select } from '../components/ui/Select'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { fetchCategories, fetchProducts } from '../services/productService'
import type { Category, Paginated, ProductListItem, SortOption } from '../types'
import { cn } from '../utils/cn'

const SORT_OPTIONS: Array<{ value: SortOption | ''; label: string }> = [
  { value: '', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
]

interface ActiveFilter {
  key: string
  label: string
  onClear: () => void
}

export function ProductsPage() {
  useDocumentTitle('Products')
  const [searchParams, setSearchParams] = useSearchParams()

  const search = searchParams.get('search') ?? ''
  const category = searchParams.get('category') ?? ''
  const minPriceParam = searchParams.get('minPrice') ?? ''
  const maxPriceParam = searchParams.get('maxPrice') ?? ''
  const sortParam = (searchParams.get('sort') ?? '') as SortOption | ''
  const featuredOnly = searchParams.get('featured') === 'true'
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1)

  const [searchInput, setSearchInput] = useState(search)
  const [minInput, setMinInput] = useState(minPriceParam)
  const [maxInput, setMaxInput] = useState(maxPriceParam)

  useEffect(() => setSearchInput(search), [search])
  useEffect(() => setMinInput(minPriceParam), [minPriceParam])
  useEffect(() => setMaxInput(maxPriceParam), [maxPriceParam])

  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Paginated<ProductListItem> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const updateParams = (patch: Record<string, string | null>) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') next.delete(key)
        else next.set(key, value)
      }
      if (!('page' in patch)) next.delete('page')
      return next
    })
  }

  const clearAll = () => {
    setSearchInput('')
    setMinInput('')
    setMaxInput('')
    setSearchParams(new URLSearchParams())
  }

  const queryKey = JSON.stringify({
    search,
    category,
    minPrice: minPriceParam,
    maxPrice: maxPriceParam,
    sort: sortParam,
    featuredOnly,
    page,
  })

  useEffect(() => {
    let cancelled = false
    setProducts(null)
    setError(null)
    fetchProducts({
      search: search || undefined,
      category: category || undefined,
      minPrice: minPriceParam === '' ? undefined : Number(minPriceParam),
      maxPrice: maxPriceParam === '' ? undefined : Number(maxPriceParam),
      sort: sortParam || undefined,
      featured: featuredOnly || undefined,
      page,
      limit: 12,
    })
      .then((result) => {
        if (!cancelled) setProducts(result)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load products.')
      })
    return () => {
      cancelled = true
    }
  }, [queryKey, reloadKey])

  useEffect(() => {
    fetchCategories()
      .then(({ items }) => setCategories(items))
      .catch(() => setCategories([]))
  }, [])

  const submitSearch = (event: FormEvent) => {
    event.preventDefault()
    updateParams({ search: searchInput.trim() })
  }

  const submitPrices = (event: FormEvent) => {
    event.preventDefault()
    updateParams({
      minPrice: minInput.trim() === '' ? null : minInput.trim(),
      maxPrice: maxInput.trim() === '' ? null : maxInput.trim(),
    })
  }

  const activeFilters = useMemo<ActiveFilter[]>(() => {
    const filters: ActiveFilter[] = []
    if (search) {
      filters.push({
        key: 'search',
        label: `Search: ${search}`,
        onClear: () => {
          setSearchInput('')
          updateParams({ search: null })
        },
      })
    }
    if (category) {
      const match = categories.find((item) => item.slug === category)
      filters.push({
        key: 'category',
        label: `Category: ${match?.name ?? category}`,
        onClear: () => updateParams({ category: null }),
      })
    }
    if (minPriceParam || maxPriceParam) {
      filters.push({
        key: 'price',
        label: `Price: ${minPriceParam ? `₹${minPriceParam}` : '₹0'} – ${maxPriceParam ? `₹${maxPriceParam}` : 'any'}`,
        onClear: () => {
          setMinInput('')
          setMaxInput('')
          updateParams({ minPrice: null, maxPrice: null })
        },
      })
    }
    if (featuredOnly) {
      filters.push({
        key: 'featured',
        label: 'Featured only',
        onClear: () => updateParams({ featured: null }),
      })
    }
    return filters
  }, [search, category, categories, minPriceParam, maxPriceParam, featuredOnly])

  return (
    <div className="container-page py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">All products</h1>
        <p className="mt-1 text-sm text-muted" aria-live="polite">
          {products
            ? `${products.total} product${products.total === 1 ? '' : 's'} found`
            : 'Loading products…'}
        </p>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
        {/* Filters */}
        <aside className="lg:w-64 lg:shrink-0">
          <form onSubmit={submitSearch} className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="h-10 w-full rounded-btn border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted/70 transition-base focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </form>

          <div className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Category</h2>
            <div className="mt-3 flex flex-col gap-1">
              <label className="flex cursor-pointer items-center gap-2 rounded-btn px-2 py-1.5 text-sm text-ink transition-base hover:bg-surface">
                <input
                  type="radio"
                  name="category"
                  checked={category === ''}
                  onChange={() => updateParams({ category: null })}
                  className="size-4 accent-[#2563EB]"
                />
                All categories
              </label>
              {categories.map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-btn px-2 py-1.5 text-sm text-ink transition-base hover:bg-surface"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="category"
                      checked={category === item.slug}
                      onChange={() => updateParams({ category: item.slug })}
                      className="size-4 accent-[#2563EB]"
                    />
                    {item.name}
                  </span>
                  <span className="text-xs text-muted">{item.productCount}</span>
                </label>
              ))}
              {categories.length === 0 && <p className="px-2 text-sm text-muted">Loading…</p>}
            </div>
          </div>

          <form onSubmit={submitPrices} className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Price (₹)</h2>
            <div className="mt-3 flex items-center gap-2">
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                value={minInput}
                onChange={(event) => setMinInput(event.target.value)}
                placeholder="Min"
                aria-label="Minimum price"
                className="h-10"
              />
              <span className="text-muted" aria-hidden="true">
                –
              </span>
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                value={maxInput}
                onChange={(event) => setMaxInput(event.target.value)}
                placeholder="Max"
                aria-label="Maximum price"
                className="h-10"
              />
            </div>
            <div className="mt-3 flex gap-2">
              <Button type="submit" variant="outline" size="sm" className="flex-1">
                Apply
              </Button>
            </div>
          </form>

          <div className="mt-6 border-t border-line pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAll}
              disabled={activeFilters.length === 0}
            >
              <X className="size-4" aria-hidden="true" />
              Clear all filters
            </Button>
          </div>
        </aside>

        {/* Results */}
        <div className="min-w-0 flex-1">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {activeFilters.map((filter) => (
                <Badge key={filter.key} tone="accent">
                  {filter.label}
                  <button
                    type="button"
                    onClick={filter.onClear}
                    aria-label={`Remove filter ${filter.label}`}
                    className="ml-1 rounded-full p-0.5 transition-base hover:bg-accent/20"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </Badge>
              ))}
            </div>
            <div className="w-56">
              <Select
                aria-label="Sort products"
                value={sortParam}
                onChange={(event) => updateParams({ sort: event.target.value || null })}
                className="h-10"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {error && <ErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} />}
          {!error && products === null && <ProductGridSkeleton count={8} />}
          {!error && products !== null && products.items.length === 0 && (
            <EmptyState
              icon={<PackageSearch className="size-6" />}
              title="No products found"
              description={
                activeFilters.length > 0
                  ? 'Try adjusting or clearing your filters to see more results.'
                  : 'The catalogue is empty right now. Check back soon.'
              }
              action={
                activeFilters.length > 0 ? (
                  <Button variant="outline" size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          )}
          {!error && products !== null && products.items.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                {products.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              <Pagination
                className={cn('mt-8')}
                page={products.page}
                totalPages={products.totalPages}
                onChange={(nextPage) => updateParams({ page: String(nextPage) })}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
