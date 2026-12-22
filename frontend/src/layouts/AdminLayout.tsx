import { LayoutDashboard, ShoppingCart, Tags, Users } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { ScrollToTop } from './PublicLayout'
import { cn } from '../utils/cn'

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Products', icon: Tags, end: false },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingCart, end: false },
  { to: '/admin/customers', label: 'Customers', icon: Users, end: false },
]

export function AdminLayout() {
  return (
    <div className="min-h-screen bg-page">
      <ScrollToTop />
      <div className="flex min-h-screen flex-col lg:flex-row">
        <aside className="border-b border-line bg-surface lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="flex h-16 items-center gap-2 px-4">
            <span className="flex size-8 items-center justify-center rounded-btn bg-ink text-xs font-bold text-white">
              NC
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">NovaCart Admin</span>
          </div>
          <nav
            aria-label="Admin"
            className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-6"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex shrink-0 items-center gap-2 rounded-btn px-3 py-2 text-sm font-medium transition-base',
                    isActive
                      ? 'bg-accent/10 text-accent'
                      : 'text-muted hover:bg-page hover:text-ink',
                  )
                }
              >
                <item.icon className="size-4" aria-hidden="true" />
                {item.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          <main className="container-page py-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
