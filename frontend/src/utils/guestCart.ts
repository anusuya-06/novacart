export interface GuestProductSnapshot {
  id: number
  name: string
  slug: string
  price: number
  stock: number
  imageUrl: string | null
}

export interface GuestCartItem {
  productId: number
  quantity: number
  product: GuestProductSnapshot
}

export const GUEST_CART_KEY = 'novacart_cart'

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
  } catch {
    return false
  }
}

export function readGuestCart(): GuestCartItem[] {
  if (!canUseStorage()) return []
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is GuestCartItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as GuestCartItem).productId === 'number' &&
        typeof (item as GuestCartItem).quantity === 'number',
    )
  } catch {
    return []
  }
}

export function writeGuestCart(items: GuestCartItem[]): void {
  if (!canUseStorage()) return
  try {
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items))
  } catch {
    // Storage full or unavailable — guest cart simply won't persist.
  }
}

export function clearGuestCart(): void {
  if (!canUseStorage()) return
  try {
    window.localStorage.removeItem(GUEST_CART_KEY)
  } catch {
    // ignore
  }
}
