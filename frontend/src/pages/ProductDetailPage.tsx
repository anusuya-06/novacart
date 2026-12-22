import { ChevronRight, ShoppingCart } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorState } from '../components/ErrorState'
import { Price } from '../components/Price'
import { ProductCard } from '../components/ProductCard'
import { ProductGallery } from '../components/ProductGallery'
import { QuantityStepper } from '../components/QuantityStepper'
import { Skeleton } from '../components/Skeletons'
import { StockBadge } from '../components/StockBadge'
import { Button } from '../components/ui/Button'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { ApiError } from '../services/api'
import { fetchProduct } from '../services/productService'
import type { ProductDetail, ProductListItem } from '../types'
import { productImageSrc } from '../utils/images'

function DetailSkeleton() {
  return (
    <div className="container-page py-8">
      <Skeleton className="h-4 w-64" />
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-11 w-48" />
        </div>
      </div>
    </div>
  )
}

export function ProductDetailPage() {
  const { id } = useParams()
  const { addItem } = useCart()
  const toast = useToast()

  const [product, setProduct] = useState<ProductDetail | null>(null)
  const [related, setRelated] = useState<ProductListItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [quantity, setQuantity] = useState(1)
  const [adding, setAdding] = useState(false)

  useDocumentTitle(product?.name ?? 'Product')

  useEffect(() => {
    let cancelled = false
    setProduct(null)
    setError(null)
    setQuantity(1)
    fetchProduct(id ?? '')
      .then((response) => {
        if (!cancelled) {
          setProduct(response.product)
          setRelated(response.related)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message =
            err instanceof ApiError && err.status === 404
              ? 'This product could not be found.'
              : err instanceof Error
                ? err.message
                : 'Could not load the product.'
          setError(message)
        }
      })
    return () => {
      cancelled = true
    }
  }, [id, reloadKey])

  const handleAdd = async () => {
    if (!product || product.stock <= 0 || adding) return
    setAdding(true)
    try {
      await addItem(
        {
          id: product.id,
          name: product.name,
          slug: product.slug,
          price: product.price,
          stock: product.stock,
          imageUrl: product.imageUrl,
        },
        quantity,
      )
      toast.success(`${quantity} × ${product.name} added to cart`)
      setQuantity(1)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not add item to cart')
    } finally {
      setAdding(false)
    }
  }

  if (error) {
    return (
      <div className="container-page py-12">
        <ErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        <div className="mt-4 text-center">
          <Link to="/products" className="text-sm font-medium text-accent hover:text-accent-hover">
            Back to all products
          </Link>
        </div>
      </div>
    )
  }

  if (!product) return <DetailSkeleton />

  const outOfStock = product.stock <= 0
  const images =
    product.images.length > 0
      ? product.images.map((image) => ({ url: image.url, alt: image.alt || product.name }))
      : [{ url: productImageSrc(product), alt: product.name }]

  return (
    <div className="container-page py-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
          <li>
            <Link to="/" className="transition-base hover:text-accent">
              Home
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li>
            <Link to="/products" className="transition-base hover:text-accent">
              Products
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li>
            <Link
              to={`/products?category=${encodeURIComponent(product.category.slug)}`}
              className="transition-base hover:text-accent"
            >
              {product.category.name}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page" className="text-ink">
            {product.name}
          </li>
        </ol>
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <ProductGallery images={images} productName={product.name} />

        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">{product.category.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {product.name}
          </h1>
          <div className="flex items-center gap-3">
            <Price value={product.price} className="text-2xl font-semibold" />
            <StockBadge stock={product.stock} />
          </div>

          <p className="text-base leading-relaxed text-muted">{product.description}</p>

          <div className="flex flex-wrap items-center gap-4">
            <QuantityStepper
              value={quantity}
              onChange={setQuantity}
              max={product.stock}
              disabled={outOfStock}
              label={product.name}
            />
            <Button onClick={handleAdd} disabled={outOfStock} loading={adding} className="min-w-44">
              <ShoppingCart className="size-4" aria-hidden="true" />
              {outOfStock ? 'Out of stock' : 'Add to cart'}
            </Button>
          </div>

          {outOfStock && (
            <p className="text-sm text-danger" role="status">
              This product is currently out of stock.
            </p>
          )}

          <div className="card p-4 text-sm text-muted">
            <span className="font-medium text-ink">SKU:</span> {product.sku}
          </div>

          {product.specifications.length > 0 && (
            <section aria-labelledby="specifications-heading">
              <h2 id="specifications-heading" className="text-lg font-semibold text-ink">
                Specifications
              </h2>
              <dl className="card mt-3 divide-y divide-line overflow-hidden">
                {product.specifications.map((spec, index) => (
                  <div
                    key={`${spec.label}-${index}`}
                    className="grid grid-cols-3 gap-4 px-4 py-3 text-sm"
                  >
                    <dt className="text-muted">{spec.label}</dt>
                    <dd className="col-span-2 text-ink">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-14">
          <h2 id="related-heading" className="text-xl font-semibold tracking-tight text-ink">
            Related products
          </h2>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
