import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import * as cartService from '../services/cartService'
import type { Cart } from '../types'
import {
  readGuestCart,
  writeGuestCart,
  type GuestCartItem,
  type GuestProductSnapshot,
} from '../utils/guestCart'
import { computeCartTotals, computeShipping } from '../utils/shipping'
import { useAuth } from './AuthContext'

/** Unified cart line for rendering regardless of guest/server mode. */
export interface CartLine {
  key: string
  cartItemId: number | null
  productId: number
  name: string
  slug: string
  price: number
  stock: number
  imageUrl: string | null
  quantity: number
  lineTotal: number
}

interface CartContextValue {
  /** True while the server cart is being fetched/updated. */
  loading: boolean
  lines: CartLine[]
  itemCount: number
  subtotal: number
  shipping: number
  total: number
  /** Add an item; throws ApiError (e.g. 409 stock) for the caller to surface. */
  addItem: (product: GuestProductSnapshot, quantity?: number) => Promise<void>
  updateQuantity: (lineKey: string, quantity: number) => Promise<void>
  removeItem: (lineKey: string) => Promise<void>
  refresh: () => Promise<void>
  /** Clear local cart state after a successful order (server clears its own). */
  clear: () => void
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [serverCart, setServerCart] = useState<Cart | null>(null)
  const [guestItems, setGuestItems] = useState<GuestCartItem[]>(() => readGuestCart())
  const [loading, setLoading] = useState(false)

  const guestRef = useRef(guestItems)
  useEffect(() => {
    guestRef.current = guestItems
  }, [guestItems])

  const refresh = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const { cart } = await cartService.fetchCart()
      setServerCart(cart)
    } finally {
      setLoading(false)
    }
  }, [user])

  // Fetch the server cart whenever a session starts.
  useEffect(() => {
    if (!user) {
      setServerCart(null)
      return
    }
    let cancelled = false
    setLoading(true)
    cartService
      .fetchCart()
      .then(({ cart }) => {
        if (!cancelled) setServerCart(cart)
      })
      .catch(() => {
        if (!cancelled) setServerCart(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  // On login, merge guest items into the server cart (POST each), then clear
  // storage for the ones that succeeded. Failures (e.g. 409 stock) stay in storage.
  const mergedForUser = useRef<number | null>(null)
  useEffect(() => {
    if (!user) {
      mergedForUser.current = null
      return
    }
    if (mergedForUser.current === user.id) return
    mergedForUser.current = user.id
    const pending = guestRef.current
    if (pending.length === 0) return

    let cancelled = false
    void (async () => {
      const remaining: GuestCartItem[] = []
      for (const item of pending) {
        try {
          await cartService.addCartItem(item.productId, item.quantity)
        } catch {
          remaining.push(item)
        }
      }
      if (cancelled) return
      writeGuestCart(remaining)
      setGuestItems(remaining)
      try {
        const { cart } = await cartService.fetchCart()
        if (!cancelled) setServerCart(cart)
      } catch {
        // Non-fatal; cart refreshes on next mutation.
      }
    })()

    return () => {
      cancelled = true
    }
  }, [user])

  const persistGuest = useCallback((items: GuestCartItem[]) => {
    setGuestItems(items)
    writeGuestCart(items)
  }, [])

  const addItem = useCallback(
    async (product: GuestProductSnapshot, quantity = 1) => {
      if (user) {
        const { cart } = await cartService.addCartItem(product.id, quantity)
        setServerCart(cart)
        return
      }
      const existing = guestRef.current.find((item) => item.productId === product.id)
      const nextQuantity = Math.min(
        (existing?.quantity ?? 0) + quantity,
        Math.max(product.stock, 1),
      )
      if (existing) {
        persistGuest(
          guestRef.current.map((item) =>
            item.productId === product.id ? { ...item, quantity: nextQuantity } : item,
          ),
        )
      } else {
        persistGuest([
          ...guestRef.current,
          { productId: product.id, quantity: nextQuantity, product },
        ])
      }
    },
    [user, persistGuest],
  )

  const updateQuantity = useCallback(
    async (lineKey: string, quantity: number) => {
      if (user) {
        const item = serverCart?.items.find((line) => `item:${line.id}` === lineKey)
        if (!item) return
        const { cart } = await cartService.updateCartItem(item.id, quantity)
        setServerCart(cart)
        return
      }
      const productId = Number(lineKey.replace('product:', ''))
      persistGuest(
        guestRef.current.map((item) =>
          item.productId === productId ? { ...item, quantity } : item,
        ),
      )
    },
    [user, serverCart, persistGuest],
  )

  const removeItem = useCallback(
    async (lineKey: string) => {
      if (user) {
        const item = serverCart?.items.find((line) => `item:${line.id}` === lineKey)
        if (!item) return
        await cartService.removeCartItem(item.id)
        await refresh()
        return
      }
      const productId = Number(lineKey.replace('product:', ''))
      persistGuest(guestRef.current.filter((item) => item.productId !== productId))
    },
    [user, serverCart, persistGuest, refresh],
  )

  const clear = useCallback(() => {
    setServerCart(null)
    persistGuest([])
  }, [persistGuest])

  const lines = useMemo<CartLine[]>(() => {
    if (user) {
      return (serverCart?.items ?? []).map((item) => ({
        key: `item:${item.id}`,
        cartItemId: item.id,
        productId: item.product.id,
        name: item.product.name,
        slug: item.product.slug,
        price: item.product.price,
        stock: item.product.stock,
        imageUrl: item.product.imageUrl,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      }))
    }
    return guestItems.map((item) => ({
      key: `product:${item.productId}`,
      cartItemId: null,
      productId: item.productId,
      name: item.product.name,
      slug: item.product.slug,
      price: item.product.price,
      stock: item.product.stock,
      imageUrl: item.product.imageUrl,
      quantity: item.quantity,
      lineTotal: item.product.price * item.quantity,
    }))
  }, [user, serverCart, guestItems])

  const totals = useMemo(() => {
    if (user && serverCart) {
      return {
        subtotal: serverCart.subtotal,
        shipping: serverCart.shipping,
        total: serverCart.total,
        itemCount: serverCart.itemCount,
      }
    }
    const computed = computeCartTotals(lines)
    return {
      subtotal: computed.subtotal,
      shipping: computeShipping(computed.subtotal),
      total: computed.total,
      itemCount: computed.itemCount,
    }
  }, [user, serverCart, lines])

  const value = useMemo<CartContextValue>(
    () => ({
      loading,
      lines,
      itemCount: totals.itemCount,
      subtotal: totals.subtotal,
      shipping: totals.shipping,
      total: totals.total,
      addItem,
      updateQuantity,
      removeItem,
      refresh,
      clear,
    }),
    [loading, lines, totals, addItem, updateQuantity, removeItem, refresh, clear],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used within a CartProvider')
  return context
}
