interface ImageLike {
  imageUrl: string | null
  slug?: string
}

/**
 * Product images: prefer the API-provided URL, otherwise fall back to the
 * frontend-served image at /images/products/<slug>.webp (populated by the team).
 * A broken image is handled by <SafeImage>, never a native broken-image icon.
 */
export function productImageSrc(product: ImageLike): string {
  if (product.imageUrl) return product.imageUrl
  if (product.slug) return `/images/products/${product.slug}.webp`
  return ''
}

/** Category images: API URL, else /images/categories/<slug>.webp. */
export function categoryImageSrc(category: ImageLike): string {
  if (category.imageUrl) return category.imageUrl
  if (category.slug) return `/images/categories/${category.slug}.webp`
  return ''
}
