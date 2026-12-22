import { ArrowRight, ShoppingBag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EmptyState } from '../components/EmptyState'
import { Price } from '../components/Price'
import { QuantityStepper } from '../components/QuantityStepper'
import { SafeImage } from '../components/SafeImage'
import { Skeleton } from '../components/Skeletons'
import { buttonStyles } from '../components/ui/Button'
import { useAuth } from '../context/AuthContext'
import { useCart, type CartLine } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { ApiError } from '../services/api'
import { productImageSrc } from '../utils/images'
import { FREE_SHIPPING_THRESHOLD } from '../utils/shipping'
import { cn } from '../utils/cn'

function CartRow({ line }: { line: CartLine }) {
  const { updateQuantity, removeItem } = useCart()
  const toast = useToast()
  const [pendingRemoval, setPendingRemoval] = useState(false)
  const [updating, setUpdating] = useState(false)

  const handleQuantity = async (next: number) => {
    if (updating) return
    setUpdating(true)
    try {
      await updateQuantity(line.key, next)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update quantity')
    } finally {
      setUpdating(false)
    }
  }

  const handleRemove = async () => {
    try {
      await removeItem(line.key)
      setPendingRemoval(false)
      toast.success(`${line.name} removed from cart`)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not remove item')
    }
  }

  return (
    <li className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center">
      <Link to={`/products/${line.productId}`} className="shrink-0">
        <SafeImage
          src={productImageSrc(line)}
          alt={line.name}
          className="size-20 rounded-btn border border-line"
        />
      </Link>

      <div className="min-w-0 flex-1">
        <Link
          to={`/products/${line.productId}`}
          className="text-sm font-medium text-ink transition-base hover:text-accent"
        >
          {line.name}
        </Link>
        <p className="mt-1 text-sm text-muted">
          <Price value={line.price} /> each
        </p>
        <p className="mt-1 text-xs text-muted">
          {line.stock <= 5 ? `Only ${line.stock} left in stock` : 'In stock'}
        </p>
      </div>

      <div className="flex items-center gap-4 sm:gap-6">
        <QuantityStepper
          value={line.quantity}
          onChange={handleQuantity}
          max={line.stock}
          min={1}
          label={line.name}
          size="sm"
          disabled={updating}
        />
        <div className="w-24 text-right">
          <Price value={line.lineTotal} className="text-sm font-semibold" />
        </div>
        <button
          type="button"
          onClick={() => setPendingRemoval(true)}
          aria-label={`Remove ${line.name} from cart`}
          className="flex size-9 items-center justify-center rounded-btn text-muted transition-base hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      <ConfirmDialog
        open={pendingRemoval}
        title="Remove this item?"
        description={`${line.name} will be removed from your cart. You can add it again at any time.`}
        confirmLabel="Remove"
        destructive
        onConfirm={handleRemove}
        onCancel={() => setPendingRemoval(false)}
      />
    </li>
  )
}

export function CartPage() {
  useDocumentTitle('Cart')
  const { lines, itemCount, subtotal, shipping, total, loading } = useCart()
  const { user } = useAuth()
  const navigate = useNavigate()

  const checkoutTarget = user ? '/checkout' : '/login?next=%2Fcheckout'
  const amountToFreeShipping = FREE_SHIPPING_THRESHOLD - subtotal

  if (loading && lines.length === 0) {
    return (
      <div className="container-page py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Your cart</h1>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-24 w-full rounded-card" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-card" />
        </div>
      </div>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="container-page py-12">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight text-ink">Your cart</h1>
        <EmptyState
          icon={<ShoppingBag className="size-6" />}
          title="Your cart is empty"
          description="Browse the catalogue and add something you love."
          action={
            <Link to="/products" className={buttonStyles('primary', 'md')}>
              Browse products
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Your cart</h1>
          <p className="mt-1 text-sm text-muted">
            {itemCount} item{itemCount === 1 ? '' : 's'}
            {!user && ' · saved on this device'}
          </p>
        </div>
        <Link to="/products" className="text-sm font-medium text-accent hover:text-accent-hover">
          Continue shopping
        </Link>
      </div>

      {!user && (
        <div className="mb-6 rounded-card border border-accent/25 bg-accent/5 px-4 py-3 text-sm text-ink">
          You&apos;re shopping as a guest.{' '}
          <Link
            to="/login?next=%2Fcheckout"
            className="font-medium text-accent hover:text-accent-hover"
          >
            Sign in
          </Link>{' '}
          to check out — your cart is saved on this device either way.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card divide-y divide-line lg:col-span-2">
          <ul className="divide-y divide-line">
            {lines.map((line) => (
              <CartRow key={line.key} line={line} />
            ))}
          </ul>
        </div>

        <aside className="card h-fit p-5">
          <h2 className="text-lg font-semibold text-ink">Order summary</h2>
          <dl className="mt-4 flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="font-medium text-ink">
                <Price value={subtotal} />
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">Shipping</dt>
              <dd className={cn('font-medium', shipping === 0 ? 'text-success' : 'text-ink')}>
                {shipping === 0 ? 'FREE' : <Price value={shipping} />}
              </dd>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3 text-base">
              <dt className="font-semibold text-ink">Total</dt>
              <dd className="font-semibold text-ink">
                <Price value={total} />
              </dd>
            </div>
          </dl>

          {amountToFreeShipping > 0 && (
            <p className="mt-4 rounded-btn bg-page px-3 py-2 text-xs text-muted">
              Add{' '}
              <span className="font-medium text-ink">
                <Price value={amountToFreeShipping} />
              </span>{' '}
              more to qualify for free shipping.
            </p>
          )}

          <button
            type="button"
            onClick={() => navigate(checkoutTarget)}
            className={cn(buttonStyles('primary', 'md'), 'mt-5 w-full')}
          >
            Proceed to checkout
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          <p className="mt-3 text-center text-xs text-muted">
            Demo store — payments are simulated.
          </p>
        </aside>
      </div>
    </div>
  )
}
