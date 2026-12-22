import { ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { fetchCategories } from '../services/productService'
import type { Category } from '../types'

const HELP_LINKS = [
  { to: '/account', label: 'My account' },
  { to: '/account/orders', label: 'Track my order' },
  { to: '/cart', label: 'Cart' },
  { to: '/checkout', label: 'Checkout' },
  { to: '/login', label: 'Sign in' },
]

export function Footer() {
  const [categories, setCategories] = useState<Category[]>([])

  useEffect(() => {
    fetchCategories()
      .then(({ items }) => setCategories(items.slice(0, 5)))
      .catch(() => setCategories([]))
  }, [])

  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="container-page grid grid-cols-2 gap-8 py-10 md:grid-cols-4">
        <div className="col-span-2 md:col-span-1">
          <Link
            to="/"
            className="flex items-center gap-2 text-lg font-semibold tracking-tight text-ink"
          >
            <span className="flex size-8 items-center justify-center rounded-btn bg-accent text-white">
              <ShoppingBag className="size-4" aria-hidden="true" />
            </span>
            NovaCart
          </Link>
          <p className="mt-3 max-w-xs text-sm text-muted">
            A demo e-commerce store showcasing modern web development.
          </p>
        </div>

        <nav aria-label="Shop">
          <h2 className="text-sm font-semibold text-ink">Shop</h2>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted">
            <li>
              <Link to="/products" className="transition-base hover:text-accent">
                All products
              </Link>
            </li>
            <li>
              <Link to="/products?sort=newest" className="transition-base hover:text-accent">
                New arrivals
              </Link>
            </li>
            <li>
              <Link to="/products?featured=true" className="transition-base hover:text-accent">
                Featured
              </Link>
            </li>
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  to={`/products?category=${encodeURIComponent(category.slug)}`}
                  className="transition-base hover:text-accent"
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Help">
          <h2 className="text-sm font-semibold text-ink">Help</h2>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted">
            {HELP_LINKS.map((link) => (
              <li key={link.label}>
                <Link to={link.to} className="transition-base hover:text-accent">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-semibold text-ink">Good to know</h2>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted">
            <li>Free shipping on orders over ₹999</li>
            <li>Cash on Delivery available</li>
            <li>Prices in INR (₹)</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="container-page flex flex-col items-center justify-between gap-2 py-4 text-xs text-muted sm:flex-row">
          <p>© {new Date().getFullYear()} NovaCart. Demo project.</p>
          <p>Demo store — payments are simulated.</p>
        </div>
      </div>
    </footer>
  )
}
