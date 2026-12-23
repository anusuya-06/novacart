import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const shots = (...parts: string[]) => path.resolve(__dirname, '../../screenshots', ...parts)

/** Wait for API calls, web fonts, and in-viewport images so screenshots show real content. */
async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
  await page.evaluate(async () => {
    await document.fonts?.ready
    const pending = Array.from(document.images).filter((img) => {
      if (img.complete) return false
      const rect = img.getBoundingClientRect()
      return rect.width > 0 && rect.top < window.innerHeight * 1.5
    })
    await Promise.all(
      pending.map(
        (img) =>
          new Promise<void>((resolve) => {
            const done = () => resolve()
            img.addEventListener('load', done, { once: true })
            img.addEventListener('error', done, { once: true })
            setTimeout(done, 5_000)
          }),
      ),
    )
  })
  await page.waitForTimeout(150)
}

async function snap(page: Page, name: string) {
  await settle(page)
  await page.screenshot({ path: shots(name), fullPage: false })
}

test('storefront + checkout + admin (desktop + mobile)', async ({ page }) => {
  // --- Home ---
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tech that works for you' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Shop by category' })).toBeVisible()
  await snap(page, 'home-desktop.png')

  // mobile viewport screenshot of home
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tech that works for you' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Shop by category' })).toBeVisible()
  await snap(page, 'home-mobile.png')

  // back to desktop
  await page.setViewportSize({ width: 1280, height: 800 })

  // --- Catalog search/filter ---
  await page.goto('/products')
  await expect(page.getByRole('heading', { name: 'All products' })).toBeVisible()
  const sidebarSearch = page.getByRole('complementary').getByLabel('Search products')
  await sidebarSearch.fill('watch')
  await sidebarSearch.press('Enter')
  await expect(page).toHaveURL(/search=watch/)
  await expect(page.getByText(/products? found/i)).toBeVisible()
  await expect(page.locator('article').first()).toBeVisible()
  await snap(page, 'products-desktop.png')

  // --- Product detail ---
  await page.goto('/products')
  await expect(page.locator('article').first()).toBeVisible()
  await page.locator('article').first().getByRole('link').first().click()
  const addToCart = page.getByRole('button', { name: /^Add to cart$/i }).first()
  await expect(addToCart).toBeVisible()
  await snap(page, 'product-detail-desktop.png')

  // --- Add to cart (guest) ---
  await addToCart.click()
  await expect(page.getByText(/Added to cart|Cart updated/i).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Cart, 1 item/ })).toBeVisible()

  // --- Login as demo customer ---
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@novacart.dev')
  await page.getByRole('textbox', { name: 'Password' }).fill('demo12345')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: /Demo/ })).toBeVisible()
  // guest cart merges into the server cart: 3 seeded units + 1 guest unit = 4 items
  await expect(page.getByRole('link', { name: /Cart, 4 items/ })).toBeVisible({ timeout: 15_000 })

  // --- Cart ---
  await page.goto('/cart')
  await expect(page.getByRole('heading', { name: 'Your cart', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Demo/ })).toBeVisible()
  await expect(page.getByText(/shopping as a guest/i)).toHaveCount(0)
  await expect(page.getByText(/Rolex/i).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Proceed to checkout/i })).toBeEnabled()
  await snap(page, 'cart-desktop.png')

  // --- Checkout ---
  await page.getByRole('button', { name: /Proceed to checkout/i }).click()
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible()
  await page.getByLabel('Full name').fill('Demo Customer')
  await page.getByPlaceholder('10-digit mobile number').fill('9876543210')
  await page.getByLabel('Address line 1').fill('14, MG Road')
  await page.getByLabel('City').fill('Bengaluru')
  await page.getByLabel('State').fill('Karnataka')
  await page.getByPlaceholder('6 digits').fill('560001')
  await page.getByRole('radio', { name: /Demo Payment/i }).check()
  await snap(page, 'checkout-desktop.png')
  await page.getByRole('button', { name: /Place order/i }).click()

  // --- Order confirmation / detail ---
  await expect(page.getByText('Order placed successfully')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/NC-/)).toBeVisible()
  await snap(page, 'order-confirmation-desktop.png')

  // --- Customer orders ---
  await page.goto('/account/orders')
  await expect(page.getByRole('heading', { name: 'My orders' })).toBeVisible()
  await expect(page.getByText(/NC-/).first()).toBeVisible()
  await snap(page, 'orders-desktop.png')

  // --- Admin login ---
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@novacart.dev')
  await page.getByRole('textbox', { name: 'Password' }).fill('admin12345')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: /Store/ })).toBeVisible()

  // --- Admin dashboard ---
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Revenue')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Recent orders' })).toBeVisible()
  await expect(page.getByRole('link', { name: /View order/i }).first()).toBeVisible()
  await snap(page, 'admin-dashboard-desktop.png')

  // --- Admin products ---
  await page.goto('/admin/products')
  await expect(page.getByRole('heading', { name: 'Products', exact: true })).toBeVisible()
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await snap(page, 'admin-products-desktop.png')

  // --- Admin orders + status update ---
  await page.goto('/admin/orders')
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /View order/i }).first()).toBeVisible()
  await snap(page, 'admin-orders-desktop.png')
  await page.getByRole('link', { name: /View order/i }).first().click()
  await expect(page.getByRole('heading', { name: 'Update status' })).toBeVisible()
  await snap(page, 'admin-order-detail-desktop.png')

  // mobile admin/dashboard snapshot
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Revenue')).toBeVisible()
  await snap(page, 'admin-dashboard-mobile.png')

  // mobile product detail
  await page.goto('/products')
  await expect(page.locator('article').first()).toBeVisible()
  await page.locator('article').first().getByRole('link').first().click()
  await expect(page.getByRole('button', { name: /^Add to cart$/i }).first()).toBeVisible()
  await snap(page, 'product-detail-mobile.png')
})
