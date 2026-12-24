// Vercel Serverless Endpoint: Live Meta Commerce Manager Catalog CSV Feed
// Paste https://manneeds.vercel.app/api/meta-catalog into Meta Commerce Manager -> Data Sources -> Data Feed
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Yu2qHXqF6kH2n2QpOdFqHg_ceIjFQje';

const csvCell = (val) => {
  const cleaned = String(val ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${safe.replace(/"/g, '""')}"`;
};

export default async function handler(req, res) {
  try {
    const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://manneeds.vercel.app').replace(/\/+$/, '');
    const db = createClient(SUPABASE_URL, SUPABASE_KEY);
    const [{ data: products, error }, { data: stock }] = await Promise.all([
      db.from('products').select('*').order('id', { ascending: true }),
      db.rpc('catalog_stock')
    ]);
    if (error) {
      console.error('meta-catalog db error', error.message);
      return res.status(500).send('Catalog feed temporarily unavailable');
    }

    const availabilityMap = new Map();
    for (const row of stock || []) {
      availabilityMap.set(Number(row.id), Number(row.product_available));
    }

    const header = [
      'id',
      'title',
      'description',
      'availability',
      'condition',
      'price',
      'link',
      'image_link',
      'brand',
      'product_type',
      'google_product_category'
    ].join(',');

    const lines = (products || []).map((p) => {
      const liveQty = availabilityMap.get(Number(p.id));
      const inStock = p.in_stock !== false && (liveQty != null ? liveQty > 0 : Number(p.stock_quantity ?? 0) > 0);
      const priceNum = Number(String(p.price || '0').replace(/[^\d.]/g, '')) || 0;
      const imgs = Array.isArray(p.images) ? p.images : [];
      const rawImg = imgs[0] || p.image || p.image_url || '';
      const imgUrl = rawImg
        ? (/^https?:\/\//i.test(rawImg) ? rawImg : `${siteUrl}${rawImg.startsWith('/') ? '' : '/'}${rawImg}`)
        : `${siteUrl}/images/storefront/pantry-hero.webp`;

      return [
        p.id,
        p.name,
        String(p.description || p.name).slice(0, 500),
        inStock ? 'in stock' : 'out of stock',
        'new',
        `${priceNum.toFixed(2)} INR`,
        `${siteUrl}/product/${p.id}`,
        imgUrl,
        'MANNEEDS',
        p.category || 'Grocery',
        'Food, Beverages & Tobacco > Food Items'
      ].map(csvCell).join(',');
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).send([header, ...lines].join('\n'));
  } catch (err) {
    console.error('meta-catalog error', err?.message || err);
    return res.status(500).send('Catalog feed error');
  }
}
