import type {
  Category,
  Order,
  OrderItem,
  OrderStatusHistory,
  Product,
  ProductImage,
  ShippingAddress,
  User,
} from "@prisma/client";
import { round2, shippingFor, toNumber } from "./money";

export type ProductWithCategory = Product & { category: Category };
export type ProductWithRelations = ProductWithCategory & { images: ProductImage[] };

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  createdAt: string;
}

export function publicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

export function categoryDto(category: Category & { _count?: { products: number } }) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    imageUrl: category.imageUrl,
    productCount: category._count?.products ?? 0,
    isActive: category.isActive,
  };
}

export function productListItem(product: ProductWithCategory & { images?: ProductImage[] }) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    price: toNumber(product.price),
    stock: product.stock,
    featured: product.featured,
    isActive: product.isActive,
    imageUrl: product.images?.[0]?.url ?? null,
    category: {
      id: product.category.id,
      name: product.category.name,
      slug: product.category.slug,
    },
    createdAt: product.createdAt.toISOString(),
  };
}

export function productDetail(product: ProductWithRelations) {
  return {
    ...productListItem(product),
    description: product.description,
    sku: product.sku,
    specifications: (product.specifications ?? []) as Array<{ label: string; value: string }>,
    images: [...product.images]
      .sort((a, b) => a.position - b.position)
      .map((img) => ({ id: img.id, url: img.url, alt: img.alt })),
  };
}

export interface CartDto {
  id: number;
  items: Array<{
    id: number;
    quantity: number;
    lineTotal: number;
    product: {
      id: number;
      name: string;
      slug: string;
      price: number;
      stock: number;
      imageUrl: string | null;
    };
  }>;
  itemCount: number;
  subtotal: number;
  shipping: number;
  total: number;
}

type CartWithItems = {
  id: number;
  items: Array<{
    id: number;
    quantity: number;
    product: Product & { images: ProductImage[] };
  }>;
};

export function cartDto(cart: CartWithItems): CartDto {
  const items = cart.items.map((item) => ({
    id: item.id,
    quantity: item.quantity,
    lineTotal: round2(toNumber(item.product.price) * item.quantity),
    product: {
      id: item.product.id,
      name: item.product.name,
      slug: item.product.slug,
      price: toNumber(item.product.price),
      stock: item.product.stock,
      imageUrl: item.product.images[0]?.url ?? null,
    },
  }));
  const subtotal = round2(items.reduce((sum, i) => sum + i.lineTotal, 0));
  const shipping = shippingFor(subtotal);
  return {
    id: cart.id,
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal,
    shipping,
    total: round2(subtotal + shipping),
  };
}

export function orderItemDto(item: OrderItem) {
  return {
    id: item.id,
    name: item.name,
    price: toNumber(item.price),
    quantity: item.quantity,
    imageUrl: item.imageUrl,
    lineTotal: round2(toNumber(item.price) * item.quantity),
  };
}

export function orderSummaryDto(
  order: Order & { items: Array<{ quantity: number; imageUrl: string | null }> },
) {
  return {
    id: order.id,
    reference: order.reference,
    status: order.status,
    total: toNumber(order.total),
    itemCount: order.items.reduce((sum, i) => sum + i.quantity, 0),
    createdAt: order.createdAt.toISOString(),
    thumbnail: order.items[0]?.imageUrl ?? null,
  };
}

type OrderFull = Order & {
  items: OrderItem[];
  shippingAddress: ShippingAddress | null;
  statusHistory: OrderStatusHistory[];
};

export function orderDto(order: OrderFull) {
  return {
    id: order.id,
    reference: order.reference,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    subtotal: toNumber(order.subtotal),
    shipping: toNumber(order.shipping),
    total: toNumber(order.total),
    note: order.note,
    createdAt: order.createdAt.toISOString(),
    items: order.items.map(orderItemDto),
    shippingAddress: order.shippingAddress
      ? {
          fullName: order.shippingAddress.fullName,
          phone: order.shippingAddress.phone,
          line1: order.shippingAddress.line1,
          line2: order.shippingAddress.line2,
          city: order.shippingAddress.city,
          state: order.shippingAddress.state,
          postalCode: order.shippingAddress.postalCode,
        }
      : null,
    statusHistory: [...order.statusHistory]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((h) => ({
        status: h.status,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
  };
}
