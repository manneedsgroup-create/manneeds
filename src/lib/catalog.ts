import type { Product } from './supabase';

export const catalogCategories = [
  { value: 'all', label: 'All products' },
  { value: 'Raw Honey & Pure Elixirs', label: 'Raw honey' },
  { value: 'Healthy Snacks', label: 'Roasted snacks' },
  { value: 'Dried Fruit Chips', label: 'Dried fruit' },
  { value: 'Herbal & Superfood Powders', label: 'Botanical powders' },
  { value: 'Real Fruit Candies', label: 'Fruit candies' },
  { value: 'Artisanal Indian Teas', label: 'Tea collection' }
];

export function categoryLabel(category: string) {
  return catalogCategories.find(({ value }) => value === category)?.label || category;
}

export function packDiscount(price: string, originalPrice?: string) {
  function amount(value?: string) {
    return Number(value?.trim().replace(/^(?:₹|INR)\s*/i, '').replace(/,/g, ''));
  }
  const current = amount(price);
  const original = amount(originalPrice);
  return current > 0 && original > current ? Math.floor(100 * (original - current) / original) : 0;
}

const featuredProducts = [22, 1, 15, 10];

export function orderCatalog<T extends Pick<Product, 'id' | 'stockQuantity'>>(products: T[]): T[] {
  function position(product: T) {
    const featured = featuredProducts.indexOf(product.id);
    const stockOffset = Number(product.stockQuantity ?? 0) > 0 ? 0 : 100;
    return stockOffset + (featured < 0 ? featuredProducts.length : featured);
  }
  return [...products].sort((a, b) => position(a) - position(b));
}

