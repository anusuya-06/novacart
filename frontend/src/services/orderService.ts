import type { Order, OrderStatus, OrderSummary, Paginated, ShippingAddress } from '../types'
import { apiGet, apiPatch, apiPost } from './api'

export interface PlaceOrderInput {
  idempotencyKey: string
  paymentMethod: 'COD' | 'DEMO'
  shippingAddress: ShippingAddress
  note?: string
}

export function placeOrder(input: PlaceOrderInput): Promise<{ order: Order }> {
  return apiPost<{ order: Order }>('/api/orders', input)
}

export function fetchMyOrders(query: {
  page?: number
  limit?: number
  status?: OrderStatus
}): Promise<Paginated<OrderSummary>> {
  const params: Record<string, unknown> = {}
  if (query.page) params.page = query.page
  if (query.limit) params.limit = query.limit
  if (query.status) params.status = query.status
  return apiGet<Paginated<OrderSummary>>('/api/orders/my-orders', params)
}

export function fetchOrder(id: string | number): Promise<{ order: Order }> {
  return apiGet<{ order: Order }>(`/api/orders/${id}`)
}

export function cancelOrder(id: string | number): Promise<{ order: Order }> {
  return apiPatch<{ order: Order }>(`/api/orders/${id}/cancel`)
}
