import type { Cart } from '../types'
import { apiDelete, apiGet, apiPatch, apiPost } from './api'

export function fetchCart(): Promise<{ cart: Cart }> {
  return apiGet<{ cart: Cart }>('/api/cart')
}

export function addCartItem(productId: number, quantity = 1): Promise<{ cart: Cart }> {
  return apiPost<{ cart: Cart }>('/api/cart/items', { productId, quantity })
}

export function updateCartItem(id: number, quantity: number): Promise<{ cart: Cart }> {
  return apiPatch<{ cart: Cart }>(`/api/cart/items/${id}`, { quantity })
}

/** Returns 204 No Content on success. */
export function removeCartItem(id: number): Promise<void> {
  return apiDelete<void>(`/api/cart/items/${id}`)
}
