import { ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { ApiError } from '../services/api'
import type { ProductListItem } from '../types'
import { productImageSrc } from '../utils/images'
import { Price } from './Price'
import { SafeImage } from './SafeImage'
import { StockBadge } from './StockBadge'
import { buttonStyles } from './ui/Button'
import { cn } from '../utils/cn'

interface ProductCardProps {
  product: ProductListItem
  className?: string
}

export function ProductCard({ product, className }: ProductCardProps) {
  const { addItem } = useCart()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const outOfStock = product.stock <= 0

  const handleAdd = async () => {
    if (outOfStock || adding) return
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
        1,
      )
      toast.success(`${product.name} added to cart`)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not add item to cart')
    } finally {
      setAdding(false)
    }
  }

  return (
    <article
      className={cn(
        'group flex flex-col overflow-hidden rounded-card border border-line bg-surface transition-base',
        'hover:-translate-y-0.5 hover:shadow-lift',
        className,
      )}
    >
      <Link
        to={`/products/${product.id}`}
        className="relative block aspect-square overflow-hidden bg-page"
      >
        <SafeImage
          src={productImageSrc(product)}
          alt={product.name}
          className="h-full w-full"
          imgClassName="transition-base group-hover:scale-105"
        />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="text-xs text-muted">{product.category.name}</p>
        <Link
          to={`/products/${product.id}`}
          className="text-sm font-medium leading-snug text-ink transition-base hover:text-accent"
        >
          {product.name}
        </Link>
        <div className="flex items-center justify-between gap-2">
          <Price value={product.price} className="text-base font-semibold" />
          <StockBadge stock={product.stock} />
        </div>
        <button
          type="button"
          onClick={handleAdd}
          disabled={outOfStock || adding}
          aria-busy={adding || undefined}
          className={cn(buttonStyles('outline', 'sm'), 'mt-auto w-full')}
        >
          <ShoppingCart className="size-4" aria-hidden="true" />
          {outOfStock ? 'Out of stock' : adding ? 'Adding…' : 'Add to cart'}
        </button>
      </div>
    </article>
  )
}
