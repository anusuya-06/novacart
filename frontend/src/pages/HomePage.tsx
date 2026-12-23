import { ArrowRight, PackageSearch, Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { ProductCard } from '../components/ProductCard'
import { ProductGridSkeleton } from '../components/Skeletons'
import { buttonStyles } from '../components/ui/Button'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { fetchCategories, fetchProducts } from '../services/productService'
import type { Category, ProductListItem } from '../types'
import { categoryImageSrc } from '../utils/images'
import { SafeImage } from '../components/SafeImage'
import { FREE_SHIPPING_THRESHOLD } from '../utils/shipping'

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1600&q=80'

function Hero() {
  const [imageFailed, setImageFailed] = useState(false)

  return (
    <section className="relative overflow-hidden border-b border-line bg-surface">
      {imageFailed ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-accent/12 via-accent/5 to-transparent"
        />
      ) : (
        <img
          src={HERO_IMAGE}
          alt=""
          aria-hidden="true"
          onError={() => setImageFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-page via-page/85 to-page/30"
      />
      <div className="container-page relative py-16 sm:py-24">
        <div className="max-w-xl">
          <p className="text-sm font-medium uppercase tracking-wide text-accent">NovaCart</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-3xl">
            Tech that works for you
          </h1>
          <p className="mt-4 text-base text-muted sm:text-lg">
            Carefully picked gadgets and accessories, honest prices, and free shipping on orders
            over ₹{FREE_SHIPPING_THRESHOLD}.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/products" className={buttonStyles('primary', 'md')}>
              Shop now
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link to="/products?sort=newest" className={buttonStyles('outline', 'md')}>
              New arrivals
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function SectionHeader({
  title,
  href,
  linkLabel,
}: {
  title: string
  href?: string
  linkLabel?: string
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h2>
      {href && linkLabel && (
        <Link
          to={href}
          className="flex items-center gap-1 text-sm font-medium text-accent transition-base hover:text-accent-hover"
        >
          {linkLabel}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}

function ProductSection({
  title,
  query,
  href,
  linkLabel,
}: {
  title: string
  query: { featured?: boolean; sort?: 'newest' | 'price_asc' | 'price_desc'; limit: number }
  href?: string
  linkLabel?: string
}) {
  const [products, setProducts] = useState<ProductListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    setProducts(null)
    fetchProducts(query)
      .then((page) => setProducts(page.items))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Could not load products.'),
      )
  }

  useEffect(load, [])

  return (
    <section className="container-page py-12">
      <SectionHeader title={title} href={href} linkLabel={linkLabel} />
      {error && <ErrorState message={error} onRetry={load} />}
      {!error && products === null && <ProductGridSkeleton count={4} />}
      {!error && products !== null && products.length === 0 && (
        <EmptyState
          icon={<PackageSearch className="size-6" />}
          title="No products yet"
          description="Products will appear here as soon as the catalogue is populated."
        />
      )}
      {!error && products !== null && products.length > 0 && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  )
}

export function HomePage() {
  useDocumentTitle('Home')
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [categoryError, setCategoryError] = useState<string | null>(null)

  const loadCategories = () => {
    setCategoryError(null)
    setCategories(null)
    fetchCategories()
      .then(({ items }) => setCategories(items))
      .catch((err: unknown) =>
        setCategoryError(err instanceof Error ? err.message : 'Could not load categories.'),
      )
  }

  useEffect(loadCategories, [])

  return (
    <div>
      <Hero />

      <section className="container-page py-12">
        <SectionHeader title="Shop by category" href="/products" linkLabel="All products" />
        {categoryError && <ErrorState message={categoryError} onRetry={loadCategories} />}
        {!categoryError && categories === null && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-40 animate-pulse rounded-card bg-line/70" />
            ))}
          </div>
        )}
        {!categoryError && categories !== null && categories.length === 0 && (
          <EmptyState
            title="No categories yet"
            description="Categories will appear here once they are added to the catalogue."
          />
        )}
        {!categoryError && categories !== null && categories.length > 0 && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {categories.map((category) => (
              <Link
                key={category.id}
                to={`/products?category=${encodeURIComponent(category.slug)}`}
                className="group overflow-hidden rounded-card border border-line bg-surface transition-base hover:-translate-y-0.5 hover:shadow-lift"
              >
                <SafeImage
                  src={categoryImageSrc(category)}
                  alt={category.name}
                  className="h-28 w-full"
                  imgClassName="transition-base group-hover:scale-105"
                />
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm font-medium text-ink group-hover:text-accent">
                    {category.name}
                  </span>
                  <span className="text-xs text-muted">{category.productCount} items</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="border-y border-line bg-surface">
        <div className="container-page flex flex-col items-center gap-2 py-6 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-btn bg-accent/10 text-accent">
              <Truck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">
                Free shipping on orders over ₹{FREE_SHIPPING_THRESHOLD}
              </p>
              <p className="text-xs text-muted">
                Flat ₹79 shipping below that threshold — calculated by the server at checkout.
              </p>
            </div>
          </div>
          <Link
            to="/products"
            className="flex items-center gap-1 text-sm font-medium text-accent transition-base hover:text-accent-hover"
          >
            Start shopping
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <ProductSection
        title="Featured products"
        query={{ featured: true, limit: 8 }}
        href="/products?featured=true"
        linkLabel="View all"
      />
      <ProductSection
        title="New arrivals"
        query={{ sort: 'newest', limit: 8 }}
        href="/products?sort=newest"
        linkLabel="View all"
      />
    </div>
  )
}
