import { ChevronDown, LogOut, Menu, Search, ShoppingBag, ShoppingCart, User, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { fetchCategories } from '../services/productService'
import type { Category } from '../types'
import { cn } from '../utils/cn'
import { buttonStyles } from './ui/Button'

function CartBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span
      className="absolute -right-1.5 -top-1.5 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-white"
      aria-hidden="true"
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

export function Navbar() {
  const { user, logout } = useAuth()
  const { itemCount } = useCart()
  const toast = useToast()
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])

  const categoriesRef = useRef<HTMLDivElement>(null)
  const accountRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchCategories()
      .then(({ items }) => setCategories(items))
      .catch(() => setCategories([]))
  }, [])

  // Close dropdowns on outside click / Escape.
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (categoriesRef.current && !categoriesRef.current.contains(event.target as Node)) {
        setCategoriesOpen(false)
      }
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCategoriesOpen(false)
        setAccountOpen(false)
        setMobileOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const submitSearch = (event: FormEvent) => {
    event.preventDefault()
    const query = search.trim()
    setMobileOpen(false)
    navigate(query ? `/products?search=${encodeURIComponent(query)}` : '/products')
  }

  const handleLogout = async () => {
    setAccountOpen(false)
    try {
      await logout()
      toast.success('Signed out')
      navigate('/')
    } catch {
      toast.error('Could not sign out. Please try again.')
    }
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'rounded-btn px-3 py-2 text-sm font-medium transition-base',
      isActive ? 'text-accent' : 'text-ink hover:text-accent',
    )

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
      <div className="container-page flex h-16 items-center gap-3 sm:gap-4">
        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
          className="flex size-10 items-center justify-center rounded-btn text-ink transition-base hover:bg-page lg:hidden"
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>

        {/* Brand */}
        <Link
          to="/"
          className="flex items-center gap-2 text-lg font-semibold tracking-tight text-ink"
        >
          <span className="flex size-8 items-center justify-center rounded-btn bg-accent text-white">
            <ShoppingBag className="size-4" aria-hidden="true" />
          </span>
          NovaCart
        </Link>

        {/* Desktop nav */}
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <NavLink to="/products" className={navLinkClass}>
            Shop
          </NavLink>
          <div ref={categoriesRef} className="relative">
            <button
              type="button"
              onClick={() => setCategoriesOpen((open) => !open)}
              aria-expanded={categoriesOpen}
              aria-haspopup="true"
              className="flex items-center gap-1 rounded-btn px-3 py-2 text-sm font-medium text-ink transition-base hover:text-accent"
            >
              Categories
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </button>
            {categoriesOpen && (
              <div className="absolute left-0 top-full mt-1 w-56 rounded-card border border-line bg-surface py-1 shadow-lift">
                {categories.length === 0 && (
                  <p className="px-3 py-2 text-sm text-muted">No categories yet</p>
                )}
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    to={`/products?category=${encodeURIComponent(category.slug)}`}
                    onClick={() => setCategoriesOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-sm text-ink transition-base hover:bg-page"
                  >
                    <span>{category.name}</span>
                    <span className="text-xs text-muted">{category.productCount}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* Search */}
        <form
          onSubmit={submitSearch}
          role="search"
          className="ml-auto hidden max-w-xs flex-1 md:flex"
        >
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="h-10 w-full rounded-btn border border-line bg-page pl-9 pr-3 text-sm text-ink placeholder:text-muted/70 transition-base focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
        </form>

        {/* Cart */}
        <Link
          to="/cart"
          aria-label={`Cart, ${itemCount} item${itemCount === 1 ? '' : 's'}`}
          className="relative flex size-10 items-center justify-center rounded-btn text-ink transition-base hover:bg-page"
        >
          <ShoppingCartIcon count={itemCount} />
        </Link>

        {/* Account */}
        <div ref={accountRef} className="relative">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setAccountOpen((open) => !open)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-btn px-2 py-1.5 text-sm font-medium text-ink transition-base hover:bg-page"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">
                  {user.name.charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-24 truncate sm:inline">
                  {user.name.split(' ')[0]}
                </span>
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </button>
              {accountOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-52 rounded-card border border-line bg-surface py-1 shadow-lift"
                >
                  <div className="border-b border-line px-3 py-2">
                    <p className="truncate text-sm font-medium text-ink">{user.name}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                  </div>
                  <Link
                    role="menuitem"
                    to="/account"
                    onClick={() => setAccountOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-ink transition-base hover:bg-page"
                  >
                    <User className="size-4" aria-hidden="true" /> My account
                  </Link>
                  <Link
                    role="menuitem"
                    to="/account/orders"
                    onClick={() => setAccountOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-ink transition-base hover:bg-page"
                  >
                    <ShoppingBag className="size-4" aria-hidden="true" /> My orders
                  </Link>
                  {user.role === 'ADMIN' && (
                    <Link
                      role="menuitem"
                      to="/admin"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-ink transition-base hover:bg-page"
                    >
                      Admin panel
                    </Link>
                  )}
                  <button
                    role="menuitem"
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger transition-base hover:bg-page"
                  >
                    <LogOut className="size-4" aria-hidden="true" /> Sign out
                  </button>
                </div>
              )}
            </>
          ) : (
            <Link to="/login" className={buttonStyles('outline', 'sm')}>
              <User className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Log in</span>
            </Link>
          )}
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-line bg-surface lg:hidden">
          <div className="container-page flex flex-col gap-3 py-4">
            <form onSubmit={submitSearch} role="search">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search products"
                  aria-label="Search products"
                  className="h-10 w-full rounded-btn border border-line bg-page pl-9 pr-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>
            </form>
            <nav aria-label="Mobile" className="flex flex-col gap-1">
              <NavLink
                to="/products"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'rounded-btn px-3 py-2 text-sm font-medium',
                    isActive ? 'bg-page text-accent' : 'text-ink',
                  )
                }
              >
                Shop
              </NavLink>
              {categories.map((category) => (
                <NavLink
                  key={category.id}
                  to={`/products?category=${encodeURIComponent(category.slug)}`}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-btn px-3 py-2 text-sm text-ink"
                >
                  {category.name}
                </NavLink>
              ))}
              {!user && (
                <NavLink
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-btn px-3 py-2 text-sm font-medium text-accent"
                >
                  Log in
                </NavLink>
              )}
            </nav>
          </div>
        </div>
      )}
    </header>
  )
}

function ShoppingCartIcon({ count }: { count: number }) {
  return (
    <span className="relative">
      <ShoppingCart className="size-5" aria-hidden="true" />
      <CartBadge count={count} />
    </span>
  )
}
