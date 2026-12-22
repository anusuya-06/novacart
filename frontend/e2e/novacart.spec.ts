import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const shots = (...parts: string[]) => path.resolve(__dirname, '../../screenshots', ...parts)

async function snap(page: Page, name: string) {
  await page.screenshot({ path: shots(name), fullPage: false })
}

test('storefront + checkout + admin (desktop + mobile)', async ({ page }) => {
  // --- Home ---
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tech that works for you' })).toBeVisible()
  await snap(page, 'home-desktop.png')

  // mobile viewport screenshot of home
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tech that works for you' })).toBeVisible()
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
  await snap(page, 'products-desktop.png')

  // --- Product detail ---
  await page.goto('/products')
  await page.locator('article').first().getByRole('link').first().click()
  const addToCart = page.getByRole('button', { name: /^Add to cart$/i }).first()
  await expect(addToCart).toBeVisible()
  await snap(page, 'product-detail-desktop.png')

  // --- Add to cart ---
  await addToCart.click()
  await expect(page.getByText(/Added to cart|Cart updated/i).first()).toBeVisible()

  // --- Login as demo customer ---
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@novacart.dev')
  await page.getByRole('textbox', { name: 'Password' }).fill('demo12345')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)

  // --- Cart ---
  await page.goto('/cart')
  await expect(page.getByRole('heading', { name: 'Your cart' })).toBeVisible()
  await snap(page, 'cart-desktop.png')

  // --- Checkout ---
  await page.getByRole('link', { name: /Proceed to checkout/i }).click()
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible()
  await page.getByLabel('Full name').fill('Demo Customer')
  await page.getByLabel('Phone number').fill('9876543210')
  await page.getByLabel('Address line 1').fill('14, MG Road')
  await page.getByLabel('City').fill('Bengaluru')
  await page.getByLabel('State').fill('Karnataka')
  await page.getByLabel('PIN code').fill('560001')
  await page.getByLabel('Demo Payment (simulated — no real charge)').check({ force: true }).catch(async () => {
    await page.getByText('Demo Payment', { exact: false }).click()
  })
  await snap(page, 'checkout-desktop.png')
  await page.getByRole('button', { name: /Place order/i }).click()

  // --- Order confirmation / detail ---
  await expect(page.getByText('Order placed successfully')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/NC-/)).toBeVisible()
  await snap(page, 'order-confirmation-desktop.png')

  // --- Customer orders ---
  await page.goto('/account/orders')
  await expect(page.getByRole('heading', { name: 'My orders' })).toBeVisible()
  await snap(page, 'orders-desktop.png')

  // --- Admin login ---
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@novacart.dev')
  await page.getByRole('textbox', { name: 'Password' }).fill('admin12345')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)

  // --- Admin dashboard ---
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Revenue')).toBeVisible()
  await snap(page, 'admin-dashboard-desktop.png')

  // --- Admin products ---
  await page.goto('/admin/products')
  await expect(page.getByRole('heading', { name: 'Products', exact: true })).toBeVisible()
  await snap(page, 'admin-products-desktop.png')

  // --- Admin orders + status update ---
  await page.goto('/admin/orders')
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible()
  await snap(page, 'admin-orders-desktop.png')
  await page.getByRole('link', { name: /View order/i }).first().click()
  await expect(page.getByText('Update status')).toBeVisible()
  await snap(page, 'admin-order-detail-desktop.png')

  // mobile admin/dashboard snapshot
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await snap(page, 'admin-dashboard-mobile.png')

  // mobile product detail
  await page.goto('/products')
  await page.getByRole('link', { name: /View .* details/i }).first().click()
  await snap(page, 'product-detail-mobile.png')
})
