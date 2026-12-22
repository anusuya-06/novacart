import type {
  AdminCustomer,
  AdminCustomerDetail,
  AdminDashboard,
  AdminOrderSummary,
  Order,
  OrderStatus,
  Paginated,
} from '../types'
import { apiGet, apiPatch } from './api'

export type AdminOrderDetail = Order & {
  customer?: { id: number; name: string; email: string; phone: string | null }
}

export function fetchDashboard(): Promise<AdminDashboard> {
  return apiGet<AdminDashboard>('/api/admin/dashboard')
}

export function fetchAdminOrders(query: {
  page?: number
  limit?: number
  status?: OrderStatus
  search?: string
}): Promise<Paginated<AdminOrderSummary>> {
  const params: Record<string, unknown> = {}
  if (query.page) params.page = query.page
  if (query.limit) params.limit = query.limit
  if (query.status) params.status = query.status
  if (query.search) params.search = query.search
  return apiGet<Paginated<AdminOrderSummary>>('/api/admin/orders', params)
}

export function updateOrderStatus(
  id: number,
  status: OrderStatus,
  note?: string,
): Promise<{ order: Order }> {
  return apiPatch<{ order: Order }>(`/api/admin/orders/${id}/status`, {
    status,
    ...(note ? { note } : {}),
  })
}

export function fetchAdminCustomers(query: {
  page?: number
  limit?: number
  search?: string
}): Promise<Paginated<AdminCustomer>> {
  const params: Record<string, unknown> = {}
  if (query.page) params.page = query.page
  if (query.limit) params.limit = query.limit
  if (query.search) params.search = query.search
  return apiGet<Paginated<AdminCustomer>>('/api/admin/users', params)
}

export function fetchAdminCustomer(id: string | number): Promise<AdminCustomerDetail> {
  return apiGet<AdminCustomerDetail>(`/api/admin/users/${id}`)
}

export function fetchAdminOrder(id: string | number): Promise<{ order: AdminOrderDetail }> {
  return apiGet<{ order: AdminOrderDetail }>(`/api/admin/orders/${id}`)
}
