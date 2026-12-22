import type { OrderStatus, PaymentMethod } from '../types'

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'PLACED',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
]

/** Allowed next statuses per the API contract (admin status updates). */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
}

export function nextStatuses(status: OrderStatus): OrderStatus[] {
  return TRANSITIONS[status]
}

/** A customer may cancel only when the order is PLACED or CONFIRMED. */
export function canCustomerCancel(status: OrderStatus): boolean {
  return status === 'PLACED' || status === 'CONFIRMED'
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  COD: 'Cash on Delivery',
  DEMO: 'Demo Payment',
}
