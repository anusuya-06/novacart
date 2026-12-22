import type {
  Category,
  Paginated,
  ProductDetail,
  ProductDetailResponse,
  ProductListItem,
  SortOption,
} from '../types'
import { apiGet, apiPatch, apiPost } from './api'

export interface ProductQuery {
  search?: string
  category?: string
  minPrice?: number
  maxPrice?: number
  sort?: SortOption
  featured?: boolean
  page?: number
  limit?: number
}

export function fetchProducts(query: ProductQuery = {}): Promise<Paginated<ProductListItem>> {
  const params: Record<string, unknown> = {}
  if (query.search) params.search = query.search
  if (query.category) params.category = query.category
  if (query.minPrice !== undefined && Number.isFinite(query.minPrice))
    params.minPrice = query.minPrice
  if (query.maxPrice !== undefined && Number.isFinite(query.maxPrice))
    params.maxPrice = query.maxPrice
  if (query.sort) params.sort = query.sort
  if (query.featured) params.featured = true
  if (query.page) params.page = query.page
  if (query.limit) params.limit = query.limit
  return apiGet<Paginated<ProductListItem>>('/api/products', params)
}

export function fetchProduct(id: string | number): Promise<ProductDetailResponse> {
  return apiGet<ProductDetailResponse>(`/api/products/${id}`)
}

export function fetchCategories(): Promise<{ items: Category[] }> {
  return apiGet<{ items: Category[] }>('/api/categories')
}

export interface AdminProductInput {
  name: string
  description: string
  price: number
  stock: number
  categoryId: number
  imageUrl?: string
  images?: string[]
  specifications?: { label: string; value: string }[]
  featured?: boolean
  isActive?: boolean
}

export interface AdminProductListItem extends ProductListItem {
  isActive: boolean
  description?: string
  sku?: string
}

export interface AdminProductQuery {
  page?: number
  limit?: number
  search?: string
  category?: string
  includeArchived?: boolean
}

export function fetchAdminProducts(
  query: AdminProductQuery = {},
): Promise<Paginated<AdminProductListItem>> {
  const params: Record<string, unknown> = {}
  if (query.page) params.page = query.page
  if (query.limit) params.limit = query.limit
  if (query.search) params.search = query.search
  if (query.category) params.category = query.category
  if (query.includeArchived) params.includeArchived = true
  return apiGet<Paginated<AdminProductListItem>>('/api/admin/products', params)
}

export function createAdminProduct(input: AdminProductInput): Promise<{ product: ProductDetail }> {
  return apiPost<{ product: ProductDetail }>('/api/products', input)
}

export function updateAdminProduct(
  id: number,
  input: Partial<AdminProductInput>,
): Promise<{ product: ProductDetail }> {
  return apiPatch<{ product: ProductDetail }>(`/api/products/${id}`, input)
}

/** Archive (isActive=false) — the server never hard-deletes. */
export function archiveProduct(id: number): Promise<{ product: ProductDetail }> {
  return apiPatch<{ product: ProductDetail }>(`/api/products/${id}`, { isActive: false })
}

export function restoreProduct(id: number): Promise<{ product: ProductDetail }> {
  return apiPatch<{ product: ProductDetail }>(`/api/products/${id}`, { isActive: true })
}
