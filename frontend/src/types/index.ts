// Types mirroring the NovaCart API contract (docs/api-contract.md)

export type Role = 'USER' | 'ADMIN'
export type OrderStatus =
  'PLACED' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'
export type PaymentMethod = 'COD' | 'DEMO'
export type PaymentStatus = 'PENDING' | 'PAID'
export type SortOption = 'newest' | 'price_asc' | 'price_desc'

export interface User {
  id: number
  name: string
  email: string
  phone: string | null
  role: Role
  createdAt: string
}

export interface Category {
  id: number
  name: string
  slug: string
  imageUrl: string | null
  productCount: number
}

export interface ProductListItem {
  id: number
  name: string
  slug: string
  price: number
  stock: number
  featured: boolean
  imageUrl: string | null
  category: { id: number; name: string; slug: string }
  createdAt: string
}

export interface Specification {
  label: string
  value: string
}

export interface ProductDetail extends ProductListItem {
  description: string
  specifications: Specification[]
  images: { id: number; url: string; alt: string }[]
  isActive: boolean
  sku: string
}

export interface ProductDetailResponse {
  product: ProductDetail
  related: ProductListItem[]
}

export interface CartItem {
  id: number
  quantity: number
  lineTotal: number
  product: {
    id: number
    name: string
    slug: string
    price: number
    stock: number
    imageUrl: string | null
  }
}

export interface Cart {
  id: number
  items: CartItem[]
  itemCount: number
  subtotal: number
  shipping: number
  total: number
}

export interface OrderItem {
  id: number
  name: string
  price: number
  quantity: number
  imageUrl: string | null
  lineTotal: number
}

export interface ShippingAddress {
  fullName: string
  phone: string
  line1: string
  line2: string | null
  city: string
  state: string
  postalCode: string
}

export interface StatusEntry {
  status: OrderStatus
  note: string | null
  createdAt: string
}

export interface Order {
  id: number
  reference: string
  status: OrderStatus
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  subtotal: number
  shipping: number
  total: number
  note: string | null
  createdAt: string
  items: OrderItem[]
  shippingAddress: ShippingAddress
  statusHistory: StatusEntry[]
}

export interface OrderSummary {
  id: number
  reference: string
  status: OrderStatus
  total: number
  itemCount: number
  createdAt: string
  thumbnail: string | null
}

export interface AdminOrderSummary extends OrderSummary {
  customer: { id: number; name: string; email: string }
  itemCount: number
}

export interface AdminCustomer {
  id: number
  name: string
  email: string
  phone: string | null
  createdAt: string
  orderCount: number
  totalSpent: number
}

export interface AdminDashboard {
  totals: {
    products: number
    customers: number
    orders: number
    pendingOrders: number
    deliveredOrders: number
    revenue: number
  }
  recentOrders: Array<OrderSummary & { customer: { name: string; email: string } }>
  lowStock: { id: number; name: string; stock: number; imageUrl: string | null }[]
}

/** Pagination envelope: data = { items, total, page, limit, totalPages } */
export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface AdminCustomerDetail {
  user: AdminCustomer
  orders: OrderSummary[]
  stats?: { orderCount: number; totalSpent: number }
}
